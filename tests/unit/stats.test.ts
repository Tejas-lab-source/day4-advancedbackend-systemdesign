import { expect, it } from 'vitest';
import { summarize } from '../../web/src/rtc/stats.ts';

// SIMULATED getStats() reports, cut down to the fields we use.
const report = (...entries: any[]) => new Map(entries.map((entry) => [entry.id, entry]));
const path = [
  { id: 'T', type: 'transport', selectedCandidatePairId: 'P2' },
  { id: 'P1', type: 'candidate-pair', nominated: true, state: 'succeeded', localCandidateId: 'L1', remoteCandidateId: 'R' },
  { id: 'P2', type: 'candidate-pair', localCandidateId: 'L2', remoteCandidateId: 'R', currentRoundTripTime: 0.045 },
  { id: 'L1', type: 'local-candidate', candidateType: 'host', protocol: 'udp' },
  { id: 'L2', type: 'local-candidate', candidateType: 'relay', protocol: 'udp' },
  { id: 'R', type: 'remote-candidate', candidateType: 'srflx' },
];

it('sharer: bitrate from bytes sent, loss from the report of the viewer', () => {
  const { stats } = summarize(
    report(
      ...path,
      { id: 'O', type: 'outbound-rtp', kind: 'video', timestamp: 2000, bytesSent: 350_000, frameWidth: 1920, frameHeight: 1080 },
      { id: 'I', type: 'remote-inbound-rtp', kind: 'video', fractionLost: 0.02 },
    ),
    { at: 1000, bytes: 100_000, received: 0, lost: 0 },
  );
  expect(stats).toMatchObject({
    kbps: 2000, // 250,000 bytes = 2,000,000 bits in one second
    lossPercent: 2,
    rttMs: 45,
    localCandidate: 'relay', // the selected pair, not just any pair that worked
    remoteCandidate: 'srflx',
    resolution: '1920x1080',
  });
});

it('viewer: loss is measured only since the last read', () => {
  const { stats } = summarize(
    report(...path, { id: 'I', type: 'inbound-rtp', kind: 'video', timestamp: 2000, bytesReceived: 1000, packetsReceived: 195, packetsLost: 15 }),
    { at: 1000, bytes: 0, received: 100, lost: 10 },
  );
  expect(stats.lossPercent).toBe(5); // 5 lost of 100 expected
});

it('shows nothing instead of a wrong number when there is no data yet', () => {
  const { stats } = summarize(report(), null);
  expect(stats).toMatchObject({ kbps: null, lossPercent: null, rttMs: null, localCandidate: null });
});
