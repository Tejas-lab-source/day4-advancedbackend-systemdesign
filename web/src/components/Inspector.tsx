import type { PeerStats } from '../rtc/stats.ts';
import type { LogEvent } from '../rtc/store.ts';

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export function formatRate(kbps: number | null): string {
  if (kbps === null) return '–';
  return kbps >= 1000 ? `${(kbps / 1000).toFixed(2)} Mbps` : `${kbps.toFixed(0)} kbps`;
}

/** Chrome counts whole milliseconds, so two tabs on one laptop often read 0. */
export function formatRtt(rttMs: number | null): string {
  if (rttMs === null) return '–';
  return rttMs < 1 ? '< 1 ms' : `${rttMs.toFixed(0)} ms`;
}

/** Says in words what the two candidate types mean. */
function describePath({ localCandidate, remoteCandidate }: PeerStats): string {
  if (!localCandidate || !remoteCandidate) return 'looking for a path';
  const types = [localCandidate, remoteCandidate];
  if (types.includes('relay')) return 'through a TURN relay';
  if (types.every((type) => type === 'host')) return 'direct, local addresses';
  return 'direct, through NAT';
}

/** The connection inspector for one RTCPeerConnection. Every number comes from getStats(). */
export function Inspector({ title, stats }: { title: string; stats: PeerStats | null }) {
  return (
    <section className="card inspector" data-testid="peer">
      <h3>
        <span>{title} <small>{stats?.resolution}</small></span>
        <span className={`pill ${stats?.connectionState === 'connected' ? 'online' : 'connecting'}`}>
          {stats?.connectionState ?? 'new'}
        </span>
      </h3>
      {stats && (
        <>
          <dl className="numbers">
            <div><dt>Bitrate</dt><dd data-testid="bitrate">{formatRate(stats.kbps)}</dd></div>
            <div><dt>Packet loss</dt><dd>{stats.lossPercent === null ? '–' : `${stats.lossPercent.toFixed(1)}%`}</dd></div>
            <div><dt>Round trip</dt><dd>{formatRtt(stats.rttMs)}</dd></div>
          </dl>
          <dl className="states">
            <div>
              <dt>Candidates</dt>
              <dd data-testid="candidates">
                {stats.localCandidate ?? '?'} ↔ {stats.remoteCandidate ?? '?'}
                {stats.protocol && ` / ${stats.protocol}`}
              </dd>
            </div>
            <div><dt>Path</dt><dd>{describePath(stats)}</dd></div>
            <div><dt>Signaling state</dt><dd>{stats.signalingState}</dd></div>
            <div><dt>ICE state</dt><dd>{stats.iceState}</dd></div>
          </dl>
        </>
      )}
    </section>
  );
}

/** The whole idea in two numbers: tiny notes through the server, heavy video around it. */
export function ByteCompare({ signaling, video }: { signaling: number; video: number }) {
  return (
    <section className="card compare">
      <div><span>Through the server</span><strong>{formatBytes(signaling)}</strong></div>
      <div><span>Browser to browser</span><strong data-testid="video-bytes">{formatBytes(video)}</strong></div>
    </section>
  );
}

export function Events({ events }: { events: LogEvent[] }) {
  return (
    <section className="card events">
      <h3>What happened</h3>
      <ul data-testid="events">
        {events.map((event) => (
          <li key={event.id} className={event.tone}><time>{event.time}</time> {event.text}</li>
        ))}
      </ul>
    </section>
  );
}
