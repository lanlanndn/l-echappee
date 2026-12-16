import { describe, expect, it } from 'vitest';
import { applyAction, seatOf, createGame, currentPlayer, waitingFor, autoPlay, playerById, quoteProperty, publicView, takeLiquid, liquidWealth, opaPrice, enterLarge, resolveLarge, lifestyleOf, dreamReady, LARGE_HITS, RELAUNCH_CAPITAL, settleLarge, shareOf, proCapacity, largeProgress, marketLedger, quoteHoldingSale } from '../src/engine/game';
import { computeSheet, incomeTaxAnnual, payment, isFree } from '../src/engine/finance';
import { dealById } from '../src/engine/data/cards';
import { initEconomy, stepEconomy, rangeOf, shockStock, shockRate, shockMarket, explainRound, ensureFactors } from '../src/engine/economy';
import { LARGE, LARGE_SMALL } from '../src/engine/data/board';
import type { LargeBusiness } from '../src/engine/data/board';
import type { GameState, Property } from '../src/engine/types';
import { payPlan, holdingFlow, sciGross, structNet, STRUCT_TAX, valueFactor } from '../src/engine/structures';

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

  it('le registre de la bourse suit les achats, les ventes et les frais', () => {
    let s = setup(2);
    playerById(s, 'h')!.cash = 100000;
    s.economy.prices.MONDE = 100;
    s = applyAction(s, 'h', { type: 'trade', symbol: 'MONDE', qty: 100 }).state;
    let L = playerById(s, 'h')!.market!;
    expect(L.bought).toBe(10050);
    expect(L.fees).toBe(50);
    expect(L.since).toBe(s.month);
    expect(L.partial).toBeUndefined();
    s.economy.prices.MONDE = 120;
    const q = quoteHoldingSale(s, playerById(s, 'h')!, 'MONDE', 40);
    s = applyAction(s, 'h', { type: 'trade', symbol: 'MONDE', qty: -40 }).state;
    L = playerById(s, 'h')!.market!;
    expect(L.sold).toBe(q.gross);
    expect(L.realized).toBe(q.gain);
    expect(L.taxes).toBe(q.tax);
    expect(L.fees).toBe(50 + 4800 - q.gross);
    // Plus-value totale = valeur + ventes + dividendes − argent placé.
    expect(60 * 120 + L.sold + L.dividends - L.bought).toBe(7200 + q.gross - 10050);
  });

  it('une ancienne sauvegarde ouvre le registre à partir des lignes détenues', () => {
    const s = setup(2);
    const h = playerById(s, 'h')!;
    h.holdings.push({ symbol: 'LUXE', qty: 3, avgPrice: 500 });
    const L = marketLedger(s, h);
    expect(L).toMatchObject({ bought: 1500, sold: 0, realized: 0, partial: true, since: s.month });
  });

  it('le registre compte les dividendes versés à la paie', () => {
    let s = setup(2);
    const h = playerById(s, 'h')!;
    h.holdings.push({ symbol: 'ENERG', qty: 100, avgPrice: 40 });
    s.economy.dividends.ENERG = 0.2;
    const m0 = s.month;
    for (let i = 0; i < 400 && s.month === m0; i++) autoPlay(s, waitingFor(s)[0], false);
    expect(s.month).toBeGreaterThan(m0);
    expect(playerById(s, 'h')!.market!.dividends).toBeGreaterThanOrEqual(3 * 100 * 0.15);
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
    expect(o2.cash).toBe(cashO);
    expect(o2.holdingCo!.cash).toBe(opaPrice(cell)); // le prix revient à la holding du vendeur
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

  it('un contrôle fiscal coûte 8 mois de rente de départ, même si la rente a grandi', () => {
    const s = setup(2);
    const h = onLarge(s, 2000);
    h.largeIncome = 9000;
    h.cash = 100_000; h.livretA = 0; h.holdings = [];
    h.pos = idx((c) => c.kind === 'controle');
    resolveLarge(s, h);
    expect(h.cash).toBe(100_000 - 2000 * LARGE_HITS.controle);
    expect(h.ring).toBe('large');
  });

  it('à découvert, on a jusqu\'à la fin du tour pour revendre (prix selon la conjoncture)', () => {
    const s = setup(2);
    const h = onLarge(s, 2000);
    h.properties = []; h.businesses = [];
    const biz = idx((c) => c.kind === 'business' && c.cost === 100000);
    const cell = LARGE[biz] as LargeBusiness;
    s.largeOwners[biz] = 'h';
    h.largeIncome = 2000 + cell.cashflow;
    h.cash = 0; h.livretA = 0; h.holdings = [];
    h.pos = idx((c) => c.kind === 'proces'); // 12 × 2 000 = 24 000 €
    resolveLarge(s, h);
    expect(h.cash).toBe(-24_000);
    expect(s.largeOwners[biz]).toBe('h');
    const r = applyAction(s, 'h', { type: 'large_sell', what: 'business', id: String(biz) });
    expect(r.error).toBeUndefined();
    const h2 = playerById(r.state, 'h')!;
    // Expansion : 90 % du prix, versés à la holding, qui renfloue aussitôt le joueur (dividende à 10 %).
    expect(r.state.economy.phase).toBe('expansion');
    expect(h2.cash).toBe(0);
    expect(h2.holdingCo!.cash).toBe(Math.round(90_000 - 24_000 / (1 - STRUCT_TAX.dividends)));
    expect(h2.largeIncome).toBe(2000);
  });

  it('fin de tour à découvert : vente forcée à moitié prix, puis retour au Manège', () => {
    const s = setup(2);
    const h = onLarge(s, 2000);
    h.properties = []; h.businesses = []; h.livretA = 0; h.holdings = [];
    const biz = idx((c) => c.kind === 'business' && c.cost === 100000);
    s.largeOwners[biz] = 'h';
    h.cash = -30_000;
    settleLarge(s, h);
    expect(s.largeOwners[biz]).toBeUndefined();
    expect(h.ring).toBe('large');
    // 50 000 € à la holding, dont 30 000 € nets versés au joueur (dividende à 10 %).
    expect(h.cash).toBe(0);
    expect(h.holdingCo!.cash).toBe(Math.round(50_000 - 30_000 / (1 - STRUCT_TAX.dividends)));
    s.largeOwners[biz] = 'h';
    h.cash = -80_000;
    settleLarge(s, h);
    expect(h.ring).toBe('manege');
    expect(h.cash).toBe(0);
  });

  it('participation de 25 %, puis on complète jusqu\'à 100 %', () => {
    const s = setup(2);
    const h = onLarge(s, 2000);
    const biz = idx((c) => c.kind === 'business' && c.cost === 100000);
    const cell = LARGE[biz] as LargeBusiness;
    h.cash = 30_000; h.pos = biz;
    resolveLarge(s, h);
    expect(s.pending.kind).toBe('large_business');
    let r = applyAction(s, 'h', { type: 'buy', share: 0.25 });
    expect(r.error).toBeUndefined();
    let h2 = playerById(r.state, 'h')!;
    expect(h2.cash).toBe(5_000);
    expect(h2.largeIncome).toBe(2000 + cell.cashflow / 4);
    expect(shareOf(r.state, biz)).toBe(0.25);
    const s2 = r.state;
    h2.cash = 80_000;
    resolveLarge(s2, h2);
    r = applyAction(s2, 'h', { type: 'buy', share: 1 });
    expect(r.error).toBeUndefined();
    h2 = playerById(r.state, 'h')!;
    expect(h2.cash).toBe(5_000);
    expect(h2.largeIncome).toBe(2000 + cell.cashflow);
    expect(shareOf(r.state, biz)).toBe(1);
  });

  it('on peut choisir la petite affaire plutôt que l\'entreprise', () => {
    const s = setup(2);
    const h = onLarge(s, 2000);
    h.cash = 100_000; h.pos = idx((c) => c.kind === 'business');
    resolveLarge(s, h);
    const pd = s.pending as Extract<GameState['pending'], { kind: 'large_business' }>;
    const alt = LARGE_SMALL.find((x) => x.id === pd.alt)!;
    const r = applyAction(s, 'h', { type: 'buy', alt: true });
    expect(r.error).toBeUndefined();
    const h2 = playerById(r.state, 'h')!;
    expect(h2.cash).toBe(100_000 - alt.cost);
    expect(h2.largeIncome).toBe(2000 + alt.cashflow);
    expect(h2.largeSmall).toHaveLength(1);
  });

  it('prêt professionnel : plafonné à 40 % de la rente, mensualités déduites de la progression', () => {
    const s = setup(2);
    const h = onLarge(s, 2000);
    h.largeIncome = 5000;
    expect(proCapacity(h)).toBe(2000);
    expect(applyAction(s, 'h', { type: 'borrow', amount: 200_000 }).error).toMatch(/40 %/);
    const r = applyAction(s, 'h', { type: 'borrow', amount: 50_000 });
    expect(r.error).toBeUndefined();
    const h2 = playerById(r.state, 'h')!;
    const d = h2.debts.find((x) => x.id === 'pret-pro')!;
    expect(d.large).toBe(true);
    expect(largeProgress(h2)).toBe(3000 - d.payment);
  });

  it('revendre un bien du Manège depuis le Grand Large fait baisser la rente de son loyer net', () => {
    const s = setup(2);
    const h = onLarge(s, 2000);
    h.properties = [{ id: 'pr1', cardId: 'x', name: 'Studio', kind: 'studio', price: 100_000, purchaseIndex: s.economy.reIndex, rent: 700, charges: 100, regime: 'nu', dpe: 'C',
      loanBalance: 50_000, loanPayment: 400, loanRate: 0.03, insured: false, vacantMonths: 0, banned: false, share: 1 }];
    const cash = h.cash;
    const r = applyAction(s, 'h', { type: 'large_sell', what: 'property', id: 'pr1' });
    expect(r.error).toBeUndefined();
    const h2 = playerById(r.state, 'h')!;
    expect(h2.properties).toHaveLength(0);
    expect(h2.largeIncome).toBe(2000 - 200);
    expect(h2.cash).toBeGreaterThan(cash + 40_000);
    expect(h2.cash).toBeLessThan(cash + 50_000);
  });

  it('on ne divorce qu\'une fois', () => {
    const s = setup(2);
    const h = onLarge(s, 1000);
    h.cash = 1_000_000; h.livretA = 0; h.holdings = [];
    h.pos = idx((c) => c.kind === 'divorce');
    resolveLarge(s, h);
    expect(h.cash).toBe(1_000_000 - 20_000);
    resolveLarge(s, h);
    expect(h.cash).toBe(1_000_000 - 20_000);
  });
});

