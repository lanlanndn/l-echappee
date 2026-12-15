import { describe, expect, it } from 'vitest';
import { applyAction, seatOf, createGame, currentPlayer, waitingFor, autoPlay, playerById, quoteProperty, publicView, takeLiquid, liquidWealth, opaPrice, enterLarge, resolveLarge, lifestyleOf, dreamReady, LARGE_HITS, RELAUNCH_CAPITAL } from '../src/engine/game';
import { computeSheet, incomeTaxAnnual, payment, isFree } from '../src/engine/finance';
import { dealById } from '../src/engine/data/cards';
import { LARGE } from '../src/engine/data/board';
import type { LargeBusiness } from '../src/engine/data/board';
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

describe('fin de partie par l\'hôte', () => {
  it('seul l\'hôte peut terminer, et la partie se classe', () => {
    let s = setup(3);
    s = applyAction(s, 'h', { type: 'join', name: '', color: '' }).state;
    expect(applyAction(s, 'bot-1', { type: 'end_game' }).error).toBeDefined();
    const r = applyAction(s, 'h', { type: 'end_game' });
    expect(r.error).toBeUndefined();
    expect(r.state.phase).toBe('ended');
    expect(r.state.winner).not.toBeNull();
    expect(r.state.winReason).toContain('arrêtée par l\'hôte');
    expect(waitingFor(r.state)).toEqual([]);
    expect(applyAction(r.state, 'h', { type: 'roll' }).error).toBeDefined();
  });
  it('un joueur en retard reprend la place d\'un robot', () => {
    const s = setup(3);
    const bot = s.players.find((p) => p.isBot)!;
    const cash = bot.cash;
    const r = applyAction(s, 'tel', { type: 'join', name: 'Tel', color: '' });
    expect(r.error).toBeUndefined();
    const seat = playerById(r.state, bot.id)!;
    expect(seat.isBot).toBe(false);
    expect(seat.name).toBe('Tel');
    expect(seat.cash).toBe(cash);
    expect(seatOf(r.state, 'tel')).toBe(bot.id);
    expect(r.state.players.length).toBe(3);
    // il joue avec cette place, et se reconnecte sur la même
    const again = applyAction(r.state, 'tel', { type: 'join', name: 'Tel', color: '' });
    expect(again.error).toBeUndefined();
    expect(again.state.players.filter((p) => !p.isBot).length).toBe(2);
    const off = applyAction(again.state, 'h', { type: 'set_connected', playerId: 'tel', connected: false });
    expect(playerById(off.state, bot.id)!.connected).toBe(false);
  });
  it('agit au nom de la place reprise', () => {
    let s = setup(2);
    s = applyAction(s, 'tel', { type: 'join', name: 'Tel', color: '' }).state;
    const seat = seatOf(s, 'tel');
    // faire tourner jusqu'au tour de la place reprise
    for (let i = 0; i < 50 && waitingFor(s)[0] !== seat; i++) autoPlay(s, waitingFor(s)[0], true);
    expect(waitingFor(s)).toEqual([seat]);
    expect(applyAction(s, 'h', { type: 'roll' }).error).toBeDefined();
    const r = applyAction(s, 'tel', { type: 'roll' });
    expect(r.error).toBeUndefined();
  });
  it('refuse le retardataire quand aucun robot n\'est libre', () => {
    let s = createGame('h', 1);
    s = applyAction(s, 'h', { type: 'join', name: 'Hôte', color: '' }).state;
    s = applyAction(s, 'b', { type: 'join', name: 'Bob', color: '' }).state;
    s = applyAction(s, 'h', { type: 'start' }).state;
    const r = applyAction(s, 'tel', { type: 'join', name: 'Tel', color: '' });
    expect(r.error).toContain('aucun robot');
  });
});

