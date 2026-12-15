import { afterEach, describe, expect, it } from 'vitest';
import { BROKER_AUTH, BROKERS, GuestRelayLink, HostRelay, importKey, isInviteKey, keyFromCode, newInviteKey, open, seal, type Link } from '../src/net/relay';

// ------------------------------------------------------------------ broker MQTT en mémoire (faux WebSocket)

const subs = new Map<string, Set<FakeWS>>();
let down = new Set<string>();

function remaining(b: Uint8Array): [number, number] {
  let len = 0, mult = 1, i = 1;
  for (;;) { const x = b[i++]; len += (x & 0x7f) * mult; mult *= 128; if (!(x & 0x80)) return [len, i]; }
}

class FakeWS {
  readyState = 0;
  binaryType = 'arraybuffer';
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((e: { data: ArrayBuffer }) => void) | null = null;
  constructor(private url: string) {
    setTimeout(() => {
      if (down.has(url)) { this.onerror?.(); this.readyState = 3; this.onclose?.(); return; }
      this.readyState = 1; this.onopen?.();
    }, 5);
  }
  private deliver(bytes: number[] | Uint8Array) {
    const a = new Uint8Array(bytes);
    setTimeout(() => this.readyState === 1 && this.onmessage?.({ data: a.buffer }), 1);
  }
  send(p: Uint8Array) {
    const type = p[0] & 0xf0;
    const [, i] = remaining(p);
    if (type === 0x10) {
      // Octet de drapeaux après « 00 04 MQTT 04 » : un broker à identifiants refuse (code 5) sans eux.
      const flags = p[i + 7];
      this.deliver([0x20, 2, 0, BROKER_AUTH[this.url] && (flags & 0xc0) !== 0xc0 ? 5 : 0]);
    }
    else if (p[0] === 0x82) {
      const tl = (p[i + 2] << 8) | p[i + 3];
      const topic = new TextDecoder().decode(p.subarray(i + 4, i + 4 + tl));
      if (!subs.has(this.url + topic)) subs.set(this.url + topic, new Set());
      subs.get(this.url + topic)!.add(this);
      this.deliver([0x90, 3, p[i], p[i + 1], 0]);
    } else if (type === 0x30) {
      const tl = (p[i] << 8) | p[i + 1];
      const topic = new TextDecoder().decode(p.subarray(i + 2, i + 2 + tl));
      for (const s of subs.get(this.url + topic) ?? []) s.deliver(p);
    } else if (type === 0xc0) this.deliver([0xd0, 0]);
    else if (type === 0xe0) this.close();
  }
  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    for (const set of subs.values()) set.delete(this);
    this.onclose?.();
  }
}

const realWS = globalThis.WebSocket;
const open_: Array<{ close(): void }> = [];
afterEach(() => {
  for (const o of open_.splice(0)) o.close();
  globalThis.WebSocket = realWS;
  subs.clear();
  down = new Set();
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 4000) {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) throw new Error('délai dépassé'); await wait(20); }
}

// ------------------------------------------------------------------ tests

describe('relais MQTT : chiffrement', () => {
  it('chiffre, compresse et relit un gros état', async () => {
    const key = await importKey(newInviteKey());
    const obj = { t: 'state', state: { players: Array.from({ length: 200 }, (_, i) => ({ id: 'p' + i, name: 'Joueur ' + i, cash: i * 1000 })) } };
    const sealed = await seal(key, obj);
    expect(sealed[0]).toBe(1); // compressé
    expect(sealed.length).toBeLessThan(JSON.stringify(obj).length / 2);
    expect(await open(key, sealed)).toEqual(obj);
  });
  it('refuse un message chiffré avec une autre clé', async () => {
    const sealed = await seal(await importKey(newInviteKey()), { t: 'chat', text: 'secret' });
    await expect(open(await importKey(newInviteKey()), sealed)).rejects.toThrow();
  });
  it('dérive la même clé de repli à partir du code de salle', async () => {
    const sealed = await seal(await keyFromCode('abcde'), { ok: 1 });
    expect(await open(await keyFromCode('ABCDE'), sealed)).toEqual({ ok: 1 });
  });
  it('reconnaît une clé d\'invitation', () => {
    expect(isInviteKey(newInviteKey())).toBe(true);
    expect(isInviteKey('abc')).toBe(false);
    expect(isInviteKey(null)).toBe(false);
  });
});

