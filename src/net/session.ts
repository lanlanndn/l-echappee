// Réseau pair-à-pair (PeerJS / WebRTC). Le navigateur de l'hôte exécute le moteur et fait autorité ;
// les invités envoient des actions et reçoivent l'état complet (sans les pioches) à chaque changement.

import Peer, { type DataConnection } from 'peerjs';
import { GuestRelayLink, HostRelay, importKey, isInviteKey, keyFromCode, newInviteKey, type Link } from './relay';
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
  /** Invité : comment il est relié à l'hôte. Hôte : nombre d'invités passés par le relais. */
  via?: 'direct' | 'relais' | null;
  relayedGuests?: number;
  /** Hôte : clé de chiffrement du relais, à placer dans le lien d'invitation (#k=…). */
  inviteKey?: string;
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
  if (code) { store.del('echappee-host-state-' + code); store.del('echappee-host-key-' + code); }
  store.del('echappee-host-code');
}

/** Clé du relais transmise dans le fragment du lien (#k=…), qui ne part jamais vers un serveur. */
export function inviteKeyFromUrl(): string | null {
  const k = new URLSearchParams(location.hash.slice(1)).get('k');
  return isInviteKey(k) ? k : null;
}

function hostInviteKey(code: string): string {
  let k = store.get('echappee-host-key-' + code);
  if (!isInviteKey(k)) { k = newInviteKey(); store.set('echappee-host-key-' + code, k); }
  return k;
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
  code: string;
  pid: string;
  constructor(code: string, pid: string) { this.code = code; this.pid = pid; }
  abstract send(action: Action): Promise<string | undefined>;
  abstract sendChat(text: string): void;
  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  protected emit() { for (const f of this.listeners) f(); }
  protected setStatus(s: Status, text: string) { this.status = s; this.statusText = text; this.emit(); }
  close() { this.closed = true; this.peer?.destroy(); }
}

/** Une connexion PeerJS vue comme une liaison générique. */
function peerLink(c: DataConnection): Link {
  const l: Link = {
    via: 'direct',
    get open() { return c.open; },
    // Le message voyage en texte JSON : la sérialisation « binary » le découpe s'il est gros, et on garde la
    // sémantique JSON (binarypack, lui, transformerait les champs undefined en null).
    // Un invité resté sur l'ancienne version se relie en « json » : on lui envoie alors l'objet tel quel.
    send: (m) => { if (c.open) c.send(c.serialization === 'json' ? m : JSON.stringify(m)); },
    close: () => c.close(),
    onData: () => {},
    onClose: () => {},
  };
  c.on('data', (m) => {
    let msg: unknown = m;
    if (typeof m === 'string') { try { msg = JSON.parse(m); } catch { return; } }
    l.onData(msg);
  });
  c.on('close', () => l.onClose());
  // Un message refusé par PeerJS (trop gros, canal en erreur) ne doit pas figer la partie en silence :
  // on ferme la liaison, l'invité se reconnecte ou bascule sur le relais.
  c.on('error', (e) => { console.warn('Liaison directe en erreur :', e); c.close(); });
  return l;
}

// ------------------------------------------------------------------ hôte

