import { useState, type ReactNode } from 'react';
import type { SignalingStatus } from '../rtc/signalingClient.ts';

const SIGNALING_LABEL: Record<SignalingStatus, string> = {
  connecting: 'connecting',
  online: 'online',
  offline: 'OFFLINE, retrying',
};

interface Props {
  signaling?: SignalingStatus;
  children?: ReactNode;
}

export function TopBar({ signaling, children }: Props) {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches);

  function toggleTheme() {
    document.documentElement.dataset.theme = dark ? 'light' : 'dark';
    setDark(!dark);
  }

  return (
    <header className="topbar">
      <strong className="brand">Direct Share</strong>
      {signaling && (
        <span className={`pill ${signaling}`} data-testid="signaling" role="status">
          Signaling server: {SIGNALING_LABEL[signaling]}
        </span>
      )}
      <span className="spacer" />
      {children}
      <button onClick={toggleTheme}>{dark ? 'Light mode' : 'Dark mode'}</button>
    </header>
  );
}
