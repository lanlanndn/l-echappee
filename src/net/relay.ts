// Relais de secours par MQTT : quand la liaison directe WebRTC n'aboutit pas (ou que le serveur de mise en
// relation PeerJS est injoignable), hôte et invité échangent leurs messages par un broker MQTT public, en
// WebSocket sécurisé. shiftr.io passe en premier : il écoute sur le port 443, le seul (avec le 80) que
// laissent sortir les réseaux filtrés comme Eduroam ; EMQX (8084) et HiveMQ (8884) servent de secours. Les messages sont chiffrés de bout en bout (AES-GCM).
//
// Sujets : echappee-v1/<CODE>/h (vers l'hôte) et echappee-v1/<CODE>/g/<sid> (vers un invité).
// Enveloppe chiffrée : { s: sid, m?: message } ; sans « m », c'est un simple signe de vie.
// L'hôte répond { s, x: 1 } à un invité inconnu (après un rechargement) pour qu'il refasse son « hello ».

import { MqttClient } from './mqtt';

export const BROKERS = ['wss://public.cloud.shiftr.io/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
/** Identifiants publics demandés par certains brokers (ceux de shiftr.io sont documentés et ouverts à tous). */
export const BROKER_AUTH: Record<string, { user: string; pass: string }> = {
  'wss://public.cloud.shiftr.io/mqtt': { user: 'public', pass: 'public' },
};
const client = (url: string) => new MqttClient(url, 30, BROKER_AUTH[url]);
const ROOT = 'echappee-v1/';
const PING_MS = 10000;
const DEAD_MS = 32000;

/** Liaison vers l'autre bout, quel que soit le transport. */
export interface Link {
  readonly via: 'direct' | 'relais';
  readonly open: boolean;
  send(msg: unknown): void;
  close(): void;
  onData: (msg: unknown) => void;
  onClose: () => void;
}

// ------------------------------------------------------------------ chiffrement

const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export function newInviteKey(): string {
  return b64u(crypto.getRandomValues(new Uint8Array(32)));
}

export function isInviteKey(s: string | null | undefined): s is string {
  return !!s && /^[A-Za-z0-9_-]{43}$/.test(s);
}

export async function importKey(k: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', unb64u(k), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** Clé de repli pour un invité qui a tapé le code sans le lien : elle ne protège pas plus que le code lui-même. */
export async function keyFromCode(code: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code.toUpperCase()), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: new TextEncoder().encode('echappee-v1-relais'), iterations: 50000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

type Bytes = Uint8Array<ArrayBuffer>;

async function pipe(data: Bytes, stream: CompressionStream | DecompressionStream): Promise<Bytes> {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

const canZip = typeof CompressionStream !== 'undefined';

/** Format : 1 octet (1 = compressé, 0 = brut) + IV de 12 octets + texte chiffré. */
export async function seal(key: CryptoKey, obj: unknown): Promise<Uint8Array> {
  let plain: Bytes = new TextEncoder().encode(JSON.stringify(obj));
  let flag = 0;
  if (canZip && plain.length > 512) { plain = await pipe(plain, new CompressionStream('deflate-raw')); flag = 1; }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const out = new Uint8Array(13 + ct.length);
  out[0] = flag; out.set(iv, 1); out.set(ct, 13);
  return out;
}

export async function open(key: CryptoKey, data: Uint8Array): Promise<unknown> {
  if (data.length < 29) throw new Error('trop court');
  const d: Bytes = new Uint8Array(data);
  let plain: Bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.subarray(1, 13) }, key, d.subarray(13)));
  if (d[0] === 1) plain = await pipe(plain, new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(plain));
}

type Envelope = { s: string; m?: unknown; x?: 1 };

/** Envoie dans l'ordre, même si le chiffrement est asynchrone. */
function sender(key: CryptoKey, publish: (b: Uint8Array) => void) {
  let chain = Promise.resolve();
  return (env: Envelope) => { chain = chain.then(() => seal(key, env)).then(publish, () => {}); };
}

// ------------------------------------------------------------------ côté hôte

class HostRelayLink implements Link {
  readonly via = 'relais';
  open = true;
  lastIn = Date.now();
  onData: (msg: unknown) => void = () => {};
  onClose: () => void = () => {};
  constructor(readonly id: string, private out: (env: Envelope) => void, readonly sid: string, private drop: () => void) {}
  send(m: unknown) { if (this.open) this.out({ s: this.sid, m }); }
  ping() { this.out({ s: this.sid }); }
  close() {
    if (!this.open) return;
    this.open = false;
    this.drop();
    this.onClose();
  }
}

/** Écoute la salle sur tous les brokers à la fois ; chaque invité qui se présente devient une liaison. */
export class HostRelay {
  private clients: (MqttClient | null)[] = BROKERS.map(() => null);
  private links = new Map<string, HostRelayLink>();
  private timer: ReturnType<typeof setInterval>;
  private closed = false;
  /** Nombre de brokers joignables, pour l'affichage. */
  up = 0;
  onChange: () => void = () => {};

  constructor(private code: string, private keys: Promise<CryptoKey[]>, private onLink: (l: Link) => void) {
    BROKERS.forEach((_, i) => this.connect(i, 0));
    this.timer = setInterval(() => {
      for (const l of [...this.links.values()]) {
        if (Date.now() - l.lastIn > DEAD_MS) l.close(); else l.ping();
      }
    }, PING_MS);
  }

