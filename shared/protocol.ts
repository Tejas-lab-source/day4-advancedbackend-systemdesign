// Every message that crosses the WebSocket, used by both the server and the browser.
// Look for video here: there is none. Media never passes through this server.

export const MAX_VIEWERS = 4;

// The three things the server relays. It never reads or changes the payload.
export type Signal =
  | { kind: 'offer'; sdp: string }
  | { kind: 'answer'; sdp: string }
  | { kind: 'ice'; candidate: RTCIceCandidateInit };

export type ErrorCode = 'room-not-found' | 'room-full' | 'room-taken' | 'id-in-use' | 'bad-message';

// 'left' / 'stopped' = somebody chose to go. 'lost' = only the WebSocket broke,
// so the direct video connection may still be perfectly healthy.
export type ClientMessage =
  | { type: 'create'; code?: string } // code: reclaim my room after a server restart
  | { type: 'join'; code: string; viewerId?: string } // viewerId: resume after a restart
  | { type: 'signal'; to?: string; signal: Signal } // the sharer names a viewer in "to"
  | { type: 'leave' }
  | { type: 'demo-kill' };

export type ServerMessage =
  | { type: 'created'; code: string; iceServers: RTCIceServer[]; demoControls: boolean }
  | { type: 'joined'; code: string; viewerId: string; iceServers: RTCIceServer[] }
  | { type: 'viewer-joined'; viewerId: string }
  | { type: 'viewer-left'; viewerId: string; reason: 'left' | 'lost' }
  | { type: 'signal'; from: string; signal: Signal }
  | { type: 'room-closed'; reason: 'stopped' | 'lost' }
  | { type: 'error'; code: ErrorCode };

// No 0/O or 1/I/L: people read these codes out loud.
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);
const VIEWER_ID_PATTERN = /^viewer-[0-9a-f]{6}$/;

export const isRoomCode = (value: unknown): value is string =>
  typeof value === 'string' && CODE_PATTERN.test(value);

const isViewerId = (value: unknown): value is string =>
  typeof value === 'string' && VIEWER_ID_PATTERN.test(value);

function isSignal(value: any): value is Signal {
  if (value?.kind === 'offer' || value?.kind === 'answer') return typeof value.sdp === 'string';
  return value?.kind === 'ice' && typeof value.candidate === 'object' && value.candidate !== null;
}

/** Anyone can open a WebSocket and send anything, so check the shape before using it. */
export function parseClientMessage(raw: string): ClientMessage | null {
  let msg: any;
  try {
    msg = JSON.parse(raw);
  } catch {
    return null;
  }
  switch (msg?.type) {
    case 'create':
      return msg.code === undefined || isRoomCode(msg.code) ? msg : null;
    case 'join':
      return isRoomCode(msg.code) && (msg.viewerId === undefined || isViewerId(msg.viewerId)) ? msg : null;
    case 'signal':
      return isSignal(msg.signal) && (msg.to === undefined || isViewerId(msg.to)) ? msg : null;
    case 'leave':
    case 'demo-kill':
      return msg;
    default:
      return null;
  }
}
