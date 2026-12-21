import Peer, { DataConnection } from 'peerjs';
import { GameModeType, Team, WeaponId } from '../engine/types';

export interface SignalPayload {
  v: 1;
  t: 'offer' | 'answer';
  n: string;
  s: string; // SDP
}

export interface NetPeerInfo {
  id: string;
  name: string;
  team: Team;
  connected: boolean;
}

export interface NetPlayerSnap {
  id: string;
  name: string;
  team: Team;
  pos: [number, number, number];
  yaw: number;
  hp: number;
  maxHp: number;
  armor: number;
  alive: boolean;
  flag: Team;
  kills: number;
  deaths: number;
  weapon: WeaponId;
}

export interface NetBotSnap {
  id: string;
  pos: [number, number, number];
  yaw: number;
  hp: number;
  alive: boolean;
  flag: Team;
}

export type NetMessage =
  | { type: 'hello'; name: string }
  | { type: 'roster'; peers: NetPeerInfo[] }
  | {
      type: 'start';
      mode: GameModeType;
      seed: string;
      stage: number;
      ctfLimit: number;
      assignedTeam: Team;
      peers: NetPeerInfo[];
    }
  | {
      type: 'c_state';
      pos: [number, number, number];
      yaw: number;
      pitch: number;
      weapon: WeaponId;
      alive: boolean;
    }
  | {
      type: 'c_fire';
      weapon: WeaponId;
      alt: boolean;
      origin: [number, number, number];
      dir: [number, number, number];
      homingTargetId?: string;
    }
  | {
      type: 'h_snap';
      redScore: number;
      blueScore: number;
      fragLimit: number;
      ctfLimit: number;
      matchOver: boolean;
      winnerText: string;
      redDrop: [number, number, number] | null;
      blueDrop: [number, number, number] | null;
      players: NetPlayerSnap[];
      bots: NetBotSnap[];
    }
  | {
      type: 'h_fx';
      kind: 'proj' | 'hitscan' | 'hit' | 'announce' | 'kill';
      data: Record<string, unknown>;
    };

export interface TurnConfig {
  urls: string;
  username?: string;
  credential?: string;
}

function buildRtcConfig(turn?: TurnConfig | null): RTCConfiguration {
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];
  if (turn && turn.urls.trim()) {
    iceServers.push({
      urls: turn.urls.trim(),
      username: turn.username?.trim() || undefined,
      credential: turn.credential?.trim() || undefined,
    });
  }
  return { iceServers, iceCandidatePoolSize: 4 };
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function encodeSignal(payload: SignalPayload): Promise<string> {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const outPromise = new Response(cs.readable).arrayBuffer();
      const writer = cs.writable.getWriter();
      void writer.write(jsonBytes).then(() => writer.close());
      const compressed = new Uint8Array(await outPromise);
      return 'FC1:' + toBase64Url(compressed);
    } catch {
      // Fall through to uncompressed
    }
  }
  return 'FC0:' + toBase64Url(jsonBytes);
}

export async function decodeSignal(raw: string): Promise<SignalPayload> {
  const trimmed = raw.trim();
  if (trimmed.startsWith('FC1:') && typeof DecompressionStream !== 'undefined') {
    const bytes = fromBase64Url(trimmed.slice(4));
    const ds = new DecompressionStream('deflate-raw');
    const outPromise = new Response(ds.readable).arrayBuffer();
    const writer = ds.writable.getWriter();
    void writer.write(bytes as unknown as BufferSource).then(() => writer.close());
    const out = new Uint8Array(await outPromise);
    return JSON.parse(new TextDecoder().decode(out)) as SignalPayload;
  }
  if (trimmed.startsWith('FC0:')) {
    const bytes = fromBase64Url(trimmed.slice(4));
    return JSON.parse(new TextDecoder().decode(bytes)) as SignalPayload;
  }
  throw new Error('Invalid Ferroclash P2P code (expected FC1: or FC0:).');
}