export class HostSession extends Base {
  isHost = true;
  inviteKey: string;
  private conns = new Map<string, Link>();
  private relay: HostRelay;
  private peerOpen = false;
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
    this.inviteKey = hostInviteKey(code);
    this.persist();
    // Relais de secours : toujours à l'écoute, pour qu'un invité puisse basculer dessus à tout moment.
    this.relay = new HostRelay(code, Promise.all([importKey(this.inviteKey), keyFromCode(code)]), (l) => this.accept(l));
    this.relay.onChange = () => this.refreshStatus();
    this.open();
    this.schedule();
  }

  get relayedGuests() {
    let n = 0;
    for (const c of this.conns.values()) if (c.via === 'relais') n++;
    return n;
  }

  /** La salle est ouverte dès que le serveur PeerJS OU au moins un broker du relais répond. */
  private refreshStatus(problem = 'Connexion au serveur de mise en relation…') {
    if (this.closed) return;
    if (this.peerOpen) this.setStatus('online', 'Salle ouverte');
    else if (this.relay.up > 0) this.setStatus('online', 'Salle ouverte (par le relais uniquement)');
    else this.setStatus('reconnecting', problem);
  }

  private open() {
    this.peer = new Peer(PREFIX + this.code, { config: iceConfig(), debug: 0 });
    this.peer.on('open', () => { this.retries = 0; this.peerOpen = true; this.refreshStatus(); });
    this.peer.on('connection', (c) => this.accept(peerLink(c)));
    this.peer.on('disconnected', () => {
      if (this.closed) return;
      this.peerOpen = false;
      this.refreshStatus('Reconnexion au serveur de mise en relation…');
      setTimeout(() => this.peer && !this.peer.destroyed && this.peer.reconnect(), 1500);
    });
    this.peer.on('error', (err: { type?: string }) => {
      if (this.closed) return;
      if (err.type === 'unavailable-id' && this.retries < 12) {
        // Après un rechargement, l'ancien identifiant met quelques secondes à se libérer.
        this.retries++;
        this.peerOpen = false;
        this.refreshStatus(`Réouverture de la salle ${this.code}… (essai ${this.retries})`);
        this.peer?.destroy();
        setTimeout(() => this.open(), 2500);
        return;
      }
      if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
        this.peerOpen = false;
        this.refreshStatus('Réseau instable, nouvel essai…');
        return;
      }
      if (err.type === 'peer-unavailable') return;
      if (this.relay.up > 0) return; // le relais prend le relais
      this.setStatus('error', `Erreur réseau : ${err.type ?? 'inconnue'}`);
    });
  }

  private accept(c: Link) {
    let pid = '';
    c.onData = (raw) => {
      const msg = raw as ToHost;
      if (msg.t === 'hello') {
        if (msg.v !== PROTOCOL) { c.send({ t: 'fatal', error: 'Version du jeu différente : rechargez la page.' } satisfies ToClient); return; }
        pid = msg.pid;
        const prev = this.conns.get(pid);
        this.conns.set(pid, c);
        if (prev && prev !== c) prev.close();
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
    };
    c.onClose = () => {
      if (!pid || this.conns.get(pid) !== c) return;
      this.conns.delete(pid);
      if (this.state && playerById(this.state, seatOf(this.state, pid))) {
        const r = applyAction(this.state, this.pid, { type: 'set_connected', playerId: pid, connected: false });
        if (!r.error) this.commit(r.state);
      }
    };
  }

  private apply(actor: string, action: Action): string | undefined {
    const r = applyAction(this.state!, actor, action);
    if (r.error) return r.error;
    if (action.type === 'admin') this.waitKey = ''; // nouveau minuteur après une commande de l'hôte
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
    if (s.paused) { s.deadline = 0; this.waitKey = ''; return; }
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
    this.relay.close();
    super.close();
  }
}

// ------------------------------------------------------------------ invité

/** Délai avant d'essayer le relais si la liaison directe n'est pas établie. */
const RELAY_AFTER_MS = 6000;

export class GuestSession extends Base {
  isHost = false;
  via: 'direct' | 'relais' | null = null;
  /** Liaison active avec l'hôte (directe ou par le relais). */
  private link: Link | null = null;
  /** Tentative PeerJS en cours. */
  private conn: DataConnection | null = null;
  private relay: GuestRelayLink | null = null;
  private relayTimer: ReturnType<typeof setTimeout> | undefined;
  private key: Promise<CryptoKey>;
  private reqId = 0;
  private pendingReq = new Map<number, (e?: string) => void>();
  private attempts = 0;
  /** Vrai quand la salle répond mais que la liaison directe n'aboutit pas (réseau qui bloque WebRTC). */
  linkFailed = false;
  private name: string;
  private color: string;

  constructor(code: string, pid: string, name: string, color: string) {
    super(code, pid);
    this.name = name;
    this.color = color;
    const k = inviteKeyFromUrl();
    this.key = k ? importKey(k) : keyFromCode(code);
    // ?forcer-relais : passe directement par le relais (tests, ou réseau où WebRTC ne marche jamais).
    if (new URLSearchParams(location.search).has('forcer-relais')) { this.startRelay(); return; }
    this.peer = new Peer({ config: iceConfig(), debug: 0 });
    this.peer.on('open', () => this.connect());
    this.peer.on('error', (err: { type?: string }) => {
      if (this.closed) return;
      if (err.type === 'peer-unavailable') {
        this.note(this.state ? 'L\'hôte est momentanément absent, on réessaie…' : `Salle ${code} introuvable pour l'instant, on réessaie…`);
      } else this.note(`Réseau instable (${err.type ?? 'erreur'}), on réessaie…`);
      this.startRelay();
      this.retry();
    });
    this.peer.on('disconnected', () => { if (!this.closed) setTimeout(() => this.peer && !this.peer.destroyed && this.peer.reconnect(), 1500); });
    this.armRelay(RELAY_AFTER_MS);
  }

  private get linked() { return !!this.link?.open; }

  /** Message d'attente, sans écraser l'état « connecté » si le relais tient la liaison. */
  private note(text: string) { if (!this.linked) this.setStatus('reconnecting', text); }

