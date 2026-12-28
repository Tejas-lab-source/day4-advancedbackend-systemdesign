import type { ErrorCode, ServerMessage, Signal } from '../../../shared/protocol.ts';
import { onPeerGone } from './peer.ts';
import { SignalingClient, type SignalingStatus } from './signalingClient.ts';
import { StatsReader, type PeerStats } from './stats.ts';
import { addEvent, Store, type LogEvent } from './store.ts';

export interface ViewerState {
  code: string;
  viewerId: string | null;
  signaling: SignalingStatus;
  signalingBytes: number;
  stream: MediaStream | null;
  live: boolean;
  stats: PeerStats | null;
  events: LogEvent[];
  ended: string | null; // the reason, once it is over
}

const REJOIN_MS = 2000;

/** The person who watches. One connection, and it only receives. */
export class ViewerSession extends Store<ViewerState> {
  private signaling: SignalingClient;
  private pc: RTCPeerConnection | null = null;
  private reader: StatsReader | null = null;
  private iceServers: RTCIceServer[] = [];
  private sawOffline = false;
  private statsTimer: number;

  constructor(code: string) {
    super({
      code,
      viewerId: null,
      signaling: 'connecting',
      signalingBytes: 0,
      stream: null,
      live: false,
      stats: null,
      events: [],
      ended: null,
    });
    this.signaling = new SignalingClient(this.onStatus, this.onMessage);
    this.statsTimer = window.setInterval(() => this.readStats(), 1000);
    // Say goodbye when the tab closes, so the sharer cleans up faster.
    window.addEventListener('pagehide', this.leave);
  }

  private join = (): void => {
    const { code, viewerId } = this.getState();
    this.signaling.send({ type: 'join', code, viewerId: viewerId ?? undefined });
  };

  private onStatus = (signaling: SignalingStatus): void => {
    const before = this.getState().signaling;
    this.update({ signaling });
    if (signaling === 'online') this.join();
    if (signaling === 'offline' && before !== 'offline') {
      this.sawOffline = true;
      if (this.getState().live) this.log('Signaling server is gone. The video does not need it.', 'bad');
      else this.log('Cannot reach the signaling server, so nobody can introduce us.', 'bad');
    }
  };

  private onMessage = (message: ServerMessage): void => {
    switch (message.type) {
      case 'joined':
        this.iceServers = message.iceServers;
        this.update({ viewerId: message.viewerId });
        this.log(`Joined room ${message.code} as ${message.viewerId}.`);
        break;
      case 'signal':
        void this.onSignal(message.signal);
        break;
      case 'room-closed':
        if (message.reason === 'stopped') this.end('The sharer stopped sharing.');
        else setTimeout(this.join, REJOIN_MS); // the sharer is reconnecting, the video may be fine
        break;
      case 'error':
        this.onError(message.code);
    }
  };

  private onError(code: ErrorCode): void {
    // After a server restart the room is unknown until the sharer reclaims it. Try again.
    const mayComeBack = code === 'id-in-use' || (code === 'room-not-found' && (this.sawOffline || this.getState().live));
    if (mayComeBack) setTimeout(this.join, REJOIN_MS);
    else if (this.getState().live) this.log(`Signaling says ${code}. The video keeps running.`);
    else if (code === 'room-full') this.end('This room is full (4 viewers).');
    else this.end('No room with this code.');
  }

  private async onSignal(signal: Signal): Promise<void> {
    try {
      if (signal.kind === 'offer') await this.answer(signal.sdp);
      if (signal.kind === 'ice') await this.pc?.addIceCandidate(signal.candidate);
    } catch (error) {
      console.warn('[WEBRTC] could not use a signal from the sharer', error);
    }
  }

  private async answer(offerSdp: string): Promise<void> {
    this.pc?.close();
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;
    this.reader = new StatsReader(pc);
    this.log('Offer received. Sending an answer.');

    pc.ontrack = ({ streams }) => this.update({ stream: streams[0] });
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.signaling.send({ type: 'signal', signal: { kind: 'ice', candidate: candidate.toJSON() } });
    };
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'connected' && !this.getState().live) {
        this.update({ live: true });
        this.log('Connected to the sharer. Video is flowing.', 'good');
      }
      void this.readStats();
    });
    onPeerGone(pc, (how) => {
      if (this.pc !== pc) return;
      if (how === 'closed') this.end('The sharer stopped sharing.');
      else if (this.getState().live) this.end('The connection to the sharer was lost.');
      else this.end('No direct path between the two networks was found. This usually needs a TURN server.');
    });

    // No await before this line: ICE candidates that arrive next are then queued behind it.
    await pc.setRemoteDescription({ type: 'offer', sdp: offerSdp });
    await pc.setLocalDescription(); // creates the answer
    this.signaling.send({ type: 'signal', signal: { kind: 'answer', sdp: pc.localDescription!.sdp } });
  }

  private async readStats(): Promise<void> {
    const stats = (await this.reader?.read()) ?? null;
    if (this.getState().ended) return;
    this.update({ stats, signalingBytes: this.signaling.bytes });
  }

  private log(text: string, tone?: LogEvent['tone']): void {
    console.log(`[WEBRTC] ${text}`);
    this.update({ events: addEvent(this.getState().events, text, tone) });
  }

  private end(reason: string): void {
    if (this.getState().ended) return;
    window.removeEventListener('pagehide', this.leave);
    clearInterval(this.statsTimer);
    this.pc?.close();
    this.signaling.close();
    this.update({ ended: reason, live: false, stream: null });
  }

  leave = (): void => this.end('You left the room.');
}
