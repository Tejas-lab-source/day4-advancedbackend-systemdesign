import type { ClientMessage, ServerMessage } from '../../../shared/protocol.ts';

export type SignalingStatus = 'connecting' | 'online' | 'offline';

const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 3000; // short, so the demo recovers quickly. Production would go higher.

/** A WebSocket that reconnects by itself. It knows nothing about the video. */
export class SignalingClient {
  bytes = 0; // everything sent and received here, to compare with the video bytes
  private socket!: WebSocket;
  private retryMs = FIRST_RETRY_MS;
  private retryTimer?: number;
  private closed = false;
  private onStatus: (status: SignalingStatus) => void;
  private onMessage: (message: ServerMessage) => void;

  constructor(onStatus: (status: SignalingStatus) => void, onMessage: (message: ServerMessage) => void) {
    this.onStatus = onStatus;
    this.onMessage = onMessage;
    this.connect();
  }

  private connect(): void {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    this.socket = new WebSocket(`${scheme}://${location.host}/ws`);

    this.socket.onopen = () => {
      this.retryMs = FIRST_RETRY_MS;
      this.onStatus('online');
    };
    this.socket.onmessage = (event) => {
      this.bytes += event.data.length;
      this.onMessage(JSON.parse(event.data));
    };
    this.socket.onclose = () => {
      if (this.closed) return;
      this.onStatus('offline');
      // The random part stops all clients from coming back in the same millisecond.
      this.retryTimer = window.setTimeout(() => this.connect(), this.retryMs + Math.random() * 300);
      this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
    };
  }

  send(message: ClientMessage): void {
    if (this.socket.readyState !== WebSocket.OPEN) return;
    const text = JSON.stringify(message);
    this.bytes += text.length;
    this.socket.send(text);
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.retryTimer);
    this.send({ type: 'leave' });
    this.socket.close();
  }
}