describe('bourse', () => {
  it('les fourchettes habituelles suivent l\'inflation', () => {
    const e = initEconomy({ rng: 1 });
    expect(rangeOf(e, 'MONDE')).toEqual([60, 180]);
    e.cpi = 1.2;
    expect(rangeOf(e, 'MONDE')).toEqual([72, 216]);
    const h = { rng: 7 };
    for (let m = 0; m < 24; m++) stepEconomy(e, h);
    expect(e.cpi).toBeGreaterThan(1.2);
  });

  it('les dividendes reviennent peu à peu vers leur niveau normal', () => {
    const e = initEconomy({ rng: 1 });
    e.dividends.BANQ = 0.065; // après un scandale
    const h = { rng: 3 };
    for (let m = 0; m < 24; m++) stepEconomy(e, h);
    expect(e.dividends.BANQ).toBeGreaterThan(0.1);
    expect(e.dividends.BANQ).toBeLessThan(0.13 * e.cpi!);
  });

  it('les cartes bourse appliquent un multiplicateur, jamais un cours fixe', () => {
    for (const id of ['s-biov-4', 's-biov-28', 's-energ-30', 's-luxe-680', 's-banq-16']) {
      const c = dealById(id);
      expect(c.stock?.mult).toBeTypeOf('number');
      expect((c.stock as Record<string, unknown>).price).toBeUndefined();
    }
  });

  it('Novalis n\'est cotée qu\'après son introduction, qui tranche à pile ou face', () => {
    expect(initEconomy({ rng: 1 }).prices.NOVA).toBeUndefined();
    let up = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const e = initEconomy({ rng: seed });
      e.prices.NOVA = 20;
      e.ipo = 'NOVA';
      stepEconomy(e, { rng: seed * 31 });
      expect(e.ipo).toBeUndefined();
      const p = e.prices.NOVA;
      expect(p >= 30 || p <= 13).toBe(true);
      if (p >= 30) up++;
    }
    expect(up).toBeGreaterThan(70);
    expect(up).toBeLessThan(130);
  });

  it('Novalis est très agitée après son introduction, dans le sens du premier mois, puis se stabilise', () => {
    const early: number[] = [], late: number[] = [];
    let follow = 0, n = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const e = initEconomy({ rng: seed });
      const h = { rng: seed * 131 };
      e.prices.NOVA = 20; e.ipo = 'NOVA';
      let prev = 20, after1 = 0;
      for (let m = 1; m <= 24; m++) {
        stepEconomy(e, h);
        const r = Math.abs(Math.log(e.prices.NOVA / prev)); prev = e.prices.NOVA;
        if (m === 1) after1 = prev;
        if (m <= 3) early.push(r); else if (m > 15) late.push(r);
        if (m === 6) { n++; if ((after1 > 20) === (prev > after1)) follow++; }
      }
      expect(e.young?.NOVA).toBeUndefined();
    }
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
    expect(med(early)).toBeGreaterThan(med(late) * 2.5);
    expect(follow / n).toBeGreaterThan(0.7);
  });

  it('une ancienne sauvegarde sans indice des prix ni volatilité avance sans erreur', () => {
    const e = initEconomy({ rng: 1 });
    delete e.cpi; delete e.fear; delete e.trend;
    stepEconomy(e, { rng: 5 });
    expect(e.cpi).toBeGreaterThan(1);
    expect(Object.values(e.prices).every((v) => Number.isFinite(v))).toBe(true);
  });

  it('les cours bougent nettement : la crypto varie de plus de 15 % par tour en médiane', () => {
    const moves: number[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      const e = initEconomy({ rng: seed });
      const h = { rng: seed * 97 };
      for (let t = 0; t < 40; t++) {
        const before = e.prices.CRYPTO;
        for (let m = 0; m < 3; m++) stepEconomy(e, h);
        moves.push(Math.abs(Math.log(e.prices.CRYPTO / before)));
      }
    }
    moves.sort((a, b) => a - b);
    expect(moves[Math.floor(moves.length / 2)]).toBeGreaterThan(0.15);
  });
});

