// Client MQTT 3.1.1 minimal sur WebSocket (QoS 0 uniquement), sans dépendance.
// Il suffit au relais de secours : se connecter, s'abonner à un sujet, publier des octets.

const enc = new TextEncoder();
const dec = new TextDecoder();

function str(s: string): Uint8Array {
  const b = enc.encode(s);
  const out = new Uint8Array(2 + b.length);
  out[0] = b.length >> 8; out[1] = b.length & 0xff; out.set(b, 2);
  return out;
}

function packet(type: number, ...parts: Uint8Array[]): Uint8Array {
  let len = parts.reduce((n, p) => n + p.length, 0);
  const head = [type];
  do { let byte = len % 128; len = Math.floor(len / 128); if (len > 0) byte |= 0x80; head.push(byte); } while (len > 0);
  const out = new Uint8Array(head.length + parts.reduce((n, p) => n + p.length, 0));
  out.set(head, 0);
  let o = head.length;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export class MqttClient {
  private ws: WebSocket | null = null;
  private buf = new Uint8Array(0);
  private ping: ReturnType<typeof setInterval> | undefined;
  private packetId = 0;
  private lastIn = 0;
  onMessage: (topic: string, payload: Uint8Array) => void = () => {};
  onClose: () => void = () => {};
  connected = false;

  readonly url: string;
  private keepalive: number;
  private auth?: { user: string; pass: string };
  constructor(url: string, keepalive = 30, auth?: { user: string; pass: string }) { this.url = url; this.keepalive = keepalive; this.auth = auth; }

  /** Résout quand le broker a accepté la connexion ; rejette après `timeoutMs`. */
  connect(timeoutMs = 8000): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (why: string) => { if (settled) return; settled = true; clearTimeout(timer); this.close(); reject(new Error(why)); };
      const timer = setTimeout(() => fail('délai dépassé'), timeoutMs);
      let ws: WebSocket;
      try { ws = new WebSocket(this.url, ['mqtt']); } catch (e) { fail(String(e)); return; }
      this.ws = ws;
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        const clientId = 'ech-' + Math.random().toString(36).slice(2, 12);
        // Drapeaux : session propre (0x02), plus nom d'utilisateur (0x80) et mot de passe (0x40) si le broker en demande.
        const a = this.auth;
        const flags = 0x02 | (a ? 0xc0 : 0);
        const head = new Uint8Array([4, flags, this.keepalive >> 8, this.keepalive & 0xff]);
        ws.send(a ? packet(0x10, str('MQTT'), head, str(clientId), str(a.user), str(a.pass)) : packet(0x10, str('MQTT'), head, str(clientId)));
      };
      ws.onerror = () => fail('erreur WebSocket');
      ws.onclose = () => {
        if (!settled) { fail('fermé'); return; }
        this.teardown();
      };
      ws.onmessage = (ev) => {
        this.lastIn = Date.now();
        const chunk = new Uint8Array(ev.data as ArrayBuffer);
        const merged = new Uint8Array(this.buf.length + chunk.length);
        merged.set(this.buf); merged.set(chunk, this.buf.length);
        this.buf = merged;
        this.drain((type, body) => {
          if (type === 0x20) {
            if (body[1] !== 0) { fail('refusé par le broker (' + body[1] + ')'); return; }
            settled = true;
            clearTimeout(timer);
            this.connected = true;
            this.ping = setInterval(() => {
              if (Date.now() - this.lastIn > this.keepalive * 2000) { this.close(); return; }
              this.raw(new Uint8Array([0xc0, 0]));
            }, (this.keepalive * 1000) / 2);
            resolve();
          }
        });
      };
    });
  }

  private drain(onPacket: (type: number, body: Uint8Array) => void) {
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      let len = 0, mult = 1, i = 1;
      for (;;) {
        if (i >= b.length) return;
        const byte = b[i++];
        len += (byte & 0x7f) * mult;
        mult *= 128;
        if (!(byte & 0x80)) break;
        if (i > 4) { this.close(); return; }
      }
      if (b.length < i + len) return;
      const type = b[0] & 0xf0;
      const body = b.slice(i, i + len);
      this.buf = b.slice(i + len);
      if (type === 0x30) {
        const tl = (body[0] << 8) | body[1];
        const topic = dec.decode(body.subarray(2, 2 + tl));
        const qos = (b[0] >> 1) & 3;
        const start = 2 + tl + (qos > 0 ? 2 : 0);
        try { this.onMessage(topic, body.slice(start)); } catch { /* message illisible ignoré */ }
      } else onPacket(type, body);
    }
  }

  private raw(p: Uint8Array) {
    if (this.ws?.readyState === 1) this.ws.send(p);
  }

  subscribe(topic: string) {
    this.packetId = (this.packetId % 65535) + 1;
    this.raw(packet(0x82, new Uint8Array([this.packetId >> 8, this.packetId & 0xff]), str(topic), new Uint8Array([0])));
  }

  publish(topic: string, payload: Uint8Array) {
    this.raw(packet(0x30, str(topic), payload));
  }

  private teardown() {
    clearInterval(this.ping);
    const was = this.connected;
    this.connected = false;
    this.ws = null;
    if (was) this.onClose();
  }

  close() {
    const ws = this.ws;
    if (ws && ws.readyState <= 1) {
      if (ws.readyState === 1) { try { ws.send(new Uint8Array([0xe0, 0])); } catch { /* déjà fermé */ } }
      ws.onclose = null;
      ws.close();
    }
    this.teardown();
  }
}
