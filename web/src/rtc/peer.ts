// A short Wi-Fi hiccup also shows up as "disconnected", so wait before giving up.
const GRACE_MS = 5000;

/**
 * Tells us when the direct connection is really gone.
 * It asks the connection itself, not the signaling server, so cleanup still works
 * while that server is dead. There are two ways to find out:
 *  - 'closed': the other browser called close(). Its DTLS layer says goodbye, so we know at once.
 *  - 'lost':   the other side crashed or its network died. Only silence tells us, so it takes seconds.
 */
export function onPeerGone(pc: RTCPeerConnection, gone: (how: 'closed' | 'lost') => void): void {
  let timer: number | undefined;
  pc.addEventListener('connectionstatechange', () => {
    clearTimeout(timer);
    if (pc.connectionState === 'connected') {
      const dtls = pc.getTransceivers()[0]?.receiver.transport;
      if (dtls) dtls.onstatechange = () => dtls.state === 'closed' && gone('closed');
    }
    if (pc.connectionState === 'failed') gone('lost');
    if (pc.connectionState === 'disconnected') {
      timer = window.setTimeout(() => {
        if (pc.connectionState === 'disconnected') gone('lost');
      }, GRACE_MS);
    }
  });
}