describe('audit des règles (12/2026)', () => {
  it('un prêt entre joueurs ne rapporte en revenu passif que ses intérêts', () => {
    const s = setup(3);
    const borrower = playerById(s, 'bot-1')!;
    borrower.debts.push({ id: 'pj', label: 'Prêt', kind: 'joueur', balance: 20000, payment: 10000, annualRate: 0, creditorId: 'h' });
    expect(computeSheet(playerById(s, 'h')!, s).loanIncome).toBe(0);
    borrower.debts[borrower.debts.length - 1].annualRate = 0.12;
    expect(Math.round(computeSheet(playerById(s, 'h')!, s).loanIncome)).toBe(200);
  });

  it('seul le joueur qui a pioché une carte bourse peut acheter le titre, les autres peuvent vendre', () => {
    const s = setup(3);
    const h = playerById(s, 'h')!;
    h.cash = 10000;
    h.holdings.push({ symbol: 'BIOV', qty: 5, avgPrice: 10 });
    s.stockLocks = { BIOV: 'bot-1' };
    expect(applyAction(s, 'h', { type: 'trade', symbol: 'BIOV', qty: 1 }).error).toContain('Seul');
    expect(applyAction(s, 'h', { type: 'trade', symbol: 'BIOV', qty: -1 }).error).toBeUndefined();
    expect(applyAction(s, 'bot-1', { type: 'trade', symbol: 'BIOV', qty: 1 }).error).toBeUndefined();
  });

  it('les offres d\'enchères ne sont pas envoyées aux invités', () => {
    const s = setup(3);
    s.pending = { kind: 'auction', cardId: 'b-t2-angers', seller: 'bot-1', bidders: ['h', 'bot-2'], bids: { h: 5000 } };
    const v = publicView(s);
    expect(v.pending.kind === 'auction' && v.pending.bids).toEqual({ h: null });
    expect(s.pending.kind === 'auction' && s.pending.bids.h).toBe(5000);
  });

  it('takeLiquid prélève sur tout le patrimoine liquide', () => {
    const s = setup(2);
    const h = playerById(s, 'h')!;
    h.ring = 'large';
    h.cash = 1000; h.livretA = 9000;
    h.holdings = [{ symbol: 'MONDE', qty: 100, avgPrice: s.economy.prices.MONDE }];
    const before = liquidWealth(s, h);
    const lost = takeLiquid(s, h, 0.7);
    expect(lost).toBe(Math.round(before * 0.7));
    expect(h.cash).toBeGreaterThanOrEqual(0);
    expect(h.livretA).toBe(0);
    expect(h.holdings[0].qty).toBeLessThan(100);
  });

  it('une OPA fait changer une entreprise du Grand Large de mains', () => {
    const s = setup(2);
    const h = playerById(s, 'h')!;
    const o = playerById(s, 'bot-1')!;
    const cell = LARGE[0] as LargeBusiness;
    h.ring = 'large'; o.ring = 'large';
    h.cash = 1_000_000; o.largeIncome = cell.cashflow + 3000; h.largeIncome = 3000;
    s.largeOwners[0] = o.id;
    s.current = s.order.indexOf('h');
    s.pending = { kind: 'large_business', cell: 0, owner: o.id, price: opaPrice(cell) };
    const cashO = o.cash;
    const r = applyAction(s, 'h', { type: 'buy' });
    expect(r.error).toBeUndefined();
    const h2 = playerById(r.state, 'h')!, o2 = playerById(r.state, 'bot-1')!;
    expect(r.state.largeOwners[0]).toBe('h');
    expect(o2.largeIncome).toBe(3000);
    expect(h2.largeIncome).toBe(3000 + cell.cashflow);
    expect(o2.cash).toBe(cashO + opaPrice(cell));
  });

  it('le dernier tour est annoncé et la partie s\'arrête au tour prévu', () => {
    let s = setup(2);
    s.endMonth = s.month + 1;
    const end = s.endMonth;
    let guard = 0;
    while (s.phase === 'playing' && guard++ < 500) s = applyAction(s, 'h', { type: 'timeout' }).state;
    expect(s.phase).toBe('ended');
    expect(s.month).toBe(end + 1);
    expect(s.log.some((l) => l.t.includes('Dernier tour'))).toBe(true);
  });
});

describe('gestion par l\'hôte', () => {
  it('met en pause et bloque les actions des joueurs', () => {
    let s = setup(2);
    expect(applyAction(s, 'bot-1', { type: 'admin', op: 'pause' }).error).toBeTruthy();
    s = applyAction(s, 'h', { type: 'admin', op: 'pause' }).state;
    expect(s.paused).toBe(true);
    const who = waitingFor(s)[0];
    expect(applyAction(s, who, { type: 'roll', dice: 2 }).error).toMatch(/pause/);
    expect(applyAction(s, 'h', { type: 'timeout' }).error).toMatch(/pause/);
    s = applyAction(s, 'h', { type: 'admin', op: 'resume' }).state;
    expect(s.paused).toBe(false);
    expect(applyAction(s, who, { type: 'roll', dice: 2 }).error).toBeUndefined();
  });

  it('ajoute et retire des tours, sans finir avant le tour en cours', () => {
    let s = setup(2);
    const end = s.settings.maxMonths;
    s = applyAction(s, 'h', { type: 'admin', op: 'turns', n: 4 }).state;
    expect(s.settings.maxMonths).toBe(end + 4);
    expect(applyAction(s, 'h', { type: 'admin', op: 'turns', n: -(end + 4) }).error).toBeTruthy();
    s.endMonth = 10; // sprint final en cours
    s = applyAction(s, 'h', { type: 'admin', op: 'turns', n: -2 }).state;
    expect(s.endMonth).toBe(8);
  });

  it('confie un joueur à un robot, qui rend la main au retour', () => {
    let s = setup(2);
    s = applyAction(s, 'h', { type: 'admin', op: 'bot', playerId: 'h' }).state;
    expect(playerById(s, 'h')!.isBot).toBe(true);
    s = applyAction(s, 'invité', { type: 'join', name: 'Intrus', color: '' }).state;
    expect(s.seats?.['invité']).not.toBe('h'); // la place confiée à un robot n'est pas libre
    s = applyAction(s, 'h', { type: 'join', name: 'Hôte', color: '' }).state;
    expect(playerById(s, 'h')!.isBot).toBe(false);
  });

  it('garde les cours à chaque tour', () => {
    const s = setup(2);
    expect(s.history[0].prices?.MONDE).toBe(100);
  });
});