  private async connect(i: number, attempt: number) {
    if (this.closed) return;
    const c = client(BROKERS[i]);
    try { await c.connect(); } catch {
      setTimeout(() => this.connect(i, attempt + 1), Math.min(60000, 3000 * 2 ** attempt));
      return;
    }
    if (this.closed) { c.close(); return; }
    this.clients[i] = c;
    this.up++; this.onChange();
    c.onMessage = (_t, payload) => { void this.receive(i, payload); };
    c.onClose = () => {
      this.clients[i] = null;
      this.up--; this.onChange();
      for (const l of [...this.links.values()]) if (l.id.startsWith(i + '|')) l.close();
      setTimeout(() => this.connect(i, 0), 2000);
    };
    c.subscribe(ROOT + this.code + '/h');
  }

  private async receive(i: number, payload: Uint8Array) {
    let env: Envelope | null = null;
    let key: CryptoKey | null = null;
    for (const k of await this.keys) {
      try { env = (await open(k, payload)) as Envelope; key = k; break; } catch { /* autre clé */ }
    }
    if (!env || !key || typeof env.s !== 'string' || !/^[a-z0-9]{6,20}$/.test(env.s)) return;
    const id = i + '|' + env.s;
    let link = this.links.get(id);
    const isHello = (env.m as { t?: string } | undefined)?.t === 'hello';
    if (!link) {
      const c = this.clients[i];
      if (!c) return;
      const out = sender(key, (b) => this.clients[i]?.publish(ROOT + this.code + '/g/' + env!.s, b));
      if (!isHello) { out({ s: env.s, x: 1 }); return; }
      link = new HostRelayLink(id, out, env.s, () => this.links.delete(id));
      this.links.set(id, link);
      this.onLink(link);
    }
    link.lastIn = Date.now();
    if (env.m !== undefined) link.onData(env.m);
  }

  close() {
    this.closed = true;
    clearInterval(this.timer);
    for (const l of [...this.links.values()]) l.close();
    for (const c of this.clients) c?.close();
  }
}

// ------------------------------------------------------------------ côté invité

/**
 * Liaison invité → hôte par le relais. Essaie les brokers l'un après l'autre ; la liaison est « ouverte »
 * dès que l'hôte a répondu au premier « hello ». `onOpen` est alors appelé.
 */
export class GuestRelayLink implements Link {
  readonly via = 'relais';
  open = false;
  onData: (msg: unknown) => void = () => {};
  onClose: () => void = () => {};
  onOpen: () => void = () => {};
  private client: MqttClient | null = null;
  private sid = Math.random().toString(36).slice(2, 12).padEnd(8, '0');
  private out: ((env: Envelope) => void) | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private lastIn = 0;
  private dead = false;

  constructor(private code: string, private key: Promise<CryptoKey>, private hello: () => unknown) {
    void this.start();
  }

  private async start() {
    const key = await this.key;
    for (const url of BROKERS) {
      if (this.dead) return;
      const c = client(url);
      try { await c.connect(); } catch { continue; }
      if (this.dead) { c.close(); return; }
      this.client = c;
      this.out = sender(key, (b) => c.publish(ROOT + this.code + '/h', b));
      c.onMessage = (_t, payload) => { void this.receive(key, payload); };
      c.onClose = () => this.close();
      c.subscribe(ROOT + this.code + '/g/' + this.sid);
      // L'hôte peut mettre un moment à répondre : on renvoie le « hello » jusqu'à la première réponse.
      const sayHello = () => { if (!this.open) this.out?.({ s: this.sid, m: this.hello() }); };
      setTimeout(sayHello, 300);
      this.timers.push(setInterval(sayHello, 3000));
      const answered = await new Promise<boolean>((res) => {
        const t0 = Date.now();
        const iv = setInterval(() => {
          if (this.open || this.dead) { clearInterval(iv); res(this.open); }
          else if (Date.now() - t0 > 10000) { clearInterval(iv); res(false); }
        }, 100);
      });
      if (answered || this.dead) return;
      // Pas de réponse par ce broker : on passe au suivant.
      for (const t of this.timers) clearInterval(t);
      this.timers = [];
      c.onClose = () => {};
      c.close();
      this.client = null;
    }
    this.close();
  }

  private async receive(key: CryptoKey, payload: Uint8Array) {
    let env: Envelope;
    try { env = (await open(key, payload)) as Envelope; } catch { return; }
    if (env.s !== this.sid || this.dead) return;
    this.lastIn = Date.now();
    if (env.x) { this.out?.({ s: this.sid, m: this.hello() }); return; }
    if (!this.open) {
      this.open = true;
      this.timers.push(setInterval(() => {
        if (Date.now() - this.lastIn > DEAD_MS) this.close(); else this.out?.({ s: this.sid });
      }, PING_MS));
      this.onOpen();
    }
    if (env.m !== undefined) this.onData(env.m);
  }

  send(m: unknown) { if (this.open) this.out?.({ s: this.sid, m }); }

  close() {
    if (this.dead) return;
    this.dead = true;
    this.open = false;
    for (const t of this.timers) clearInterval(t);
    if (this.client) { this.client.onClose = () => {}; this.client.close(); }
    this.onClose();
  }
}