interface IceStats {
  host: number;
  srflx: number;
  relay: number;
}

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 5000): Promise<IceStats> {
  const stats: IceStats = { host: 0, srflx: 0, relay: 0 };
  if (pc.iceGatheringState === 'complete') return Promise.resolve(stats);
  return new Promise((resolve) => {
    let done = false;
    let earlyTimer: number | null = null;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(maxTimer);
      if (earlyTimer !== null) window.clearTimeout(earlyTimer);
      pc.removeEventListener('icegatheringstatechange', onState);
      pc.removeEventListener('icecandidate', onCand);
      resolve(stats);
    };
    const maxTimer = window.setTimeout(finish, timeoutMs);
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const onCand = (ev: RTCPeerConnectionIceEvent) => {
      if (!ev.candidate) {
        finish();
        return;
      }
      const c = ev.candidate.candidate || '';
      if (c.includes(' typ relay')) stats.relay++;
      else if (c.includes(' typ srflx')) stats.srflx++;
      else if (c.includes(' typ host')) stats.host++;

      if ((stats.srflx > 0 || stats.relay > 0) && earlyTimer === null) {
        earlyTimer = window.setTimeout(finish, 750);
      }
    };
    pc.addEventListener('icegatheringstatechange', onState);
    pc.addEventListener('icecandidate', onCand);
  });
}

interface PeerConnSlot {
  id: string;
  name: string;
  team: Team;
  pc: RTCPeerConnection | null;
  eventsCh: RTCDataChannel | null;
  stateCh: RTCDataChannel | null;
  peerConn?: DataConnection;
  connected: boolean;
}

export class P2PNetwork {
  public role: 'none' | 'host' | 'guest' = 'none';
  public localId = 'host';
  public localName = 'OPERATOR';
  public localTeam: Team = 'blue';
  public roomCode = '';

  private peerJs: Peer | null = null;
  private peers = new Map<string, PeerConnSlot>();
  private pendingHostSlot: PeerConnSlot | null = null;
  private guestSlot: PeerConnSlot | null = null;
  private nextGuestIdx = 1;

  public onPeersChanged: ((peers: NetPeerInfo[]) => void) | null = null;
  public onMessage: ((fromId: string, msg: NetMessage) => void) | null = null;
  public onConnected: (() => void) | null = null;
  public onDisconnected: ((reason: string) => void) | null = null;

  public isActive(): boolean {
    return this.role !== 'none' && (this.peers.size > 0 || (this.guestSlot?.connected ?? false));
  }

  public isHost(): boolean {
    return this.role === 'host';
  }

  public isGuest(): boolean {
    return this.role === 'guest';
  }

  public getPeers(): NetPeerInfo[] {
    if (this.role === 'host') {
      const list: NetPeerInfo[] = [
        { id: 'host', name: this.localName, team: this.localTeam, connected: true },
      ];
      for (const slot of this.peers.values()) {
        list.push({ id: slot.id, name: slot.name, team: slot.team, connected: slot.connected });
      }
      return list;
    }
    if (this.role === 'guest' && this.guestSlot) {
      return [
        { id: 'host', name: this.guestSlot.name || 'HOST', team: 'blue', connected: this.guestSlot.connected },
        { id: this.localId, name: this.localName, team: this.localTeam, connected: this.guestSlot.connected },
      ];
    }
    return [];
  }

  public setPeerTeam(peerId: string, team: Team): void {
    if (peerId === 'host') {
      this.localTeam = team;
    } else {
      const slot = this.peers.get(peerId);
      if (slot) slot.team = team;
    }
    this.broadcastRoster();
    this.onPeersChanged?.(this.getPeers());
  }

  public lastIceStats: IceStats = { host: 0, srflx: 0, relay: 0 };

