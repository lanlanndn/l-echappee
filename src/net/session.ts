// Réseau pair-à-pair (PeerJS / WebRTC). Le navigateur de l'hôte exécute le moteur et fait autorité ;
// les invités envoient des actions et reçoivent l'état complet (sans les pioches) à chaque changement.

import Peer, { type DataConnection } from 'peerjs';
import type { Action, GameState } from '../engine/types';
import { applyAction, autoPlay, createGame, playerById, publicView, seatOf, waitingFor } from '../engine/game';

export const PROTOCOL = 1;
const PREFIX = 'echappee-v1-';

export interface ChatMsg { from: string; name: string; text: string; at: number }

type ToHost =
  | { t: 'hello'; v: number; pid: string; name: string; color: string }
  | { t: 'action'; id: number; action: Action }
  | { t: 'chat'; text: string };

type ToClient =
  | { t: 'state'; state: GameState }
  | { t: 'result'; id: number; error?: string }
  | { t: 'chat'; msg: ChatMsg }
  | { t: 'chat_history'; msgs: ChatMsg[] }
  | { t: 'fatal'; error: string };

export type Status = 'connecting' | 'online' | 'reconnecting' | 'error';

export interface Session {
  code: string;
  pid: string;
  isHost: boolean;
  state: GameState | null;
  chat: ChatMsg[];
  status: Status;
  statusText: string;
  linkFailed?: boolean;
  send(action: Action): Promise<string | undefined>;
  sendChat(text: string): void;
  subscribe(fn: () => void): () => void;
  close(): void;
}

// ------------------------------------------------------------------ identité locale

const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* stockage indisponible */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* idem */ } },
};

export function localPlayerId(): string {
  // ?profil=xxx permet de jouer plusieurs joueurs depuis le même navigateur (tests, écran partagé).
  const profil = new URLSearchParams(location.search).get('profil');
  if (profil) return 'p-' + profil.replace(/[^a-z0-9]/gi, '').slice(0, 12);
  let id = store.get('echappee-pid');
  if (!id) {
    id = 'p-' + Math.random().toString(36).slice(2, 10);
    store.set('echappee-pid', id);
  }
  return id;
}

export function randomCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({ length: 5 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
}

export function savedHostGame(): { code: string; state: GameState } | null {
  const code = store.get('echappee-host-code');
  if (!code) return null;
  const raw = store.get('echappee-host-state-' + code);
  if (!raw) return null;
  try {
    const state = JSON.parse(raw) as GameState;
    return state.phase === 'ended' ? null : { code, state };
  } catch { return null; }
}

export function forgetHostGame() {
  const code = store.get('echappee-host-code');
  if (code) store.del('echappee-host-state-' + code);
  store.del('echappee-host-code');
}

// ------------------------------------------------------------------ relais TURN

export interface Relay { urls: string[]; username: string; credential: string }

/** Relais TURN enregistré sur cet appareil (accepte aussi l'ancien format : objet ou tableau RTCIceServer). */
export function savedRelay(): Relay | null {
  const raw = store.get('echappee-turn');
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    const list: RTCIceServer[] = Array.isArray(v) ? v : [v];
    const urls = list.flatMap((x) => (Array.isArray(x.urls) ? x.urls : [x.urls])).filter((u): u is string => typeof u === 'string' && /^turns?:/.test(u));
    const first = list.find((x) => x.username) ?? list[0];
    if (!urls.length || !first?.username) return null;
    return { urls, username: String(first.username), credential: String(first.credential ?? '') };
  } catch { return null; }
}

export function saveRelay(r: Relay | null) {
  if (!r) { store.del('echappee-turn'); return; }
  store.set('echappee-turn', JSON.stringify({ urls: r.urls, username: r.username, credential: r.credential }));
}

