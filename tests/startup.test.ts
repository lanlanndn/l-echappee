import { describe, expect, it } from 'vitest';
import { applyAction, createGame, playerById, growStartups, startupQuote } from '../src/engine/game';
import type { GameState } from '../src/engine/types';

function setup(seed = 7, withStartup = true): GameState {
  let s = createGame('h', seed);
  s = applyAction(s, 'h', { type: 'join', name: 'Hôte', color: '#e63946' }).state;
  s = applyAction(s, 'h', { type: 'join', name: '', color: '', bot: true }).state;
  s = applyAction(s, 'h', { type: 'start' }).state;
  s.current = s.order.indexOf('h');
  s.pending = { kind: 'choose_deal' };
  s.decks.small = ['s-blog', 's-pizza', 's-startup-sale']; // pioche par la fin
  const h = playerById(s, 'h')!;
  if (withStartup) h.businesses.push({ id: 'biz1', name: 'Start-up de votre ami', invested: 5000, cashflow: 450, ring: 'manege', startup: { value: 8000, years: 2 } });
  return s;
}

describe('start-up d\'un ami', () => {
  it('la carte de vente n\'est pas proposée sans start-up', () => {
    const r = applyAction(setup(7, false), 'h', { type: 'pick_deal', size: 'small' });
    expect(r.error).toBeUndefined();
    expect(r.state.pending).toMatchObject({ kind: 'deal' });
    expect((r.state.pending as { cardId: string }).cardId).not.toBe('s-startup-sale');
  });

  it('se revend 5 fois sa valeur, flat tax sur la plus-value', () => {
    let s = applyAction(setup(), 'h', { type: 'pick_deal', size: 'small' }).state;
    expect((s.pending as { cardId: string }).cardId).toBe('s-startup-sale');
    const cash = playerById(s, 'h')!.cash;
    const q = startupQuote(playerById(s, 'h')!)!;
    expect(q.offer).toBe(40_000);
    expect(q.net).toBe(40_000 - Math.round(35_000 * 0.3));
    s = applyAction(s, 'h', { type: 'buy' }).state;
    const h = playerById(s, 'h')!;
    expect(h.cash).toBe(cash + q.net);
    expect(h.businesses.some((b) => b.name === 'Start-up de votre ami')).toBe(false);
    expect(s.pending.kind).toBe('end');
  });

  it('passer la carte ne la met pas aux enchères', () => {
    let s = applyAction(setup(), 'h', { type: 'pick_deal', size: 'small' }).state;
    s = applyAction(s, 'h', { type: 'pass' }).state;
    expect(s.pending.kind).toBe('end');
    expect(playerById(s, 'h')!.businesses).toHaveLength(1);
  });

  it('grandit avec le temps', () => {
    let up = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = setup(seed);
      growStartups(s);
      const b = playerById(s, 'h')!.businesses[0];
      expect(b.startup!.years).toBe(3);
      if (b.startup!.value > 8000) { up++; expect(b.cashflow).toBeGreaterThan(450); }
    }
    expect(up).toBeGreaterThan(40);
  });

  it('une ancienne start-up sans valorisation part de sa mise', () => {
    const s = setup(7, false);
    const h = playerById(s, 'h')!;
    h.businesses.push({ id: 'biz9', name: 'Start-up de votre ami', invested: 5000, cashflow: 450, ring: 'manege' });
    expect(startupQuote(h)!.offer).toBe(25_000);
  });
});
