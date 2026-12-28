import { useState } from 'react';
import { Home } from './components/Home.tsx';
import { SharerView } from './components/SharerView.tsx';
import { ViewerView } from './components/ViewerView.tsx';
import { SharerSession } from './rtc/sharerSession.ts';
import { ViewerSession } from './rtc/viewerSession.ts';

export function App() {
  // Sessions start in click handlers, not in effects: getDisplayMedia needs a real click.
  const [session, setSession] = useState<SharerSession | ViewerSession | null>(null);

  if (session instanceof SharerSession) return <SharerView session={session} onExit={() => setSession(null)} />;
  if (session instanceof ViewerSession) return <ViewerView session={session} onExit={() => setSession(null)} />;
  return (
    <Home
      onStream={(stream) => setSession(new SharerSession(stream))}
      onJoin={(code) => setSession(new ViewerSession(code))}
    />
  );
}