/** Le relais voyage dans le lien d'invitation (paramètre « relais »), pour que les invités n'aient rien à régler. */
export function relayToParam(r: Relay): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(r)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function adoptRelayFromUrl() {
  const u = new URL(location.href);
  const p = u.searchParams.get('relais');
  if (!p) return;
  try {
    const r = JSON.parse(decodeURIComponent(escape(atob(p.replace(/-/g, '+').replace(/_/g, '/'))))) as Relay;
    if (Array.isArray(r.urls) && r.urls.every((x) => /^turns?:/.test(x)) && r.username) saveRelay(r);
  } catch { /* paramètre invalide, ignoré */ }
  u.searchParams.delete('relais');
  history.replaceState(null, '', u);
}

function iceConfig(): RTCConfiguration {
  const servers: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const r = savedRelay();
  if (r) servers.push({ urls: r.urls, username: r.username, credential: r.credential });
  return { iceServers: servers };
}

// ------------------------------------------------------------------ base commune

abstract class Base implements Session {
  state: GameState | null = null;
  chat: ChatMsg[] = [];
  status: Status = 'connecting';
  statusText = 'Connexion…';
  protected listeners = new Set<() => void>();
  protected peer: Peer | null = null;
  protected closed = false;
  abstract isHost: boolean;
  constructor(public code: string, public pid: string) {}
  abstract send(action: Action): Promise<string | undefined>;
  abstract sendChat(text: string): void;
  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  protected emit() { for (const f of this.listeners) f(); }
  protected setStatus(s: Status, text: string) { this.status = s; this.statusText = text; this.emit(); }
  close() { this.closed = true; this.peer?.destroy(); }
}

// ------------------------------------------------------------------ hôte

export class HostSession extends Base {
  isHost = true;
  private conns = new Map<string, DataConnection>();
  private timers: ReturnType<typeof setTimeout>[] = [];
  private waitKey = '';
  private retries = 0;

  constructor(code: string, pid: string, name: string, color: string, resume?: GameState) {
    super(code, pid);
    if (resume) {
      this.state = resume;
      for (const p of this.state.players) if (!p.isBot && p.id !== pid) p.connected = false;
    } else {
      const seed = Math.floor(Math.random() * 2 ** 31);
      this.state = applyAction(createGame(pid, seed), pid, { type: 'join', name, color }).state;
    }
    store.set('echappee-host-code', code);
    this.persist();
    this.open();
    this.schedule();
  }

