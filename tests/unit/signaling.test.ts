import { spawn } from 'node:child_process';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { createSignalingServer } from '../../server/src/signaling.ts';
import type { ClientMessage, ServerMessage } from '../../shared/protocol.ts';

let server: Server;
let port: number;
const onDemoKill = vi.fn();
const clients: Client[] = [];

beforeEach(async () => {
  onDemoKill.mockClear();
  server = createSignalingServer({ host: '127.0.0.1', port: 0, iceServers: [], demoControls: true }, onDemoKill);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  port = (server.address() as AddressInfo).port;
});

afterEach(() => {
  clients.splice(0).forEach((client) => client.socket.terminate());
  server.close();
});

/** A real WebSocket client that keeps messages until the test asks for them. */
class Client {
  socket: WebSocket;
  private inbox: ServerMessage[] = [];
  private wake = () => {};

  constructor(toPort: number) {
    this.socket = new WebSocket(`ws://127.0.0.1:${toPort}/ws`);
    this.socket.on('message', (data) => {
      this.inbox.push(JSON.parse(data.toString()));
      this.wake();
    });
    clients.push(this);
  }

  send(message: ClientMessage) {
    this.socket.send(JSON.stringify(message));
  }

  async next<T extends ServerMessage['type']>(type: T): Promise<Extract<ServerMessage, { type: T }>> {
    while (this.inbox.length === 0) await new Promise<void>((resolve) => (this.wake = resolve));
    const message = this.inbox.shift()!;
    expect(message.type).toBe(type);
    return message as Extract<ServerMessage, { type: T }>;
  }
}

async function connect(toPort = port) {
  const client = new Client(toPort);
  await once(client.socket, 'open');
  return client;
}

async function openRoom() {
  const sharer = await connect();
  sharer.send({ type: 'create' });
  return { sharer, code: (await sharer.next('created')).code };
}

async function joinRoom(sharer: Client, code: string) {
  const viewer = await connect();
  viewer.send({ type: 'join', code });
  const { viewerId } = await viewer.next('joined');
  expect((await sharer.next('viewer-joined')).viewerId).toBe(viewerId);
  return { viewer, viewerId };
}

it('relays offer, answer and ICE to the right browser, unchanged', async () => {
  const { sharer, code } = await openRoom();
  const a = await joinRoom(sharer, code);
  const b = await joinRoom(sharer, code);

  const offer = { kind: 'offer', sdp: 'offer for b' } as const;
  sharer.send({ type: 'signal', to: b.viewerId, signal: offer });
  expect(await b.viewer.next('signal')).toEqual({ type: 'signal', from: 'sharer', signal: offer });

  const answer = { kind: 'answer', sdp: 'answer of b' } as const;
  b.viewer.send({ type: 'signal', signal: answer });
  expect(await sharer.next('signal')).toEqual({ type: 'signal', from: b.viewerId, signal: answer });

  // Viewer a got nothing in between: its very next message is the one sent to it now.
  const ice = { kind: 'ice', candidate: { candidate: 'for a' } } as const;
  sharer.send({ type: 'signal', to: a.viewerId, signal: ice });
  expect((await a.viewer.next('signal')).signal).toEqual(ice);
});

it('refuses the fifth viewer and an unknown code', async () => {
  const { sharer, code } = await openRoom();
  for (let i = 0; i < 4; i++) await joinRoom(sharer, code);
  const fifth = await connect();
  fifth.send({ type: 'join', code });
  expect((await fifth.next('error')).code).toBe('room-full');
  fifth.send({ type: 'join', code: 'AAAAAA' });
  expect((await fifth.next('error')).code).toBe('room-not-found');
});

it('tells "left on purpose" apart from "the WebSocket broke"', async () => {
  const { sharer, code } = await openRoom();
  const a = await joinRoom(sharer, code);
  const b = await joinRoom(sharer, code);
  a.viewer.send({ type: 'leave' });
  expect(await sharer.next('viewer-left')).toMatchObject({ viewerId: a.viewerId, reason: 'left' });
  b.viewer.socket.terminate();
  expect(await sharer.next('viewer-left')).toMatchObject({ viewerId: b.viewerId, reason: 'lost' });
});

it('closes the room when the sharer stops', async () => {
  const { sharer, code } = await openRoom();
  const { viewer } = await joinRoom(sharer, code);
  sharer.send({ type: 'leave' });
  expect((await viewer.next('room-closed')).reason).toBe('stopped');
  viewer.send({ type: 'join', code });
  expect((await viewer.next('error')).code).toBe('room-not-found');
});

it('answers bad input with an error, drops oversized messages, and stays healthy', async () => {
  const client = await connect();
  client.socket.send('garbage');
  expect((await client.next('error')).code).toBe('bad-message');
  client.socket.send('x'.repeat(70 * 1024)); // about the size of one video key frame
  await once(client.socket, 'close');

  const health = await (await fetch(`http://127.0.0.1:${port}/health`)).json();
  expect(health).toMatchObject({ status: 'ok', rooms: 0, viewers: 0 });
});

it('lets only the sharer use the kill button', async () => {
  const { sharer, code } = await openRoom();
  const { viewer } = await joinRoom(sharer, code);
  viewer.send({ type: 'demo-kill' });
  viewer.send({ type: 'leave' }); // when this arrives, the kill message was already handled
  await sharer.next('viewer-left');
  expect(onDemoKill).not.toHaveBeenCalled();
  sharer.send({ type: 'demo-kill' });
  await vi.waitFor(() => expect(onDemoKill).toHaveBeenCalledOnce());
});

it('FAILURE: a killed process really dies, and clients rebuild the room on a new one', async () => {
  const start = async () => {
    const child = spawn(process.execPath, ['server/src/index.ts'], {
      env: { ...process.env, PORT: String(port), STUN_URLS: '' },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await once(child.stdout, 'data');
    return child;
  };
  server.close();
  await once(server, 'close');

  const first = await start();
  const { sharer, code } = await openRoom();
  const { viewer, viewerId } = await joinRoom(sharer, code);
  const closed = Promise.all([once(sharer.socket, 'close'), once(viewer.socket, 'close')]);
  sharer.send({ type: 'demo-kill' });
  expect((await once(first, 'exit'))[0]).toBe(1);
  await closed;
  await expect(connect()).rejects.toThrow('ECONNREFUSED'); // nobody new can join

  const second = await start();
  try {
    const sharerAgain = await connect();
    sharerAgain.send({ type: 'create', code });
    expect((await sharerAgain.next('created')).code).toBe(code);
    const viewerAgain = await connect();
    viewerAgain.send({ type: 'join', code, viewerId });
    expect((await viewerAgain.next('joined')).viewerId).toBe(viewerId);
  } finally {
    second.kill();
  }
});
