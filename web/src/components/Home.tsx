import { useState } from 'react';
import { CODE_LENGTH, isRoomCode } from '../../../shared/protocol.ts';
import { TopBar } from './TopBar.tsx';

interface Props {
  onStream: (stream: MediaStream) => void;
  onJoin: (code: string) => void;
}

export function Home({ onStream, onJoin }: Props) {
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('room')?.toUpperCase() ?? '');
  const [error, setError] = useState('');

  async function share() {
    // Browsers hide this API on plain http, except on localhost. Phones do not have it at all.
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError('This browser cannot share a screen here. Use a desktop browser on localhost or HTTPS.');
      return;
    }
    try {
      onStream(await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: false }));
    } catch (reason) {
      const denied = reason instanceof DOMException && reason.name === 'NotAllowedError';
      setError(denied ? 'Screen sharing was cancelled or not allowed.' : `Could not capture the screen: ${reason}`);
    }
  }

  return (
    <>
      <TopBar />
      <main className="home">
        <h1>Share your screen, browser to browser.</h1>
        <p className="lead">The server only introduces you. The video never passes through it.</p>
        <div className="home-actions">
          <section className="card">
            <h2>Share</h2>
            <p>Pick a screen, a window or a tab. You get a room code for up to 4 viewers.</p>
            <button className="primary" onClick={share}>Share my screen</button>
          </section>
          <form
            className="card"
            onSubmit={(event) => {
              event.preventDefault();
              if (isRoomCode(code)) onJoin(code);
              else setError(`A room code has ${CODE_LENGTH} letters and digits. It never uses 0, O, 1, I or L.`);
            }}
          >
            <h2>Watch</h2>
            <label htmlFor="code">Room code</label>
            <input
              id="code"
              value={code}
              maxLength={CODE_LENGTH}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
            <button className="primary">Join room</button>
          </form>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </main>
    </>
  );
}
