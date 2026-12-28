import { randomBytes, randomInt } from 'node:crypto';
import { CODE_ALPHABET, CODE_LENGTH, MAX_VIEWERS, type ErrorCode } from '../../shared/protocol.ts';

export interface Room<Conn> {
  code: string;
  sharer: Conn;
  viewers: Map<string, Conn>;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: ErrorCode };

/**
 * Who is in which room. It knows nothing about WebSockets or WebRTC, so it is easy to test.
 * It lives in memory: if this process dies the rooms are gone, and the browsers rebuild
 * them by sending their old room code and viewer id again.
 */
export class RoomRegistry<Conn> {
  private rooms = new Map<string, Room<Conn>>();

  create(sharer: Conn, wantedCode?: string): Result<Room<Conn>> {
    if (wantedCode && this.rooms.has(wantedCode)) return { ok: false, error: 'room-taken' };
    const room = { code: wantedCode ?? this.newCode(), sharer, viewers: new Map<string, Conn>() };
    this.rooms.set(room.code, room);
    return { ok: true, value: room };
  }

  join(code: string, viewer: Conn, wantedId?: string): Result<{ room: Room<Conn>; viewerId: string }> {
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'room-not-found' };
    if (wantedId && room.viewers.has(wantedId)) return { ok: false, error: 'id-in-use' };
    if (room.viewers.size >= MAX_VIEWERS) return { ok: false, error: 'room-full' };

    const viewerId = wantedId ?? `viewer-${randomBytes(3).toString('hex')}`;
    room.viewers.set(viewerId, viewer);
    return { ok: true, value: { room, viewerId } };
  }

  get(code: string): Room<Conn> | undefined {
    return this.rooms.get(code);
  }

  removeViewer(code: string, viewerId: string): void {
    this.rooms.get(code)?.viewers.delete(viewerId);
  }

  close(code: string): void {
    this.rooms.delete(code);
  }

  counts(): { rooms: number; viewers: number } {
    let viewers = 0;
    for (const room of this.rooms.values()) viewers += room.viewers.size;
    return { rooms: this.rooms.size, viewers };
  }

  private newCode(): string {
    let code: string;
    do {
      code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    } while (this.rooms.has(code));
    return code;
  }
}