describe('holding et SCI du Grand Large (12/2026)', () => {
  const prop = (id: string, rent = 1500, loanPayment = 500): Property => ({
    id, cardId: 'x', name: `Immeuble ${id}`, kind: 'immeuble', price: 200_000, purchaseIndex: 1, rent, charges: 300, regime: 'nu', dpe: 'C',
    loanBalance: 80_000, loanPayment, loanRate: 0.03, insured: false, vacantMonths: 0, banned: false, share: 1,
  });
  function bothLarge() {
    const s = setup(2);
    const h = playerById(s, 'h')!, o = playerById(s, 'bot-1')!;
    h.businesses = [{ id: 'b1', name: 'Pressing', invested: 50_000, cashflow: 2000, ring: 'manege' }];
    h.properties = [prop('p1'), prop('p2')];
    o.businesses = []; o.properties = [];
    s.current = s.order.indexOf('h');
    enterLarge(s, h, 4000);
    enterLarge(s, o, 3000);
    return { s, h, o };
  }

  it('crée la holding et la SCI à l\'arrivée, et répartit la rente', () => {
    const { s, h } = bothLarge();
    expect(h.holdingCo).toBeDefined();
    expect(h.sci?.regime).toBe('ir');
    expect(holdingFlow(s, h)).toBe(1400); // 2 000 € de bénéfice, nets de la flat tax du Manège
    expect(sciGross(h)).toBe(1400); // 2 × (1 500 − 300 − 500)
    const plan = payPlan(s, h);
    expect(plan.other).toBe(4000 - 1400 - 1400);
    expect(plan.salaryGross).toBe(420); // 30 % de 1 400
    expect(plan.divGross).toBe(840);
    expect(plan.reserveTax).toBe(Math.round(140 * STRUCT_TAX.reserve));
    expect(plan.sciTax).toBe(Math.round(1400 * STRUCT_TAX.sciIr));
    expect(plan.personal).toBe(plan.other + 420 - Math.round(420 * STRUCT_TAX.salary) + 840 - Math.round(840 * STRUCT_TAX.dividends) + plan.payoutGross);
    // La progression ne dépend pas de la répartition.
    expect(largeProgress(h)).toBe(0);
  });

  it('change la rémunération, et le salaire relève la capacité d\'emprunt', () => {
    const { s, h } = bothLarge();
    const cap = proCapacity(h);
    let r = applyAction(s, 'h', { type: 'holding_mix', salary: 80, dividends: 30 });
    expect(r.error).toBeDefined();
    r = applyAction(s, 'h', { type: 'holding_mix', salary: 100, dividends: 0 });
    expect(r.error).toBeUndefined();
    expect(proCapacity(playerById(r.state, 'h')!)).toBeGreaterThan(cap);
    r = applyAction(r.state, 'h', { type: 'borrow', amount: 30_000 });
    expect(r.error).toBeUndefined();
    const h2 = playerById(r.state, 'h')!;
    expect(h2.holdingCo!.cash).toBe(30_000); // le prêt est versé à la holding
    expect(h2.cash).toBe(h.cash);
  });

  it('compte courant remboursé sans impôt, puis dividende imposé', () => {
    const { s, h } = bothLarge();
    const cash = h.cash;
    let r = applyAction(s, 'h', { type: 'struct_cash', from: 'holding', amount: -10_000 });
    let h2 = playerById(r.state, 'h')!;
    expect(h2.holdingCo!.cca).toBe(10_000);
    h2.holdingCo!.cash += 10_000; // bénéfices mis en réserve
    r = applyAction(r.state, 'h', { type: 'struct_cash', from: 'holding', amount: 20_000 });
    expect(r.error).toBeUndefined();
    h2 = playerById(r.state, 'h')!;
    expect(h2.cash).toBe(cash + 10_000 * (1 - STRUCT_TAX.dividends));
    expect(h2.holdingCo!.cash).toBe(0);
  });

  it('les achats puisent dans la holding, puis dans la trésorerie (en compte courant)', () => {
    const { s, h } = bothLarge();
    const biz = LARGE.findIndex((c) => c.kind === 'business' && c.cost === 100000);
    h.holdingCo!.cash = 30_000; h.cash = 80_000; h.pos = biz;
    resolveLarge(s, h);
    const r = applyAction(s, 'h', { type: 'buy', share: 1 });
    expect(r.error).toBeUndefined();
    const h2 = playerById(r.state, 'h')!;
    expect(h2.holdingCo!.cash).toBe(0);
    expect(h2.cash).toBe(10_000);
    expect(h2.holdingCo!.cca).toBe(70_000);
  });

  it('la revente d\'une entreprise suit la conjoncture', () => {
    const { s } = bothLarge();
    s.economy.phase = 'recession';
    expect(valueFactor(s)).toBeCloseTo(0.63);
    const r = applyAction(s, 'h', { type: 'large_sell', what: 'company', id: 'b1' });
    expect(r.error).toBeUndefined();
    expect(playerById(r.state, 'h')!.holdingCo!.cash).toBe(31_500);
    s.economy.phase = 'surchauffe';
    const r2 = applyAction(s, 'h', { type: 'large_sell', what: 'company', id: 'b1' });
    expect(playerById(r2.state, 'h')!.holdingCo!.cash).toBe(54_000);
  });

  it('parts de SCI entre joueurs : loyers partagés, vente partagée', () => {
    const { s } = bothLarge();
    let r = applyAction(s, 'bot-1', { type: 'sci_buy', owner: 'h', share: 0.25 });
    expect(r.error).toBeDefined(); // SCI fermée
    r = applyAction(s, 'h', { type: 'sci_config', forSale: 25 });
    expect(r.error).toBeUndefined();
    let st = r.state;
    const o = playerById(st, 'bot-1')!; o.cash = 200_000;
    const hBefore = playerById(st, 'h')!;
    const hIncome = hBefore.largeIncome, hCash = hBefore.cash, oIncome = o.largeIncome;
    r = applyAction(st, 'bot-1', { type: 'sci_buy', owner: 'h', share: 0.25 });
    expect(r.error).toBeUndefined();
    st = r.state;
    const value = 2 * (200_000 - 80_000);
    const h2 = playerById(st, 'h')!, o2 = playerById(st, 'bot-1')!;
    expect(h2.cash).toBe(hCash + value / 4);
    expect(o2.sciStakes![0]).toMatchObject({ owner: 'h', share: 0.25, flow: 350 });
    expect(o2.largeIncome).toBe(oIncome + 350);
    expect(h2.largeIncome).toBe(hIncome - 350);
    expect(payPlan(st, h2).sciIn).toBe(1050);
    expect(applyAction(st, 'bot-1', { type: 'sci_buy', owner: 'h', share: 0.1 }).error).toBeDefined(); // plus de parts ouvertes
    // Le propriétaire vend un immeuble : l'associé touche 25 % du produit dans sa holding et perd 25 % des loyers.
    const oHolding = o2.holdingCo!.cash;
    r = applyAction(st, 'h', { type: 'large_sell', what: 'property', id: 'p1' });
    expect(r.error).toBeUndefined();
    const h3 = playerById(r.state, 'h')!, o3 = playerById(r.state, 'bot-1')!;
    expect(o3.sciStakes![0].flow).toBe(175);
    expect(o3.largeIncome).toBe(oIncome + 175);
    expect(h3.largeIncome).toBe(hIncome - 350 - 700 * 0.75); // il garde 75 % des loyers perdus
    expect(o3.holdingCo!.cash - oHolding).toBeGreaterThan(0);
  });

  it('solder un crédit de la SCI augmente la rente', () => {
    const { s, h } = bothLarge();
    const before = h.largeIncome;
    h.sci!.cash = 100_000;
    const r = applyAction(s, 'h', { type: 'sci_repay', propertyId: 'p1' });
    expect(r.error).toBeUndefined();
    const h2 = playerById(r.state, 'h')!;
    expect(h2.largeIncome).toBe(before + 500);
    expect(h2.sci!.cash).toBe(100_000 - 82_400);
  });

  it('le projet de vie puise dans les sociétés, et le retour au Manège les dissout', () => {
    const { s, h, o } = bothLarge();
    h.sci!.forSale = 25;
    o.cash = 200_000;
    let r = applyAction(s, 'bot-1', { type: 'sci_buy', owner: 'h', share: 0.1 });
    expect(r.error).toBeUndefined();
    const st = r.state;
    const h2 = playerById(st, 'h')!, o2 = playerById(st, 'bot-1')!;
    h2.holdingCo!.cash = 100_000;
    expect(structNet(h2)).toBe(Math.round(100_000 * (1 - STRUCT_TAX.dividends)));
    // Faillite : la SCI est dissoute, l'associé est remboursé.
    const oIncome = o2.largeIncome;
    h2.cash = -10_000_000;
    settleLarge(st, h2);
    expect(h2.ring).toBe('manege');
    expect(h2.holdingCo).toBeUndefined();
    expect(o2.sciStakes ?? []).toHaveLength(0);
    expect(o2.largeIncome).toBe(oIncome - 140);
  });
});