describe('relais MQTT : hôte et invité', () => {
  async function room(code: string, guestKey: 'lien' | 'code') {
    globalThis.WebSocket = FakeWS as unknown as typeof WebSocket;
    const k = newInviteKey();
    const hostLinks: Link[] = [];
    const host = new HostRelay(code, Promise.all([importKey(k), keyFromCode(code)]), (l) => {
      hostLinks.push(l);
      l.onData = (m) => { if ((m as { t: string }).t === 'hello') l.send({ t: 'state', n: 1 }); else l.send({ echo: m }); };
    });
    open_.push(host);
    await until(() => host.up === BROKERS.length);
    const got: unknown[] = [];
    const guest = new GuestRelayLink(code, guestKey === 'lien' ? importKey(k) : keyFromCode(code), () => ({ t: 'hello', pid: 'p-x' }));
    open_.push(guest);
    guest.onData = (m) => got.push(m);
    return { host, guest, hostLinks, got };
  }

  it('relie un invité qui a le lien, dans les deux sens', async () => {
    const { guest, hostLinks, got } = await room('QWERT', 'lien');
    await until(() => guest.open);
    expect(hostLinks).toHaveLength(1);
    expect(hostLinks[0].via).toBe('relais');
    await until(() => got.length >= 1);
    expect(got[0]).toEqual({ t: 'state', n: 1 });
    guest.send({ t: 'action', id: 7 });
    await until(() => got.length >= 2);
    expect(got[1]).toEqual({ echo: { t: 'action', id: 7 } });
  });

  it('relie aussi un invité qui a seulement tapé le code', async () => {
    const { guest } = await room('ZXCVB', 'code');
    await until(() => guest.open);
  });

  it('passe au broker suivant si le premier est en panne', async () => {
    down.add(BROKERS[0]);
    const { guest, hostLinks } = await (async () => {
      globalThis.WebSocket = FakeWS as unknown as typeof WebSocket;
      const k = newInviteKey();
      const hostLinks: Link[] = [];
      const host = new HostRelay('PLMOK', Promise.all([importKey(k)]), (l) => { hostLinks.push(l); l.onData = () => l.send({ t: 'state' }); });
      open_.push(host);
      await until(() => host.up === BROKERS.length - 1);
      const guest = new GuestRelayLink('PLMOK', importKey(k), () => ({ t: 'hello' }));
      open_.push(guest);
      return { guest, hostLinks };
    })();
    await until(() => guest.open);
    expect(hostLinks).toHaveLength(1);
  });

  it('passe par le broker du port 443 quand les autres sont filtrés (Eduroam)', async () => {
    for (const b of BROKERS) if (!b.includes('shiftr')) down.add(b);
    const { guest, hostLinks } = await (async () => {
      globalThis.WebSocket = FakeWS as unknown as typeof WebSocket;
      const k = newInviteKey();
      const hostLinks: Link[] = [];
      const host = new HostRelay('EDURO', Promise.all([importKey(k)]), (l) => { hostLinks.push(l); l.onData = () => l.send({ t: 'state' }); });
      open_.push(host);
      await until(() => host.up === 1);
      const guest = new GuestRelayLink('EDURO', importKey(k), () => ({ t: 'hello' }));
      open_.push(guest);
      return { guest, hostLinks };
    })();
    await until(() => guest.open);
    expect(hostLinks).toHaveLength(1);
  });

  it('ignore un intrus qui n\'a ni le lien ni le bon code', async () => {
    const { hostLinks } = await room('AZERT', 'lien');
    const intrus = new GuestRelayLink('AZERT', keyFromCode('AUTRE'), () => ({ t: 'hello' }));
    open_.push(intrus);
    await wait(800);
    expect(intrus.open).toBe(false);
    expect(hostLinks.length).toBeLessThanOrEqual(1);
  });
});
