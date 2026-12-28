import { expect, it } from 'vitest';
import { parseClientMessage } from '../../shared/protocol.ts';

it('accepts the messages our client sends', () => {
  const good = [
    { type: 'create' },
    { type: 'create', code: 'ABC234' },
    { type: 'join', code: 'ABC234', viewerId: 'viewer-0a1b2c' },
    { type: 'signal', signal: { kind: 'answer', sdp: 'v=0' } },
    { type: 'signal', to: 'viewer-0a1b2c', signal: { kind: 'ice', candidate: { candidate: 'x' } } },
    { type: 'leave' },
  ];
  for (const message of good) expect(parseClientMessage(JSON.stringify(message))).toEqual(message);
});

it.each([
  'not json',
  'null',
  '{"type":"unknown"}',
  '{"type":"join"}',
  '{"type":"join","code":"abc"}',
  '{"type":"join","code":"ABC234","viewerId":"<script>"}',
  '{"type":"signal","signal":{"kind":"video","data":"..."}}',
  '{"type":"signal","signal":{"kind":"offer"}}',
  '{"type":"signal","signal":{"kind":"ice","candidate":null}}',
])('refuses %s', (raw) => {
  expect(parseClientMessage(raw)).toBeNull();
});