describe('Grand Large : de l\'enjeu (12/2026)', () => {
  const idx = (pred: (c: (typeof LARGE)[number]) => boolean) => LARGE.findIndex(pred);
  function onLarge(s: GameState, rente = 2000) {
    const h = playerById(s, 'h')!;
    s.current = s.order.indexOf('h');
    enterLarge(s, h, rente);
    return h;
  }

  it('lève 50 mois de rente à la première sortie, 12 à la suivante, et fixe le train de vie', () => {
    const s = setup(2);
    const h = playerById(s, 'h')!;
    const cash = h.cash;
    onLarge(s, 2000);
    expect(h.cash).toBe(cash + 2000 * 50);
    expect(h.largeLifestyle).toBe(lifestyleOf(h));
    expect(h.largeLifestyle).toBeGreaterThan(0);
    h.ring = 'manege';
    const cash2 = h.cash;
    enterLarge(s, h, 2000);
    expect(h.cash).toBe(cash2 + 2000 * RELAUNCH_CAPITAL);
  });

  it('le sprint garanti prolonge la partie au-delà de la durée prévue', () => {
    const s = setup(2);
    s.month = s.settings.maxMonths - 2;
    onLarge(s);
    expect(s.endMonth).toBe(s.settings.maxMonths - 2 + 12);
  });

  it('le projet de vie attend un premier tour complet du Grand Large', () => {
    const s = setup(2);
    const h = onLarge(s);
    h.cash = 10_000_000;
    h.pos = idx((c) => c.kind === 'dream' && c.dreamId === h.dreamId);
    expect(dreamReady(h)).toBe(false);
    resolveLarge(s, h);
    expect(s.pending.kind).toBe('end');
    h.largeLaps = 1;
    resolveLarge(s, h);
    expect(s.pending.kind).toBe('large_dream');
  });

  it('un contrôle fiscal coûte 12 mois de rente', () => {
    const s = setup(2);
    const h = onLarge(s, 2000);
    h.cash = 100_000; h.livretA = 0; h.holdings = [];
    h.pos = idx((c) => c.kind === 'controle');
    resolveLarge(s, h);
    expect(h.cash).toBe(100_000 - 2000 * LARGE_HITS.controle);
    expect(h.ring).toBe('large');
  });

  it('faute de liquidités, vente des entreprises à moitié prix, puis retour au Manège', () => {
    const s = setup(2);
    const h = onLarge(s, 2000);
    const biz = idx((c) => c.kind === 'business' && c.cost === 100000);
    const cell = LARGE[biz] as LargeBusiness;
    s.largeOwners[biz] = 'h';
    h.largeIncome = 2000 + cell.cashflow;
    // Procès : 18 mois de rente (7 000 €) = 126 000 €. 20 000 € de trésorerie + 50 000 € de vente forcée ne suffisent pas.
    h.cash = 20_000; h.livretA = 0; h.holdings = [];
    h.pos = idx((c) => c.kind === 'proces');
    resolveLarge(s, h);
    expect(s.largeOwners[biz]).toBeUndefined();
    expect(h.ring).toBe('manege');
    expect(h.cash).toBe(0);
  });

  it('la vente forcée suffit parfois : on reste sur le Grand Large, avec moins de rente', () => {
    const s = setup(2);
    const h = onLarge(s, 2000);
    const biz = idx((c) => c.kind === 'business' && c.cost === 100000);
    const cell = LARGE[biz] as LargeBusiness;
    s.largeOwners[biz] = 'h';
    h.largeIncome = 2000 + cell.cashflow;
    h.cash = 40_000; h.livretA = 0; h.holdings = [];
    h.pos = idx((c) => c.kind === 'controle'); // 12 × 7 000 = 84 000 €
    resolveLarge(s, h);
    expect(h.ring).toBe('large');
    expect(h.largeIncome).toBe(2000);
    expect(h.cash).toBe(40_000 + 50_000 - 84_000);
  });

  it('on ne divorce qu\'une fois', () => {
    const s = setup(2);
    const h = onLarge(s, 1000);
    h.cash = 1_000_000; h.livretA = 0; h.holdings = [];
    h.pos = idx((c) => c.kind === 'divorce');
    resolveLarge(s, h);
    expect(h.cash).toBe(1_000_000 - 30_000);
    resolveLarge(s, h);
    expect(h.cash).toBe(1_000_000 - 30_000);
  });
});
