import { useState, useSyncExternalStore } from 'react';
import { MAX_VIEWERS } from '../../../shared/protocol.ts';
import type { SharerSession } from '../rtc/sharerSession.ts';
import { ByteCompare, Events, formatRate, Inspector } from './Inspector.tsx';
import { TopBar } from './TopBar.tsx';
import { Video } from './Video.tsx';

export function SharerView({ session, onExit }: { session: SharerSession; onExit: () => void }) {
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const [copied, setCopied] = useState(false);

  if (state.stopped) {
    return (
      <>
        <TopBar />
        <main className="home">
          <h1>You stopped sharing.</h1>
          <p className="lead">Every connection is closed and the viewers were told.</p>
          <button className="primary" onClick={onExit}>Back to start</button>
        </main>
      </>
    );
  }

  const upload = state.viewers.reduce((sum, { stats }) => sum + (stats?.kbps ?? 0), 0);
  const videoBytes = state.viewers.reduce((sum, { stats }) => sum + (stats?.totalBytes ?? 0), 0);
  const offline = state.signaling === 'offline';

  async function copyLink() {
    await navigator.clipboard.writeText(`${location.origin}/?room=${state.code}`);
    setCopied(true);
  }

  return (
    <>
      <TopBar signaling={state.signaling}>
        {state.demoControls && (
          <button className="danger" disabled={offline} onClick={session.killSignaling}>Kill signaling server</button>
        )}
        <button onClick={session.stop}>Stop sharing</button>
      </TopBar>
      {offline && (
        <p className="banner" role="alert">
          Signaling server is down. Running videos continue, but nobody new can join.
          Bring it back with <code>npm run signaling</code> or <code>docker compose up -d signaling</code>
        </p>
      )}
      <main className="stage sharing">
        <div className="column">
          <section className="card room">
            <div><span>Room code</span><strong data-testid="room-code">{state.code ?? '......'}</strong></div>
            <div><span>Viewers</span><strong data-testid="viewer-count">{state.viewers.length}/{MAX_VIEWERS}</strong></div>
            <div><span>Total upload</span><strong data-testid="upload">{formatRate(upload)}</strong></div>
            {state.code && <button onClick={copyLink}>{copied ? 'Link copied' : 'Copy link'}</button>}
          </section>
          <Video stream={session.stream} />
          <Events events={state.events} />
        </div>
        <aside className="column">
          <ByteCompare signaling={state.signalingBytes} video={videoBytes} />
          {state.viewers.length === 0 && <p className="card">No viewers yet. Each viewer adds one connection and one upload.</p>}
          {state.viewers.map(({ id, stats }) => <Inspector key={id} title={id} stats={stats} />)}
        </aside>
      </main>
    </>
  );
}