describe('bourse : facteurs communs (12/2026)', () => {
  const corr = (a: number[], b: number[]) => {
    const ma = a.reduce((x, y) => x + y) / a.length, mb = b.reduce((x, y) => x + y) / b.length;
    let c = 0, va = 0, vb = 0;
    for (let i = 0; i < a.length; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; }
    return c / Math.sqrt(va * vb);
  };

  it('les valeurs refuges partent à l\'inverse des actions, les banques avec les taux, les obligations contre eux', () => {
    const r: Record<string, number[]> = { MONDE: [], OR: [], OBLIG: [], BANQ: [], lt: [] };
    for (let seed = 1; seed <= 60; seed++) {
      const e = initEconomy({ rng: seed });
      const h = { rng: seed * 17 };
      for (let m = 0; m < 60; m++) {
        const prev = { ...e.prices }, lt = e.lt!;
        stepEconomy(e, h);
        for (const k of ['MONDE', 'OR', 'OBLIG', 'BANQ']) r[k].push(Math.log(e.prices[k] / prev[k]));
        r.lt.push(e.lt! - lt);
      }
    }
    expect(corr(r.MONDE, r.OR)).toBeLessThan(-0.15);
    expect(corr(r.MONDE, r.OBLIG)).toBeLessThan(-0.1);
    expect(corr(r.OBLIG, r.lt)).toBeLessThan(-0.5);
    expect(corr(r.BANQ, r.lt)).toBeGreaterThan(0.05);
  });

  it('l\'or monte en récession en moyenne, les actions baissent', () => {
    let or = 0, monde = 0, n = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const e = initEconomy({ rng: seed });
      e.phase = 'recession'; e.next = 'reprise'; e.phaseLength = 99; e.mdrift = -0.025;
      const h = { rng: seed * 7 };
      const p0 = { ...e.prices };
      for (let m = 0; m < 12; m++) stepEconomy(e, h);
      or += Math.log(e.prices.OR / p0.OR); monde += Math.log(e.prices.MONDE / p0.MONDE); n++;
    }
    expect(or / n).toBeGreaterThan(0.02);
    expect(monde / n).toBeLessThan(-0.1);
  });

  it('une hausse des taux fait monter la banque et baisser obligations, SCPI et immobilier', () => {
    const e = initEconomy({ rng: 1 });
    const p0 = { ...e.prices }, re = e.reIndex, mort = e.mortgageRate;
    shockRate(e, 0.004);
    expect(e.prices.BANQ).toBeGreaterThan(p0.BANQ);
    expect(e.prices.OBLIG).toBeLessThan(p0.OBLIG);
    expect(e.prices.SCPI).toBeLessThan(p0.SCPI);
    expect(e.reIndex).toBeLessThan(re);
    expect(e.mortgageRate).toBeCloseTo(mort + 0.004, 4);
  });

  it('une carte bourse se prolonge, touche les titres liés, et s\'amortit sur un titre déjà très bas', () => {
    const e = initEconomy({ rng: 1 });
    const sh = shockStock(e, 'BANQ', 0.55)!;
    expect(sh.after).toBeGreaterThan(30 * 0.55);
    expect(e.after!.BANQ).toBeLessThan(0);
    expect(e.prices.MONDE).toBeLessThan(100);
    expect(e.prices.OR).toBeGreaterThan(50);
    const low = initEconomy({ rng: 1 });
    low.prices.BANQ = 6; // moitié du bas de la fourchette
    const d = shockStock(low, 'BANQ', 0.55)!;
    expect(d.damped).toBe(true);
    expect(d.after / d.before).toBeGreaterThan(0.85);
  });

  it('un krach fait monter l\'or et les obligations, sans toucher la SCPI', () => {
    const e = initEconomy({ rng: 1 });
    shockMarket(e, 0.8, 0.6);
    expect(e.prices.MONDE).toBe(80);
    expect(e.prices.CRYPTO).toBe(60);
    expect(e.prices.OR).toBeGreaterThan(50);
    expect(e.prices.OBLIG).toBeGreaterThan(100);
    expect(e.prices.SCPI).toBe(200);
  });

  it('la BCE se réunit tous les deux tours et le bilan explique les mouvements', () => {
    const e = initEconomy({ rng: 3 });
    const h = { rng: 9 };
    const msgs: string[] = [];
    for (let m = 0; m < 12; m++) msgs.push(...stepEconomy(e, h));
    expect(msgs.filter((x) => x.startsWith('🏦 BCE')).length).toBe(2);
    const why = explainRound(e);
    expect(why).toMatch(/^🔎 Pourquoi ça bouge/);
    expect(e.acc).toEqual({});
  });

  it('une ancienne sauvegarde reçoit l\'or, les obligations et les facteurs', () => {
    const e = initEconomy({ rng: 1 });
    delete e.prices.OR; delete e.prices.OBLIG; delete e.dividends.OBLIG;
    delete e.lt; delete e.ecb; delete e.next; delete e.oil; delete e.acc;
    ensureFactors(e);
    expect(e.prices.OR).toBe(50);
    expect(e.prices.OBLIG).toBe(100);
    expect(e.lt).toBeCloseTo(0.025, 4);
    stepEconomy(e, { rng: 2 });
    expect(Object.values(e.prices).every((v) => Number.isFinite(v))).toBe(true);
  });

  it('les cours bougent entre deux joueurs et ces points restent dans l\'historique', () => {
    const s = setup(3);
    const before = { ...s.economy.prices };
    const m0 = s.month;
    for (let i = 0; i < 200 && !s.economy.intra?.length; i++) autoPlay(s, waitingFor(s)[0], true);
    expect(s.economy.intra!.length).toBeGreaterThan(0);
    expect(Object.keys(before).some((k) => s.economy.prices[k] !== before[k])).toBe(true);
    for (let i = 0; i < 400 && s.month === m0; i++) autoPlay(s, waitingFor(s)[0], true);
    const last = s.history[s.history.length - 1];
    expect(last.ps?.length).toBe(2);
    expect(last.eco?.lt).toBeGreaterThan(0);
  });
});
