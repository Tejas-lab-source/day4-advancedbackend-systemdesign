import { useSyncExternalStore } from 'react';
import type { ViewerSession } from '../rtc/viewerSession.ts';
import { ByteCompare, Events, Inspector } from './Inspector.tsx';
import { TopBar } from './TopBar.tsx';
import { Video } from './Video.tsx';

export function ViewerView({ session, onExit }: { session: ViewerSession; onExit: () => void }) {
  const state = useSyncExternalStore(session.subscribe, session.getState);

  if (state.ended) {
    return (
      <>
        <TopBar />
        <main className="home">
          <h1 data-testid="ended">{state.ended}</h1>
          <button className="primary" onClick={onExit}>Back to start</button>
        </main>
      </>
    );
  }

  const offline = state.signaling === 'offline';

  return (
    <>
      <TopBar signaling={state.signaling}>
        <button onClick={session.leave}>Leave room</button>
      </TopBar>
      {offline && (
        <p className="banner" role="alert">
          {state.live
            ? 'Signaling server is down. This video still plays, because it comes straight from the sharer.'
            : 'Cannot join: the signaling server is down, so nobody can introduce you. Still trying.'}
        </p>
      )}
      <main className="stage">
        <div className="column">
          {state.stream && state.live
            ? <Video stream={state.stream} />
            : <div className="placeholder">{offline ? 'No introduction, no video.' : `Joining room ${state.code}...`}</div>}
          <Events events={state.events} />
        </div>
        <aside className="column">
          <ByteCompare signaling={state.signalingBytes} video={state.stats?.totalBytes ?? 0} />
          <Inspector title={state.viewerId ?? 'Not joined yet'} stats={state.stats} />
        </aside>
      </main>
    </>
  );
}
