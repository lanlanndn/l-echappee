import { describe, expect, it } from 'vitest';
import { parseRelay } from '../src/ui/Relay';
import { relayToParam } from '../src/net/session';

describe('relais TURN', () => {
  it('lit l\'extrait JavaScript de Metered', () => {
    const snippet = `iceServers: [
      { urls: "stun:stun.relay.metered.ca:80" },
      { urls: "turn:global.relay.metered.ca:80", username: "abc123", credential: "s3cr/t+" },
      { urls: "turn:global.relay.metered.ca:443?transport=tcp", username: "abc123", credential: "s3cr/t+" },
      { urls: "turns:global.relay.metered.ca:443?transport=tcp", username: "abc123", credential: "s3cr/t+" },
    ]`;
    const r = parseRelay(snippet)!;
    expect(r.urls).toEqual(['turn:global.relay.metered.ca:80', 'turn:global.relay.metered.ca:443?transport=tcp', 'turns:global.relay.metered.ca:443?transport=tcp']);
    expect(r).toMatchObject({ username: 'abc123', credential: 's3cr/t+' });
  });
  it('lit le format JSON', () => {
    const r = parseRelay('[{"urls":["turn:x.example:3478"],"username":"u","credential":"p"}]');
    expect(r).toEqual({ urls: ['turn:x.example:3478'], username: 'u', credential: 'p' });
  });
  it('refuse un texte sans relais', () => {
    expect(parseRelay('stun:stun.l.google.com:19302')).toBeNull();
  });
  it('encode le relais pour une adresse sans caractère spécial', () => {
    const p = relayToParam({ urls: ['turn:x.example:443?transport=tcp'], username: 'é', credential: 'a/b+c' });
    expect(p).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = JSON.parse(decodeURIComponent(escape(atob(p.replace(/-/g, '+').replace(/_/g, '/')))));
    expect(back.username).toBe('é');
  });
});
