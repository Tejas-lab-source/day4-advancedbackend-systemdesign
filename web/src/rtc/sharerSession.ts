import type { ServerMessage, Signal } from '../../../shared/protocol.ts';
import { onPeerGone } from './peer.ts';
import { SignalingClient, type SignalingStatus } from './signalingClient.ts';
import { StatsReader, type PeerStats } from './stats.ts';
import { addEvent, Store, type LogEvent } from './store.ts';

export interface SharerState {
  code: string | null;
  signaling: SignalingStatus;
  signalingBytes: number;
  demoControls: boolean;
  viewers: { id: string; stats: PeerStats | null }[];
  events: LogEvent[];
  stopped: boolean;
}

interface Peer {
  pc: RTCPeerConnection;
  reader: StatsReader;
}

/** The person who shares. Mesh: one RTCPeerConnection, so one full upload, per viewer. */
export class SharerSession extends Store<SharerState> {
  readonly stream: MediaStream;
  private signaling: SignalingClient;
  private peers = new Map<string, Peer>();
  private iceServers: RTCIceServer[] = [];
  private statsTimer: number;

  constructor(stream: MediaStream) {
    super({
      code: null,
      signaling: 'connecting',
      signalingBytes: 0,
      demoControls: false,
      viewers: [],
      events: [],
      stopped: false,
    });
    this.stream = stream;
    const [track] = stream.getVideoTracks();
    track.contentHint = 'detail'; // prefer sharp text over smooth motion
    // Fires when the user presses the browser's own "Stop sharing" button.
    track.onended = () => this.stop();

    this.signaling = new SignalingClient(this.onStatus, this.onMessage);
    this.statsTimer = window.setInterval(() => this.readStats(), 1000);
  }

  private onStatus = (signaling: SignalingStatus): void => {
    const wasOnline = this.getState().signaling === 'online';
    this.update({ signaling });
    if (signaling === 'online') this.signaling.send({ type: 'create', code: this.getState().code ?? undefined });
    if (signaling === 'offline' && wasOnline) {
      this.log('Signaling server is gone. Nobody new can join. Running videos do not need it.', 'bad');
    }
  };

  private onMessage = (message: ServerMessage): void => {
    switch (message.type) {
      case 'created': {
        this.iceServers = message.iceServers;
        const reclaimed = this.getState().code !== null;
        this.update({ code: message.code, demoControls: message.demoControls });
        this.log(reclaimed ? `Signaling is back. Room ${message.code} reclaimed.` : `Room ${message.code} is open.`, 'good');
        break;
      }
      case 'viewer-joined':
        // After a signaling restart, viewers announce themselves again. Their video never
        // stopped, so do not touch a healthy connection.
        if (this.peers.get(message.viewerId)?.pc.connectionState === 'connected') break;
        void this.callViewer(message.viewerId);
        break;
      case 'viewer-left': {
        // "lost" means only the WebSocket broke. A connected video decides for itself (onPeerGone).
        const connected = this.peers.get(message.viewerId)?.pc.connectionState === 'connected';
        if (message.reason === 'left' || !connected) this.dropPeer(message.viewerId, 'left');
        break;
      }
      case 'signal':
        void this.onSignal(message.from, message.signal);
        break;
      case 'error':
        // Our old socket still holds the room until the server's heartbeat removes it.
        if (message.code === 'room-taken') {
          setTimeout(() => this.signaling.send({ type: 'create', code: this.getState().code ?? undefined }), 2000);
        }
    }
  };

  /** Creates a new connection to one viewer and sends the offer. */
  private async callViewer(viewerId: string): Promise<void> {
    this.peers.get(viewerId)?.pc.close();
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.peers.set(viewerId, { pc, reader: new StatsReader(pc) });
    this.log(`${viewerId} joined. Sending an offer.`);

    for (const track of this.stream.getTracks()) pc.addTrack(track, this.stream);
    // Trickle ICE: send every address as soon as it is found, do not wait for all of them.
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.signal(viewerId, { kind: 'ice', candidate: candidate.toJSON() });
    };
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'connected') this.log(`${viewerId} is connected. Video is flowing.`, 'good');
      void this.readStats();
    });
    onPeerGone(pc, (how) => {
      // Ignore a late timer from an old connection that was already replaced.
      if (this.peers.get(viewerId)?.pc !== pc) return;
      this.dropPeer(viewerId, how === 'closed' ? 'left' : 'vanished');
    });

    await pc.setLocalDescription(); // creates the offer and starts gathering addresses
    this.signal(viewerId, { kind: 'offer', sdp: pc.localDescription!.sdp });
    void this.readStats();
  }

  private async onSignal(viewerId: string, signal: Signal): Promise<void> {
    const pc = this.peers.get(viewerId)?.pc;
    if (!pc) return;
    try {
      if (signal.kind === 'answer') await pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
      if (signal.kind === 'ice') await pc.addIceCandidate(signal.candidate);
    } catch (error) {
      console.warn('[WEBRTC] could not use a signal from', viewerId, error);
    }
  }

  private signal(viewerId: string, signal: Signal): void {
    this.signaling.send({ type: 'signal', to: viewerId, signal });
  }

  /** Cleanup for one viewer: close the connection, which stops its encoder and its upload. */
  private dropPeer(viewerId: string, why: string): void {
    const peer = this.peers.get(viewerId);
    if (!peer) return;
    peer.pc.close();
    this.peers.delete(viewerId);
    this.log(`${viewerId} ${why}. Cleaned up: connection closed, one upload less.`, 'bad');
    void this.readStats();
  }

  private async readStats(): Promise<void> {
    const viewers = await Promise.all(
      [...this.peers].map(async ([id, { reader }]) => ({ id, stats: await reader.read() })),
    );
    // A viewer may have left while we were waiting for getStats().
    this.update({
      viewers: viewers.filter(({ id }) => this.peers.has(id)),
      signalingBytes: this.signaling.bytes,
    });
  }

  private log(text: string, tone?: LogEvent['tone']): void {
    console.log(`[WEBRTC] ${text}`);
    this.update({ events: addEvent(this.getState().events, text, tone) });
  }

  killSignaling = (): void => this.signaling.send({ type: 'demo-kill' });

  stop = (): void => {
    if (this.getState().stopped) return;
    clearInterval(this.statsTimer);
    this.stream.getTracks().forEach((track) => track.stop());
    this.peers.forEach(({ pc }) => pc.close());
    this.peers.clear();
    this.signaling.close();
    this.update({ stopped: true, viewers: [] });
  };
}