  private open() {
    this.peer = new Peer(PREFIX + this.code, { config: iceConfig(), debug: 0 });
    this.peer.on('open', () => { this.retries = 0; this.setStatus('online', 'Salle ouverte'); });
    this.peer.on('connection', (c) => this.accept(c));
    this.peer.on('disconnected', () => {
      if (this.closed) return;
      this.setStatus('reconnecting', 'Reconnexion au serveur de mise en relation…');
      setTimeout(() => this.peer && !this.peer.destroyed && this.peer.reconnect(), 1500);
    });
    this.peer.on('error', (err: { type?: string }) => {
      if (this.closed) return;
      if (err.type === 'unavailable-id' && this.retries < 12) {
        // Après un rechargement, l'ancien identifiant met quelques secondes à se libérer.
        this.retries++;
        this.setStatus('reconnecting', `Réouverture de la salle ${this.code}… (essai ${this.retries})`);
        this.peer?.destroy();
        setTimeout(() => this.open(), 2500);
        return;
      }
      if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
        this.setStatus('reconnecting', 'Réseau instable, nouvel essai…');
        return;
      }
      if (err.type === 'peer-unavailable') return;
      this.setStatus('error', `Erreur réseau : ${err.type ?? 'inconnue'}`);
    });
  }

  private accept(c: DataConnection) {
    let pid = '';
    c.on('data', (raw) => {
      const msg = raw as ToHost;
      if (msg.t === 'hello') {
        if (msg.v !== PROTOCOL) { c.send({ t: 'fatal', error: 'Version du jeu différente : rechargez la page.' } satisfies ToClient); return; }
        pid = msg.pid;
        this.conns.get(pid)?.close();
        this.conns.set(pid, c);
        const r = applyAction(this.state!, pid, { type: 'join', name: msg.name, color: msg.color });
        if (r.error) { c.send({ t: 'fatal', error: r.error } satisfies ToClient); return; }
        this.commit(r.state);
        c.send({ t: 'chat_history', msgs: this.chat } satisfies ToClient);
        return;
      }
      if (!pid) return;
      if (msg.t === 'action') {
        const err = this.apply(pid, msg.action);
        c.send({ t: 'result', id: msg.id, error: err } satisfies ToClient);
      } else if (msg.t === 'chat') this.pushChat(pid, msg.text);
    });
    c.on('close', () => {
      if (!pid || this.conns.get(pid) !== c) return;
      this.conns.delete(pid);
      if (this.state && playerById(this.state, seatOf(this.state, pid))) {
        const r = applyAction(this.state, this.pid, { type: 'set_connected', playerId: pid, connected: false });
        if (!r.error) this.commit(r.state);
      }
    });
  }

  private apply(actor: string, action: Action): string | undefined {
    const r = applyAction(this.state!, actor, action);
    if (r.error) return r.error;
    this.commit(r.state);
    return undefined;
  }

  private commit(s: GameState) {
    this.state = s;
    this.schedule();
    this.persist();
    const view = publicView(this.state);
    for (const c of this.conns.values()) if (c.open) c.send({ t: 'state', state: view } satisfies ToClient);
    this.emit();
  }

  private persist() {
    if (this.state) store.set('echappee-host-state-' + this.code, JSON.stringify(this.state));
  }

  /** Robots et minuteur de tour. */
  private schedule() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    const s = this.state;
    if (!s || s.phase !== 'playing') return;
    const waiting = waitingFor(s);
    const key = `${s.month}|${s.current}|${s.pending.kind}|${waiting.join(',')}`;
    const bots = waiting.filter((id) => playerById(s, id)?.isBot);
    if (bots.length) {
      this.timers.push(setTimeout(() => {
        const next = structuredClone(this.state!);
        for (const b of bots) if (waitingFor(next).includes(b)) autoPlay(next, b, true);
        next.seq++;
        this.commit(next);
      }, 900));
    }
    const humans = waiting.filter((id) => !playerById(s, id)?.isBot);
    if (!humans.length) return;
    const absent = humans.every((id) => !playerById(s, id)?.connected);
    if (key !== this.waitKey) {
      this.waitKey = key;
      const secs = absent ? 15 : s.settings.turnSeconds;
      s.deadline = secs > 0 ? Date.now() + secs * 1000 : 0;
    }
    if (s.deadline) {
      this.timers.push(setTimeout(() => {
        const r = applyAction(this.state!, this.pid, { type: 'timeout' });
        if (!r.error) { this.waitKey = ''; this.commit(r.state); }
      }, Math.max(0, s.deadline - Date.now())));
    }
  }

  private pushChat(pid: string, text: string) {
    const t = text.trim().slice(0, 300);
    if (!t) return;
    const p = this.state && playerById(this.state, seatOf(this.state, pid));
    const msg: ChatMsg = { from: this.state ? seatOf(this.state, pid) : pid, name: p?.name ?? '?', text: t, at: Date.now() };
    this.chat = [...this.chat.slice(-60), msg];
    for (const c of this.conns.values()) if (c.open) c.send({ t: 'chat', msg } satisfies ToClient);
    this.emit();
  }

  async send(action: Action) {
    return this.apply(this.pid, action);
  }

  sendChat(text: string) { this.pushChat(this.pid, text); }

  close() {
    for (const t of this.timers) clearTimeout(t);
    super.close();
  }
}

// ------------------------------------------------------------------ invité

