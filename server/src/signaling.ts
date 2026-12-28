import { createServer, type Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { MAX_VIEWERS, parseClientMessage, type ClientMessage, type ServerMessage } from '../../shared/protocol.ts';
import type { Config } from './config.ts';
import { log } from './log.ts';
import { RoomRegistry } from './rooms.ts';

const HEARTBEAT_MS = 10_000;
// Real SDP offers are a few KB. A small limit also proves no video can fit through here.
const MAX_MESSAGE_BYTES = 64 * 1024;

type Seat = { role: 'sharer'; code: string } | { role: 'viewer'; code: string; viewerId: string };

/** The matchmaker. It passes notes between browsers and never sees a video frame. */
export function createSignalingServer(config: Config, onDemoKill: () => void): Server {
  const rooms = new RoomRegistry<WebSocket>();
  const seats = new Map<WebSocket, Seat>();
  const relayed = { messages: 0, bytes: 0 };

  const http = createServer((req, res) => {
    if (req.url !== '/health') {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', ...rooms.counts(), relayed }));
  });

  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MESSAGE_BYTES });

  const send = (socket: WebSocket, message: ServerMessage) => socket.send(JSON.stringify(message));

  function handle(socket: WebSocket, message: ClientMessage, size: number): void {
    const seat = seats.get(socket);
    switch (message.type) {
      case 'create': {
        if (seat) return send(socket, { type: 'error', code: 'bad-message' });
        const result = rooms.create(socket, message.code);
        if (!result.ok) return send(socket, { type: 'error', code: result.error });
        const { code } = result.value;
        seats.set(socket, { role: 'sharer', code });
        log(`room ${code} ${message.code ? 'RECLAIMED by its sharer after a reconnect' : 'created, sharer is ready'}`);
        const { iceServers, demoControls } = config;
        return send(socket, { type: 'created', code, iceServers, demoControls });
      }

      case 'join': {
        if (seat) return send(socket, { type: 'error', code: 'bad-message' });
        const result = rooms.join(message.code, socket, message.viewerId);
        if (!result.ok) {
          log(`room ${message.code} join refused: ${result.error}`);
          return send(socket, { type: 'error', code: result.error });
        }
        const { room, viewerId } = result.value;
        seats.set(socket, { role: 'viewer', code: room.code, viewerId });
        log(`room ${room.code} ${viewerId} ${message.viewerId ? 'is back' : 'joined'} (${room.viewers.size}/${MAX_VIEWERS} viewers)`);
        send(socket, { type: 'joined', code: room.code, viewerId, iceServers: config.iceServers });
        // The sharer now creates the offer. This is why joining late just works.
        return send(room.sharer, { type: 'viewer-joined', viewerId });
      }

      case 'signal': {
        const room = seat && rooms.get(seat.code);
        if (!room) return;
        const { signal } = message;
        // A viewer can only talk to the sharer of its own room, never to other viewers.
        const from = seat.role === 'viewer' ? seat.viewerId : 'sharer';
        const to = seat.role === 'viewer' ? 'sharer' : (message.to ?? '');
        const target = seat.role === 'viewer' ? room.sharer : room.viewers.get(to);
        if (!target) return; // that viewer has just left

        relayed.messages += 1;
        relayed.bytes += size;
        log(`room ${room.code} relay ${signal.kind.padEnd(6)} ${from} -> ${to} (${size} bytes)`);
        return send(target, { type: 'signal', from, signal });
      }

      case 'leave':
        return leave(socket, true);

      case 'demo-kill':
        if (config.demoControls && seat?.role === 'sharer') onDemoKill();
    }
  }

  /** onPurpose = the user left. Otherwise only this WebSocket broke, and the video may be fine. */
  function leave(socket: WebSocket, onPurpose: boolean): void {
    const seat = seats.get(socket);
    if (!seat) return;
    seats.delete(socket);
    const room = rooms.get(seat.code)!;

    if (seat.role === 'viewer') {
      rooms.removeViewer(seat.code, seat.viewerId);
      log(`room ${seat.code} ${seat.viewerId} ${onPurpose ? 'left' : 'lost its WebSocket'} (${room.viewers.size}/${MAX_VIEWERS} viewers)`);
      send(room.sharer, { type: 'viewer-left', viewerId: seat.viewerId, reason: onPurpose ? 'left' : 'lost' });
      return;
    }

    rooms.close(seat.code);
    log(`room ${seat.code} closed: sharer ${onPurpose ? 'stopped sharing' : 'lost its WebSocket'}`);
    for (const viewer of room.viewers.values()) {
      seats.delete(viewer);
      send(viewer, { type: 'room-closed', reason: onPurpose ? 'stopped' : 'lost' });
    }
  }

  const alive = new WeakSet<WebSocket>();
  wss.on('connection', (socket) => {
    alive.add(socket);
    socket.on('pong', () => alive.add(socket));
    socket.on('message', (data) => {
      const raw = data.toString();
      const message = parseClientMessage(raw);
      if (message) handle(socket, message, Buffer.byteLength(raw));
      else send(socket, { type: 'error', code: 'bad-message' });
    });
    socket.on('close', () => leave(socket, false));
    // Without a listener, a broken frame or an oversized message would crash the process.
    socket.on('error', (error) => log(`socket error: ${error.message}`));
  });

  // A laptop that goes to sleep never says goodbye. Ping everyone, drop who does not answer.
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!alive.has(socket)) {
        socket.terminate();
        continue;
      }
      alive.delete(socket);
      socket.ping();
    }
  }, HEARTBEAT_MS);
  http.on('close', () => clearInterval(heartbeat));

  return http;
}
