import { describe, expect, it } from 'vitest';
import { applyAction, createGame, playerById, tickWorks, quoteSale } from '../src/engine/game';
import { propertyValue } from '../src/engine/finance';
import { worksOdds, worksQuote, WORKS } from '../src/engine/renovation';
import type { GameState, Property } from '../src/engine/types';

function setup(seed = 42): GameState {
  let s = createGame('h', seed);
  s = applyAction(s, 'h', { type: 'join', name: 'Hôte', color: '#e63946' }).state;
  s = applyAction(s, 'h', { type: 'join', name: '', color: '', bot: true }).state;
  return applyAction(s, 'h', { type: 'start' }).state;
}

const studio = (s: GameState, dpe = 'E'): Property => ({
  id: 'pr1', cardId: 's-studio-stetienne', name: 'Studio', kind: 'studio', price: 32_000, purchaseIndex: s.economy.reIndex, rent: 410, charges: 60,
  regime: 'lmnp', dpe, loanBalance: 0, loanPayment: 0, loanRate: 0.035, insured: false, vacantMonths: 0, banned: dpe === 'G', share: 1,
});

function withStudio(seed: number, dpe = 'E', cash = 50_000) {
  const s = setup(seed);
  const h = playerById(s, 'h')!;
  h.properties = [studio(s, dpe)];
  h.cash = cash;
  return s;
}

describe('travaux de rénovation', () => {
  it('donne plus de chances à B et C qu\'à A et D en partant de E', () => {
    const o = worksOdds('E');
    expect(o.map((x) => x.dpe)).toEqual(['D', 'C', 'B', 'A']);
    expect(o.reduce((a, x) => a + x.p, 0)).toBeCloseTo(1);
    const p = Object.fromEntries(o.map((x) => [x.dpe, x.p]));
    expect(p.B).toBeGreaterThan(p.A);
    expect(p.C).toBeGreaterThan(p.D);
    expect(worksOdds('B')).toEqual([{ dpe: 'A', p: 1, gain: 1 }]);
    expect(worksOdds('A')).toEqual([]);
  });

  it('chiffre un devis réaliste', () => {
    const s = setup();
    const q = worksQuote(studio(s, 'E'));
    expect(q.cost).toBe(6900); // 900 € d'audit + 20 m² × 300 €
    expect(q.months).toBe(3);
  });

  it('se paie d\'avance, vide le logement et ne se fait qu\'une fois', () => {
    const s = withStudio(1);
    const r = applyAction(s, 'h', { type: 'renovate', propertyId: 'pr1' });
    expect(r.error).toBeUndefined();
    const h = playerById(r.state, 'h')!;
    expect(h.cash).toBe(50_000 - 6900);
    expect(h.properties[0].works).toEqual({ cost: 6900, left: 3 });
    expect(h.properties[0].vacantMonths).toBe(3);
    expect(applyAction(r.state, 'h', { type: 'renovate', propertyId: 'pr1' }).error).toMatch(/déjà en cours/);
    for (let m = 0; m < 3; m++) tickWorks(r.state, h);
    expect(h.properties[0].works).toBeUndefined();
    expect(applyAction(r.state, 'h', { type: 'renovate', propertyId: 'pr1' }).error).toMatch(/qu'une fois/);
  });

  it('refuse sans la trésorerie nécessaire', () => {
    const s = withStudio(1, 'E', 3000);
    expect(applyAction(s, 'h', { type: 'renovate', propertyId: 'pr1' }).error).toMatch(/d'avance/);
  });

  it('fait monter DPE, valeur et loyer d\'autant plus que le DPE a gagné de classes', () => {
    const counts: Record<string, number> = {};
    let bankrupt = 0, overrun = 0;
    const N = 600;
    for (let seed = 1; seed <= N; seed++) {
      const s = applyAction(withStudio(seed), 'h', { type: 'renovate', propertyId: 'pr1' }).state;
      const h = playerById(s, 'h')!;
      const before = h.cash;
      for (let m = 0; m < 3; m++) tickWorks(s, h);
      const pr = h.properties[0];
      if (pr.dpe === 'E') {
        bankrupt++;
        expect(h.cash).toBe(before + 3450); // moitié du devis remboursée
        continue;
      }
      if (h.cash < before) overrun++;
      counts[pr.dpe] = (counts[pr.dpe] ?? 0) + 1;
      const gain = 'E'.charCodeAt(0) - pr.dpe.charCodeAt(0);
      expect(pr.rent).toBe(Math.round(410 * (1 + WORKS.rentPerClass * gain)));
      expect(propertyValue(pr, s.economy.reIndex)).toBeCloseTo(32_000 * (1 + WORKS.valuePerClass * gain));
      // Les travaux se déduisent de la plus-value.
      expect(quoteSale(s, pr, 1).tax).toBeLessThan(Math.max(0, propertyValue(pr, s.economy.reIndex) - 32_000 * 1.075) * 0.362 + 1);
    }
    expect(bankrupt / N).toBeGreaterThan(0.02);
    expect(bankrupt / N).toBeLessThan(0.11);
    expect(overrun / (N - bankrupt)).toBeGreaterThan(0.27);
    expect(overrun / (N - bankrupt)).toBeLessThan(0.4);
    expect(counts.B + counts.C).toBeGreaterThan(counts.A + counts.D);
  });

  it('rend louable une passoire G interdite', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = applyAction(withStudio(seed, 'G'), 'h', { type: 'renovate', propertyId: 'pr1' }).state;
      const h = playerById(s, 'h')!;
      for (let m = 0; m < 3; m++) tickWorks(s, h);
      if (h.properties[0].dpe === 'G') continue; // artisan en faillite
      expect(h.properties[0].banned).toBe(false);
      return;
    }
    throw new Error('aucun chantier abouti');
  });
});