export class GuestSession extends Base {
  isHost = false;
  private conn: DataConnection | null = null;
  private reqId = 0;
  private pendingReq = new Map<number, (e?: string) => void>();
  private attempts = 0;
  /** Vrai quand la salle répond mais que la liaison directe n'aboutit pas (réseau qui bloque WebRTC). */
  linkFailed = false;

  constructor(code: string, pid: string, private name: string, private color: string) {
    super(code, pid);
    this.peer = new Peer({ config: iceConfig(), debug: 0 });
    this.peer.on('open', () => this.connect());
    this.peer.on('error', (err: { type?: string }) => {
      if (this.closed) return;
      if (err.type === 'peer-unavailable') {
        this.setStatus('reconnecting', this.state ? 'L\'hôte est momentanément absent, on réessaie…' : `Salle ${code} introuvable pour l'instant, on réessaie…`);
        this.retry();
        return;
      }
      this.setStatus('reconnecting', `Réseau instable (${err.type ?? 'erreur'}), on réessaie…`);
      this.retry();
    });
    this.peer.on('disconnected', () => { if (!this.closed) setTimeout(() => this.peer && !this.peer.destroyed && this.peer.reconnect(), 1500); });
  }

  private retry() {
    if (this.closed) return;
    this.attempts++;
    setTimeout(() => this.connect(), Math.min(8000, 1000 * this.attempts));
  }

  private connect() {
    if (this.closed || !this.peer || this.peer.destroyed || this.peer.disconnected) return;
    this.conn?.close();
    const c = this.peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json' });
    this.conn = c;
    const timeout = setTimeout(() => {
      if (c.open) return;
      this.linkFailed = true;
      this.setStatus('reconnecting', savedRelay()
        ? 'La salle répond, mais la liaison n\'aboutit pas, même avec le relais. Vérifiez ses identifiants. On réessaie…'
        : 'La salle répond, mais vos deux appareils n\'arrivent pas à se relier directement. Il faut un relais (voir ci-dessous). On réessaie…');
      if (this.conn === c) this.conn = null; // évite que l'évènement « close » relance une seconde tentative
      c.close();
      this.retry();
    }, 12000);
    c.on('open', () => {
      clearTimeout(timeout);
      this.attempts = 0;
      this.linkFailed = false;
      c.send({ t: 'hello', v: PROTOCOL, pid: this.pid, name: this.name, color: this.color } satisfies ToHost);
      this.setStatus('online', 'Connecté');
    });
    c.on('data', (raw) => {
      const msg = raw as ToClient;
      if (msg.t === 'state') { this.state = msg.state; this.emit(); }
      else if (msg.t === 'result') { this.pendingReq.get(msg.id)?.(msg.error); this.pendingReq.delete(msg.id); }
      else if (msg.t === 'chat') { this.chat = [...this.chat.slice(-60), msg.msg]; this.emit(); }
      else if (msg.t === 'chat_history') { this.chat = msg.msgs; this.emit(); }
      else if (msg.t === 'fatal') { this.setStatus('error', msg.error); this.close(); }
    });
    c.on('close', () => {
      clearTimeout(timeout);
      if (this.closed || this.conn !== c) return;
      for (const r of this.pendingReq.values()) r('Connexion perdue.');
      this.pendingReq.clear();
      this.setStatus('reconnecting', 'Connexion perdue, reconnexion…');
      this.retry();
    });
  }

  send(action: Action): Promise<string | undefined> {
    if (!this.conn?.open) return Promise.resolve('Pas de connexion avec l\'hôte.');
    const id = ++this.reqId;
    return new Promise((res) => {
      this.pendingReq.set(id, res);
      this.conn!.send({ t: 'action', id, action } satisfies ToHost);
      setTimeout(() => { if (this.pendingReq.has(id)) { this.pendingReq.delete(id); res('L\'hôte ne répond pas.'); } }, 10000);
    });
  }

  sendChat(text: string) {
    if (this.conn?.open) this.conn.send({ t: 'chat', text } satisfies ToHost);
  }
}
