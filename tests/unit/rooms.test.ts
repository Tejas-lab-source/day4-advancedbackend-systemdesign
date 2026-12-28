import { describe, expect, it } from 'vitest';
import { RoomRegistry } from '../../server/src/rooms.ts';
import { isRoomCode, MAX_VIEWERS } from '../../shared/protocol.ts';

// The registry does not care what a connection is, so plain strings are enough here.
function roomWithSharer() {
  const rooms = new RoomRegistry<string>();
  const created = rooms.create('sharer');
  if (!created.ok) throw new Error('create failed');
  return { rooms, code: created.value.code };
}

describe('RoomRegistry', () => {
  it('creates a readable room code', () => {
    expect(isRoomCode(roomWithSharer().code)).toBe(true);
  });

  it('lets viewers join until the room is full, and again after one leaves', () => {
    const { rooms, code } = roomWithSharer();
    const first = rooms.join(code, 'v0');
    if (!first.ok) throw new Error('join failed');
    for (let i = 1; i < MAX_VIEWERS; i++) expect(rooms.join(code, `v${i}`).ok).toBe(true);

    expect(rooms.join(code, 'too many')).toEqual({ ok: false, error: 'room-full' });
    rooms.removeViewer(code, first.value.viewerId);
    expect(rooms.join(code, 'late').ok).toBe(true);
  });

  it('refuses an unknown room and a closed room', () => {
    const { rooms, code } = roomWithSharer();
    expect(rooms.join('AAAAAA', 'v')).toEqual({ ok: false, error: 'room-not-found' });
    rooms.close(code);
    expect(rooms.join(code, 'v')).toEqual({ ok: false, error: 'room-not-found' });
  });

  it('can be rebuilt after a restart with the old code and the old viewer id', () => {
    const afterRestart = new RoomRegistry<string>();
    expect(afterRestart.create('sharer', 'ABC234').ok).toBe(true);
    const back = afterRestart.join('ABC234', 'viewer', 'viewer-0a1b2c');
    expect(back.ok && back.value.viewerId).toBe('viewer-0a1b2c');
  });

  it('does not let anyone take a room code or viewer id that is in use', () => {
    const rooms = new RoomRegistry<string>();
    rooms.create('sharer', 'ABC234');
    rooms.join('ABC234', 'viewer', 'viewer-0a1b2c');
    expect(rooms.create('thief', 'ABC234')).toEqual({ ok: false, error: 'room-taken' });
    expect(rooms.join('ABC234', 'thief', 'viewer-0a1b2c')).toEqual({ ok: false, error: 'id-in-use' });
  });
});