  private hello(): ToHost { return { t: 'hello', v: PROTOCOL, pid: this.pid, name: this.name, color: this.color }; }

  private retry() {
    if (this.closed) return;
    this.attempts++;
    setTimeout(() => this.connect(), Math.min(8000, 1000 * this.attempts));
  }

  private armRelay(ms: number) {
    clearTimeout(this.relayTimer);
    this.relayTimer = setTimeout(() => this.startRelay(), ms);
  }

  private startRelay() {
    if (this.closed || this.linked || this.relay) return;
    const r = new GuestRelayLink(this.code, this.key, () => this.hello());
    this.relay = r;
    r.onOpen = () => { if (this.linked) { this.relay = null; r.close(); } else this.adopt(r); };
    r.onData = (m) => { if (this.link === r) this.handle(m as ToClient); };
    r.onClose = () => {
      if (this.relay === r) this.relay = null;
      if (this.closed) return;
      if (this.link === r) this.lost();
      else if (!this.linked) this.armRelay(5000);
    };
  }

  private adopt(l: Link) {
    const before = this.link;
    this.link = l;
    this.via = l.via;
    this.attempts = 0;
    this.linkFailed = false;
    clearTimeout(this.relayTimer);
    if (l.via === 'direct' && this.relay) { const r = this.relay; this.relay = null; r.close(); }
    if (before && before !== l) before.close();
    this.setStatus('online', l.via === 'direct' ? 'Connecté (liaison directe)' : 'Connecté par le relais');
  }

  private lost() {
    this.link = null;
    if (this.closed) return;
    this.via = null;
    for (const r of this.pendingReq.values()) r('Connexion perdue.');
    this.pendingReq.clear();
    this.setStatus('reconnecting', 'Connexion perdue, reconnexion…');
    this.retry();
    this.armRelay(3000);
  }

  private connect() {
    if (this.closed || !this.peer || this.peer.destroyed || this.peer.disconnected) return;
    if (this.linked) return; // déjà relié (par le relais) : inutile d'insister
    this.conn?.close();
    // Sérialisation « binary » : PeerJS découpe lui-même les gros messages. En « json », il refuse sans bruit
    // tout message de 16 300 octets ou plus, or l'état de la partie dépasse ce seuil dès le mois 7 environ.
    const c = this.peer.connect(PREFIX + this.code, { reliable: true, serialization: 'binary' });
    this.conn = c;
    const l = peerLink(c);
    const timeout = setTimeout(() => {
      if (c.open) return;
      if (this.conn === c) this.conn = null; // évite que l'évènement « close » relance une seconde tentative
      c.close();
      if (this.linked) return;
      this.linkFailed = true;
      this.note(savedRelay()
        ? 'La salle répond, mais la liaison n\'aboutit pas, même avec le relais TURN. Essai par le relais de secours…'
        : 'Vos deux appareils n\'arrivent pas à se relier directement. Essai par le relais de secours…');
      this.startRelay();
      this.retry();
    }, 12000);
    c.on('open', () => {
      clearTimeout(timeout);
      this.adopt(l);
      l.send(this.hello());
    });
    l.onData = (m) => { if (this.link === l) this.handle(m as ToClient); };
    l.onClose = () => {
      clearTimeout(timeout);
      if (this.conn === c) this.conn = null;
      if (this.closed) return;
      if (this.link === l) this.lost();
    };
  }

  private handle(msg: ToClient) {
    if (msg.t === 'state') { this.state = msg.state; this.emit(); }
    else if (msg.t === 'result') { this.pendingReq.get(msg.id)?.(msg.error); this.pendingReq.delete(msg.id); }
    else if (msg.t === 'chat') { this.chat = [...this.chat.slice(-60), msg.msg]; this.emit(); }
    else if (msg.t === 'chat_history') { this.chat = msg.msgs; this.emit(); }
    else if (msg.t === 'fatal') { this.setStatus('error', msg.error); this.close(); }
  }

  send(action: Action): Promise<string | undefined> {
    const l = this.link;
    if (!l?.open) return Promise.resolve('Pas de connexion avec l\'hôte.');
    const id = ++this.reqId;
    return new Promise((res) => {
      this.pendingReq.set(id, res);
      l.send({ t: 'action', id, action } satisfies ToHost);
      setTimeout(() => { if (this.pendingReq.has(id)) { this.pendingReq.delete(id); res('L\'hôte ne répond pas.'); } }, 10000);
    });
  }

  sendChat(text: string) {
    this.link?.send({ t: 'chat', text } satisfies ToHost);
  }

  close() {
    clearTimeout(this.relayTimer);
    const r = this.relay;
    this.relay = null;
    super.close();
    r?.close();
    this.link?.close();
  }
}
