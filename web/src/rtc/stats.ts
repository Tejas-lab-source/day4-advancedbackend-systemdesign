export interface PeerStats {
  signalingState: RTCSignalingState;
  iceState: RTCIceConnectionState;
  connectionState: RTCPeerConnectionState;
  localCandidate: string | null; // host, srflx, prflx or relay
  remoteCandidate: string | null;
  protocol: string | null; // udp or tcp
  kbps: number | null;
  lossPercent: number | null;
  rttMs: number | null;
  resolution: string | null;
  totalBytes: number;
}

/** Counters from the previous read. getStats() gives totals, so speed = difference / time. */
export interface Counters {
  at: number; // milliseconds
  bytes: number;
  received: number;
  lost: number;
}

type Report = Map<string, any> | RTCStatsReport;

/** Turns a raw getStats() report into the few numbers we show. Pure, so it is unit tested. */
export function summarize(report: Report, before: Counters | null) {
  const all: any[] = [...(report as Map<string, any>).values()];
  const video = (type: string) => all.find((s) => s.type === type && s.kind === 'video');

  const outbound = video('outbound-rtp'); // exists on the sharer
  const inbound = video('inbound-rtp'); // exists on the viewer
  const remote = video('remote-inbound-rtp'); // the viewer's loss report, sent back to the sharer
  const rtp = outbound ?? inbound;

  // Many address pairs are tried, one wins. Chrome names the winner on "transport".
  const transport = all.find((s) => s.type === 'transport');
  const pairs = all.filter((s) => s.type === 'candidate-pair');
  const pair =
    pairs.find((p) => p.id === transport?.selectedCandidatePairId) ??
    pairs.find((p) => p.selected || (p.nominated && p.state === 'succeeded'));
  const local = all.find((s) => s.id === pair?.localCandidateId);
  const other = all.find((s) => s.id === pair?.remoteCandidateId);

  const now: Counters = {
    at: rtp?.timestamp ?? 0,
    bytes: outbound?.bytesSent ?? inbound?.bytesReceived ?? 0,
    received: inbound?.packetsReceived ?? 0,
    lost: inbound?.packetsLost ?? 0,
  };

  let kbps: number | null = null;
  let lossPercent: number | null = null;
  if (before && now.at > before.at) {
    kbps = ((now.bytes - before.bytes) * 8) / (now.at - before.at); // bits per ms = kbit/s
    if (inbound) {
      const lost = Math.max(0, now.lost - before.lost);
      const expected = lost + now.received - before.received;
      if (expected > 0) lossPercent = (lost / expected) * 100;
    }
  }
  if (outbound && remote?.fractionLost !== undefined) lossPercent = remote.fractionLost * 100;

  return {
    counters: now,
    stats: {
      localCandidate: (local?.candidateType ?? null) as string | null,
      remoteCandidate: (other?.candidateType ?? null) as string | null,
      protocol: (local?.protocol ?? null) as string | null,
      kbps,
      lossPercent,
      rttMs: pair?.currentRoundTripTime === undefined ? null : pair.currentRoundTripTime * 1000,
      resolution: rtp?.frameWidth ? `${rtp.frameWidth}x${rtp.frameHeight}` : null,
      totalBytes: now.bytes,
    },
  };
}

/** Reads one connection again and again, and remembers the last counters. */
export class StatsReader {
  private before: Counters | null = null;
  private pc: RTCPeerConnection;

  constructor(pc: RTCPeerConnection) {
    this.pc = pc;
  }

  async read(): Promise<PeerStats> {
    const { counters, stats } = summarize(await this.pc.getStats(), this.before);
    // Chrome may return a cached report. Keep the old counters until time really moved.
    if (!this.before || counters.at > this.before.at) this.before = counters;
    return {
      signalingState: this.pc.signalingState,
      iceState: this.pc.iceConnectionState,
      connectionState: this.pc.connectionState,
      ...stats,
    };
  }
}
