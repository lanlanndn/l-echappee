import { describe, expect, it } from 'vitest';
import { applyAction, createGame, currentPlayer, waitingFor, autoPlay, playerById, quoteProperty } from '../src/engine/game';
import { computeSheet, incomeTaxAnnual, payment, isFree } from '../src/engine/finance';
import { dealById } from '../src/engine/data/cards';
import type { GameState } from '../src/engine/types';

function setup(n = 2, seed = 42): GameState {
  let s = createGame('h', seed);
  s = applyAction(s, 'h', { type: 'join', name: 'Hôte', color: '#e63946' }).state;
  for (let i = 1; i < n; i++) s = applyAction(s, 'h', { type: 'join', name: '', color: '', bot: true }).state;
  const r = applyAction(s, 'h', { type: 'start' });
  expect(r.error).toBeUndefined();
  return r.state;
}

describe('finance', () => {
  it('calcule une mensualité de crédit', () => {
    expect(Math.round(payment(100000, 0.035, 240))).toBe(580);
  });
  it('applique le barème et le quotient familial', () => {
    expect(incomeTaxAnnual(10000, 0)).toBe(0);
    const single = incomeTaxAnnual(40000, 0);
    const family = incomeTaxAnnual(40000, 2);
    expect(single).toBeGreaterThan(family);
    expect(Math.round(single)).toBe(Math.round((29300 - 11500) * 0.11 + (40000 - 29300) * 0.3));
  });
});

describe('partie', () => {
  it('démarre avec des métiers et une fiche cohérente', () => {
    const s = setup(3);
    expect(s.phase).toBe('playing');
    for (const p of s.players) {
      const sh = computeSheet(p, s);
      expect(p.professionId).not.toBe('');
      expect(sh.totalExpenses).toBeGreaterThan(0);
      expect(sh.passive).toBe(0);
      expect(isFree(sh)).toBe(false);
    }
    expect(waitingFor(s)).toEqual([s.order[0]]);
  });

  it('refuse une action hors tour', () => {
    const s = setup(2);
    const other = s.order[1];
    const r = applyAction(s, other, { type: 'roll' });
    expect(r.error).toBeTruthy();
    expect(r.state).toBe(s);
  });

  it('le banquier refuse au-delà de 35 % d\'endettement', () => {
    const s = setup(2);
    const p = currentPlayer(s);
    p.cash = 1_000_000;
    p.salary = 1500;
    const q = quoteProperty(s, p, dealById('b-immeuble-havre'), 'min');
    expect(q.allowed).toBe(false);
    expect(q.reason).toMatch(/endettement/);
    const cash = quoteProperty(s, p, dealById('b-immeuble-havre'), 'comptant');
    expect(cash.allowed).toBe(true);
  });

  it('achète un bien et met à jour le revenu passif', () => {
    let s = setup(2);
    const pid = s.order[0];
    const p = playerById(s, pid)!;
    p.cash = 100000;
    s.pending = { kind: 'deal', cardId: 's-studio-stetienne', size: 'small', buyer: pid };
    const r = applyAction(s, pid, { type: 'buy', apport: 'comptant' });
    expect(r.error).toBeUndefined();
    s = r.state;
    const sh = computeSheet(playerById(s, pid)!, s);
    expect(sh.passive).toBe(350);
    expect(playerById(s, pid)!.cash).toBe(100000 - 32000 - 2400);
  });
});

describe('simulation', () => {
  it('des parties entre robots se terminent toujours', () => {
    const results: { months: number; reason: string; large: number }[] = [];
    for (let seed = 1; seed <= 300; seed++) {
      let s = setup(2 + (seed % 3), seed * 7919);
      s.settings.maxMonths = 40;
      let guard = 0;
      while (s.phase === 'playing' && guard++ < 20000) {
        const w = waitingFor(s);
        for (const pid of w) autoPlay(s, pid, true);
      }
      expect(s.phase).toBe('ended');
      results.push({ months: s.month, reason: s.winReason, large: s.players.filter((p) => p.ring === 'large').length });
    }
    const escaped = results.filter((r) => r.large > 0).length;
    const byDream = results.filter((r) => r.reason.includes('projet de vie')).length;
    const byIncome = results.filter((r) => r.reason.includes('augmenté sa rente')).length;
    console.log(`Parties : ${results.length}, avec au moins une sortie du Manège : ${escaped}, victoires projet : ${byDream}, victoires rente : ${byIncome}, durée moyenne : ${(results.reduce((a, r) => a + r.months, 0) / results.length).toFixed(1)} mois`);
  }, 120000);
});