  public async hostRoom(hostName: string, turn?: TurnConfig | null): Promise<string> {
    this.disconnect();
    this.role = 'host';
    this.localId = 'host';
    this.localName = hostName.trim() || 'HOST';
    this.localTeam = 'blue';

    const code = String(1000 + Math.floor(Math.random() * 9000));
    const peerId = `ferroclash-${code}`;
    const peer = new Peer(peerId, { config: buildRtcConfig(turn) });
    this.peerJs = peer;

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('PeerJS signaling timeout')), 8000);
      peer.once('open', () => {
        window.clearTimeout(timer);
        resolve();
      });
      peer.once('error', (err) => {
        window.clearTimeout(timer);
        reject(err);
      });
    });

    this.roomCode = code;
    peer.on('connection', (conn) => {
      const id = `peer_${this.nextGuestIdx++}`;
      const defaultTeam: Team = this.peers.size % 2 === 0 ? 'red' : 'blue';
      const slot: PeerConnSlot = {
        id,
        name: `GUEST-${this.nextGuestIdx - 1}`,
        team: defaultTeam,
        pc: null,
        eventsCh: null,
        stateCh: null,
        peerConn: conn,
        connected: false,
      };
      this.peers.set(id, slot);
      this.wirePeerJsConn(slot, conn);
    });
    peer.on('error', (err) => {
      this.onDisconnected?.(err.message || 'PeerJS host error');
    });

    this.onPeersChanged?.(this.getPeers());
    return code;
  }

  public async joinRoom(rawCode: string, guestName: string, turn?: TurnConfig | null): Promise<void> {
    this.disconnect();
    this.role = 'guest';
    this.localId = 'guest';
    this.localName = guestName.trim() || 'GUEST';

    const cleanCode = rawCode.trim().toUpperCase().replace(/^FERROCLASH-/, '').replace(/^FC-/, '');
    if (!cleanCode) throw new Error('Enter a valid room code (e.g. 4821).');
    this.roomCode = cleanCode;

    const peer = new Peer({ config: buildRtcConfig(turn) });
    this.peerJs = peer;

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('PeerJS signaling timeout')), 8000);
      peer.once('open', () => {
        window.clearTimeout(timer);
        resolve();
      });
      peer.once('error', (err) => {
        window.clearTimeout(timer);
        reject(err);
      });
    });

    const conn = peer.connect(`ferroclash-${cleanCode}`, { reliable: true });
    const slot: PeerConnSlot = {
      id: 'host',
      name: 'HOST',
      team: 'blue',
      pc: null,
      eventsCh: null,
      stateCh: null,
      peerConn: conn,
      connected: false,
    };
    this.guestSlot = slot;
    this.wirePeerJsConn(slot, conn);

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error(`Could not connect to Room ${cleanCode} (check code or add TURN relay)`)), 9000);
      conn.once('open', () => {
        window.clearTimeout(timer);
        resolve();
      });
      conn.once('error', (err) => {
        window.clearTimeout(timer);
        reject(err);
      });
    });
  }

  private wirePeerJsConn(slot: PeerConnSlot, conn: DataConnection): void {
    conn.on('open', () => {
      slot.connected = true;
      if (this.role === 'guest') {
        this.sendToHost({ type: 'hello', name: this.localName }, true);
        this.onConnected?.();
      } else if (this.role === 'host') {
        this.broadcastRoster();
      }
      this.onPeersChanged?.(this.getPeers());
    });
    conn.on('data', (raw) => {
      try {
        const msg = (typeof raw === 'string' ? JSON.parse(raw) : raw) as NetMessage;
        if (msg.type === 'hello' && this.role === 'host') {
          slot.name = msg.name || slot.name;
          this.broadcastRoster();
          this.onPeersChanged?.(this.getPeers());
          return;
        }
        this.onMessage?.(slot.id, msg);
      } catch {
        // ignore malformed packets
      }
    });
    conn.on('close', () => {
      slot.connected = false;
      if (this.role === 'host') {
        this.peers.delete(slot.id);
        this.broadcastRoster();
        this.onPeersChanged?.(this.getPeers());
      } else {
        this.onPeersChanged?.(this.getPeers());
        this.onDisconnected?.('Host closed the room');
      }
    });
  }

  public async createHostInvite(hostName: string, turn?: TurnConfig | null): Promise<string> {
    this.role = 'host';
    this.localId = 'host';
    this.localName = hostName.trim() || 'HOST';
    this.localTeam = 'blue';

    if (this.pendingHostSlot) {
      try {
        this.pendingHostSlot.pc?.close();
      } catch {
        // ignore
      }
    }

    const id = `peer_${this.nextGuestIdx++}`;
    const pc = new RTCPeerConnection(buildRtcConfig(turn));
    const eventsCh = pc.createDataChannel('events', { ordered: true });
    const stateCh = pc.createDataChannel('state', { ordered: false, maxRetransmits: 0 });

    const defaultTeam: Team = this.peers.size % 2 === 0 ? 'red' : 'blue';
    const slot: PeerConnSlot = {
      id,
      name: `GUEST-${this.nextGuestIdx - 1}`,
      team: defaultTeam,
      pc,
      eventsCh,
      stateCh,
      connected: false,
    };
    this.wireHostSlot(slot, eventsCh, stateCh);
    this.pendingHostSlot = slot;

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.lastIceStats = await waitForIceGathering(pc);

    return encodeSignal({
      v: 1,
      t: 'offer',
      n: this.localName,
      s: pc.localDescription?.sdp ?? offer.sdp ?? '',
    });
  }

  public async acceptGuestAnswer(answerCode: string): Promise<void> {
    if (!this.pendingHostSlot) {
      throw new Error('Create an invite first before accepting an answer.');
    }
    const decoded = await decodeSignal(answerCode);
    if (decoded.t !== 'answer') {
      throw new Error('Expected a Guest Answer code, not an Offer.');
    }
    const slot = this.pendingHostSlot;
    slot.name = decoded.n || slot.name;
    if (!slot.pc) throw new Error('No active peer connection.');
    await slot.pc.setRemoteDescription({ type: 'answer', sdp: decoded.s });
    this.peers.set(slot.id, slot);
    this.pendingHostSlot = null;
    this.onPeersChanged?.(this.getPeers());
  }

  public async joinWithOffer(offerCode: string, guestName: string, turn?: TurnConfig | null): Promise<string> {
    this.disconnect();
    this.role = 'guest';
    this.localId = 'guest';
    this.localName = guestName.trim() || 'GUEST';

    const decoded = await decodeSignal(offerCode);
    if (decoded.t !== 'offer') {
      throw new Error('Expected a Host Offer code.');
    }

    const pc = new RTCPeerConnection(buildRtcConfig(turn));
    const slot: PeerConnSlot = {
      id: 'host',
      name: decoded.n || 'HOST',
      team: 'blue',
      pc,
      eventsCh: null,
      stateCh: null,
      connected: false,
    };
    this.guestSlot = slot;

    pc.ondatachannel = (ev) => {
      const ch = ev.channel;
      if (ch.label === 'events') {
        slot.eventsCh = ch;
        this.wireChannel(slot, ch, true);
      } else if (ch.label === 'state') {
        slot.stateCh = ch;
        this.wireChannel(slot, ch, false);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        slot.connected = false;
        this.onPeersChanged?.(this.getPeers());
        const detail =
          pc.connectionState === 'failed'
            ? this.lastIceStats.srflx === 0 && this.lastIceStats.relay === 0
              ? 'Host connection failed (no public ICE candidates — check firewall or add a TURN relay)'
              : 'Host connection failed (Symmetric NAT / firewall blocked direct P2P — try same Wi-Fi or add a TURN relay)'
            : `Host connection ${pc.connectionState}`;
        this.onDisconnected?.(detail);
      }
    };

    await pc.setRemoteDescription({ type: 'offer', sdp: decoded.s });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    this.lastIceStats = await waitForIceGathering(pc);

    return encodeSignal({
      v: 1,
      t: 'answer',
      n: this.localName,
      s: pc.localDescription?.sdp ?? answer.sdp ?? '',
    });
  }

  private wireHostSlot(slot: PeerConnSlot, eventsCh: RTCDataChannel, stateCh: RTCDataChannel): void {
    this.wireChannel(slot, eventsCh, true);
    this.wireChannel(slot, stateCh, false);
    if (!slot.pc) return;
    slot.pc.onconnectionstatechange = () => {
      if (!slot.pc) return;
      if (slot.pc.connectionState === 'disconnected' || slot.pc.connectionState === 'failed' || slot.pc.connectionState === 'closed') {
        slot.connected = false;
        this.peers.delete(slot.id);
        this.broadcastRoster();
        this.onPeersChanged?.(this.getPeers());
      }
    };
  }

  private wireChannel(slot: PeerConnSlot, ch: RTCDataChannel, isEvents: boolean): void {
    ch.onopen = () => {
      if (isEvents) {
        slot.connected = true;
        if (this.role === 'guest') {
          this.sendToHost({ type: 'hello', name: this.localName }, true);
          this.onConnected?.();
        } else if (this.role === 'host') {
          this.broadcastRoster();
        }
        this.onPeersChanged?.(this.getPeers());
      }
    };
    ch.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as NetMessage;
        if (msg.type === 'hello' && this.role === 'host') {
          slot.name = msg.name || slot.name;
          this.broadcastRoster();
          this.onPeersChanged?.(this.getPeers());
          return;
        }
        this.onMessage?.(slot.id, msg);
      } catch {
        // Ignore malformed packets
      }
    };
  }

  public broadcastRoster(): void {
    if (this.role !== 'host') return;
    this.broadcast({ type: 'roster', peers: this.getPeers() }, true);
  }

  private sendSlotRaw(slot: PeerConnSlot, raw: string, reliable: boolean): void {
    if (slot.peerConn) {
      if (slot.peerConn.open) {
        try {
          slot.peerConn.send(raw);
        } catch {
          // ignore
        }
      }
      return;
    }
    const ch = reliable ? slot.eventsCh : slot.stateCh ?? slot.eventsCh;
    if (ch && ch.readyState === 'open') {
      try {
        ch.send(raw);
      } catch {
        // ignore transient send errors
      }
    }
  }

  public sendToPeer(peerId: string, msg: NetMessage, reliable = false): void {
    const slot = this.peers.get(peerId);
    if (!slot) return;
    this.sendSlotRaw(slot, JSON.stringify(msg), reliable);
  }

  public broadcast(msg: NetMessage, reliable = false): void {
    if (this.role !== 'host') return;
    const raw = JSON.stringify(msg);
    for (const slot of this.peers.values()) {
      this.sendSlotRaw(slot, raw, reliable);
    }
  }

  public sendToHost(msg: NetMessage, reliable = false): void {
    if (this.role !== 'guest' || !this.guestSlot) return;
    this.sendSlotRaw(this.guestSlot, JSON.stringify(msg), reliable);
  }

  public disconnect(): void {
    if (this.peerJs) {
      try {
        this.peerJs.destroy();
      } catch {
        // ignore
      }
      this.peerJs = null;
    }
    this.roomCode = '';
    if (this.pendingHostSlot) {
      try {
        this.pendingHostSlot.pc?.close();
      } catch {
        // ignore
      }
      this.pendingHostSlot = null;
    }
    for (const slot of this.peers.values()) {
      try {
        slot.peerConn?.close();
        slot.pc?.close();
      } catch {
        // ignore
      }
    }
    this.peers.clear();
    if (this.guestSlot) {
      try {
        this.guestSlot.peerConn?.close();
        this.guestSlot.pc?.close();
      } catch {
        // ignore
      }
      this.guestSlot = null;
    }
    this.role = 'none';
    this.onPeersChanged?.([]);
  }
}
