import { describe, expect, it } from 'vitest';
import { applyAction, createGame, playerById, casinoOpen } from '../src/engine/game';
import { next } from '../src/engine/rng';
import {
  slotRtp, spinSlots, rouletteMult, bjDeal, bjAdvance, bjHit, bjStand, bjDouble, bjSplit, bjSettle, bjBotMove, canDouble, canSplit,
  type RouletteBet, CASINO_COST,
} from '../src/engine/casino';
import type { GameState } from '../src/engine/types';

function setup(seed = 7): GameState {
  let s = createGame('h', seed);
  s = applyAction(s, 'h', { type: 'join', name: 'Hôte', color: '#e63946' }).state;
  s = applyAction(s, 'h', { type: 'join', name: '', color: '', bot: true }).state;
  s = applyAction(s, 'h', { type: 'start' }).state;
  s.current = s.order.indexOf('h');
  s.pending = { kind: 'choose_deal' };
  s.decks.small = ['s-blog', 's-pizza', 's-casino']; // pioche par la fin
  playerById(s, 'h')!.cash = 50_000;
  return s;
}

const bot = (s: GameState) => s.players.find((p) => p.isBot)!;

describe('probabilités du casino (toujours en faveur de la maison)', () => {
  it('machine à sous : 92 % de redistribution', () => {
    expect(slotRtp()).toBeGreaterThan(0.915);
    expect(slotRtp()).toBeLessThan(0.925);
    const h = { rng: 1 };
    let ret = 0;
    for (let i = 0; i < 200_000; i++) ret += spinSlots(() => next(h)).mult;
    expect(ret / 200_000).toBeGreaterThan(0.85);
    expect(ret / 200_000).toBeLessThan(0.99);
  });

  it('roulette européenne : chaque mise rend 36/37 en moyenne', () => {
    const bets: RouletteBet[] = [{ kind: 'number', n: 17 }, { kind: 'number', n: 0 }, { kind: 'red' }, { kind: 'black' }, { kind: 'even' }, { kind: 'odd' },
      { kind: 'low' }, { kind: 'high' }, { kind: 'dozen', n: 2 }, { kind: 'column', n: 3 }];
    for (const b of bets) {
      let sum = 0;
      for (let n = 0; n <= 36; n++) sum += rouletteMult(b, n);
      expect(sum / 37).toBeCloseTo(36 / 37, 10);
    }
  });

  it('black jack : avantage de la maison faible mais positif avec la stratégie de base', () => {
    const h = { rng: 42 };
    const rand = () => next(h);
    let staked = 0;
    let back = 0;
    const N = 300_000;
    for (let i = 0; i < N; i++) {
      const g = bjDeal(rand, 1);
      while (!bjAdvance(rand, g)) {
        const m = bjBotMove(g);
        if (m === 'hit') bjHit(rand, g);
        else if (m === 'stand') bjStand(g);
        else if (m === 'double') bjDouble(rand, g);
        else bjSplit(g);
      }
      staked += g.hands.reduce((a, x) => a + x.bet, 0);
      back += bjSettle(rand, g).ret;
    }
    const rtp = back / staked;
    expect(rtp).toBeLessThan(1);
    expect(rtp).toBeGreaterThan(0.97);
  });

  it('black jack : black jack payé 3 pour 2, égalité si le croupier en a un aussi', () => {
    const seq = [1, 13, 5]; // joueur : as + roi ; croupier : 5, puis sa deuxième carte
    const fixed = (cards: number[]) => { let i = 0; return () => (cards[i++] - 1) / 13 + 0.001; };
    const g = bjDeal(fixed([...seq, 9]), 100);
    expect(bjAdvance(() => 0, g)).toBe(true);
    expect(bjSettle(fixed([9]), g).ret).toBe(250);
    const g2 = bjDeal(fixed([1, 13, 1]), 100);
    bjAdvance(() => 0, g2);
    expect(bjSettle(fixed([12]), g2)).toEqual({ ret: 100, lost: 0 });
  });

  it('black jack : séparer et doubler', () => {
    const fixed = (cards: number[]) => { let i = 0; return () => (cards[i++] - 1) / 13 + 0.001; };
    const rand = fixed([8, 8, 6, 3, 10, 7, 10, 10]);
    const g = bjDeal(rand, 50);
    expect(canSplit(g)).toBe(true);
    bjSplit(g);
    expect(bjAdvance(rand, g)).toBe(false); // première main : 8 + 3
    expect(g.hands[0].cards).toEqual([8, 3]);
    expect(canDouble(g)).toBe(true);
    bjDouble(rand, g); // 8 + 3 + 10 = 21
    expect(bjAdvance(rand, g)).toBe(false); // deuxième main : 8 + 7
    bjStand(g);
    expect(bjAdvance(rand, g)).toBe(true);
    const r = bjSettle(rand, g); // croupier 6 + 10 = 16, tire 10 : 26, sauté
    expect(g.hands.map((x) => x.result)).toEqual(['win', 'win']);
    expect(r).toEqual({ ret: 300, lost: 0 });
  });
});

describe('casino dans la partie', () => {
  it('fermé tant que personne n\'a investi', () => {
    const s = setup();
    expect(casinoOpen(s)).toBe(false);
    const r = applyAction(s, 'h', { type: 'casino', game: 'slots', bet: 100 });
    expect(r.error).toMatch(/pas encore construit/);
  });

  it('acheter des parts ouvre le casino, et la carte ne sort plus pour personne', () => {
    let s = applyAction(setup(), 'h', { type: 'pick_deal', size: 'small' }).state;
    expect((s.pending as { cardId: string }).cardId).toBe('s-casino');
    s = applyAction(s, 'h', { type: 'buy' }).state;
    const h = playerById(s, 'h')!;
    expect(h.cash).toBe(50_000 - CASINO_COST);
    expect(h.casino).toMatchObject({ paid: CASINO_COST, earned: 0 });
    expect(casinoOpen(s)).toBe(true);

    s.pending = { kind: 'choose_deal' };
    s.decks.small = ['s-blog', 's-casino'];
    s = applyAction(s, 'h', { type: 'pick_deal', size: 'small' }).state;
    expect((s.pending as { cardId: string }).cardId).toBe('s-blog');

    // Un autre joueur ne la pioche pas non plus.
    const other = s.players.find((x) => x.isBot)!;
    s.current = s.order.indexOf(other.id);
    s.pending = { kind: 'choose_deal' };
    s.decks.small = ['s-pizza', 's-casino'];
    s = applyAction(s, other.id, { type: 'pick_deal', size: 'small' }).state;
    expect((s.pending as { cardId: string }).cardId).toBe('s-pizza');
  });

  it('7 % de chaque mise perdue reviennent à chaque investisseur, à tout moment', () => {
    const s = setup();
    const inv = bot(s);
    inv.casino = { paid: CASINO_COST, earned: 0, since: 0 };
    s.current = s.order.indexOf(inv.id); // ce n'est pas le tour de l'hôte
    let st = s;
    let lostTotal = 0;
    for (let i = 0; i < 40; i++) {
      const before = playerById(st, 'h')!.cash;
      const r = applyAction(st, 'h', { type: 'casino', game: 'roulette', bet: 100, on: { kind: 'number', n: 7 } });
      expect(r.error).toBeUndefined();
      st = r.state;
      const after = playerById(st, 'h')!.cash;
      if (after < before) lostTotal += 100;
      else expect(after - before).toBe(3500);
    }
    expect(bot(st).casino!.earned).toBeCloseTo(lostTotal * 0.07, 6);
    expect(bot(st).cash).toBeCloseTo(inv.cash + lostTotal * 0.07, 6);
    expect(st.casino!.rounds).toBe(40);
    expect(st.casino!.wagered).toBe(4000);
  });

  it('mises de 10 € à 10 000 €, et jamais plus que sa trésorerie', () => {
    const s = setup();
    bot(s).casino = { paid: CASINO_COST, earned: 0, since: 0 };
    expect(applyAction(s, 'h', { type: 'casino', game: 'slots', bet: 9 }).error).toBeTruthy();
    expect(applyAction(s, 'h', { type: 'casino', game: 'slots', bet: 10_001 }).error).toBeTruthy();
    expect(applyAction(s, 'h', { type: 'casino', game: 'slots', bet: 10_000 }).error).toBeUndefined();
    playerById(s, 'h')!.cash = 50;
    expect(applyAction(s, 'h', { type: 'casino', game: 'slots', bet: 100 }).error).toMatch(/trésorerie/);
  });

  it('une main de black jack se joue jusqu\'au bout', () => {
    let s = setup(3);
    bot(s).casino = { paid: CASINO_COST, earned: 0, since: 0 };
    s = applyAction(s, 'h', { type: 'casino', game: 'blackjack', move: 'deal', bet: 200 }).state;
    if (playerById(s, 'h')!.bj) expect(applyAction(s, 'h', { type: 'casino', game: 'blackjack', move: 'deal', bet: 200 }).error).toMatch(/main en cours/);
    for (let i = 0; i < 10 && playerById(s, 'h')!.bj; i++) s = applyAction(s, 'h', { type: 'casino', game: 'blackjack', move: 'stand' }).state;
    const h = playerById(s, 'h')!;
    expect(h.bj).toBeUndefined();
    expect(h.casinoLast?.game).toBe('blackjack');
    expect(h.casinoLast?.bj?.dealer.length).toBeGreaterThanOrEqual(1);
  });

  it('les robots jouent : l\'investisseur y gagne en moyenne', () => {
    let s = setup(11);
    playerById(s, 'h')!.casino = { paid: CASINO_COST, earned: 0, since: 0 };
    bot(s).cash = 200_000;
    for (let i = 0; i < 400 && s.phase === 'playing'; i++) s = applyAction(s, 'h', { type: 'timeout' }).state;
    expect(s.casino!.rounds).toBeGreaterThan(2);
    expect(playerById(s, 'h')!.casino!.earned).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- machines vidéo

import {
  dragonRtp, holdDistribution, spinDragon, waysPay, waysRtp, DRAGON_TABLE, DRAGON_GRAND,
  spinBonanza, bonanzaWins, BZ_BUY, BZ_CAP, megaRtp, spinMega, megaWheelChance, POT_SEED, POT_RATE, POTS, WHEEL,
} from '../src/engine/machines';

describe('machines vidéo : probabilités (toujours en faveur de la maison)', () => {
  it('Dragon d\'Or : 93 % de redistribution exacte, Hold & Spin environ une fois sur 144', () => {
    const r = dragonRtp();
    expect(r.rtp).toBeGreaterThan(0.925);
    expect(r.rtp).toBeLessThan(0.94);
    expect(1 / r.trigger).toBeGreaterThan(120);
    expect(1 / r.trigger).toBeLessThan(170);
    for (let n = 6; n <= 15; n++) expect(holdDistribution(n).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(holdDistribution(15)[15]).toBe(1);
  });

  it('Dragon d\'Or : la simulation confirme le calcul exact', () => {
    const h = { rng: 5 };
    let ret = 0;
    let holds = 0;
    const N = 200_000;
    for (let i = 0; i < N; i++) {
      const d = spinDragon(() => next(h));
      ret += d.mult;
      if (d.hold) {
        holds++;
        const n = d.orbs.filter((v) => v > 0).length + d.hold.steps.flat().length;
        expect(d.hold.grand).toBe(n === 15);
        // jamais plus de 3 relances sans nouvelle boule
        let empty = 0;
        for (const st of d.hold.steps) { empty = st.length ? 0 : empty + 1; expect(empty).toBeLessThanOrEqual(3); }
      }
    }
    expect(ret / N).toBeGreaterThan(0.85);
    expect(ret / N).toBeLessThan(1.0);
    expect(N / holds).toBeGreaterThan(110);
    expect(N / holds).toBeLessThan(180);
  }, 30_000);

  it('243 combinaisons : calcul exact = simulation', () => {
    const p = [0.1, 0.15, 0.2, 0.25, 0.3];
    const table = [[1, 2, 3], [0.5, 1, 2], [0.2, 0.5, 1], [0.1, 0.2, 0.5], [0.05, 0.1, 0.2]];
    const h = { rng: 9 };
    let sum = 0;
    const N = 200_000;
    for (let i = 0; i < N; i++) {
      const g = Array.from({ length: 15 }, () => { let x = next(h); for (let k = 0; k < p.length; k++) { if (x < p[k]) return k; x -= p[k]; } return 4; });
      sum += waysPay(g, table).total;
    }
    expect(sum / N).toBeCloseTo(waysRtp(p, table), 2);
    // trois dragons sur les trois premiers rouleaux, deux sur le deuxième : 2 combinaisons
    expect(waysPay([0, 1, 2, 0, 0, 3, 0, 4, 5, 1, 2, 3, 4, 5, 1], DRAGON_TABLE).total).toBeCloseTo(2 * DRAGON_TABLE[0][0], 9);
    expect(DRAGON_GRAND).toBe(1000);
  });

  it('Avalanche Sucrée : environ 93 % au lancer comme à l\'achat du bonus, gain plafonné', () => {
    const h = { rng: 21 };
    const rand = () => next(h);
    let ret = 0;
    let free = 0;
    const N = 150_000;
    for (let i = 0; i < N; i++) {
      const b = spinBonanza(rand);
      ret += b.mult;
      if (b.free) { free++; expect(b.free.length).toBeGreaterThanOrEqual(10); }
      expect(b.mult).toBeLessThanOrEqual(BZ_CAP);
    }
    expect(ret / N).toBeGreaterThan(0.8);
    expect(ret / N).toBeLessThan(1.02);
    expect(N / free).toBeGreaterThan(220);
    expect(N / free).toBeLessThan(420);
    let buy = 0;
    const B = 20_000;
    for (let i = 0; i < B; i++) buy += spinBonanza(rand, true).mult;
    expect(buy / B / BZ_BUY).toBeGreaterThan(0.8);
    expect(buy / B / BZ_BUY).toBeLessThan(1.05);
  }, 60_000);

  it('Avalanche Sucrée : 8 identiques n\'importe où paient, 7 non', () => {
    expect(bonanzaWins('aaaaaaa' + 'bcdefgh'.repeat(3) + 'b' + 'c'.repeat(1)).win).toBe(0);
    expect(bonanzaWins('a'.repeat(8) + 'bcdefgh'.repeat(3) + 'b').win).toBe(10);
    expect(bonanzaWins('h'.repeat(12) + 'bcdefg'.repeat(3)).win).toBe(2);
  });

  it('Millionnaire : 92,5 % jackpots compris, roue proportionnelle à la mise', () => {
    const r = megaRtp();
    expect(r.rtp).toBeGreaterThan(0.915);
    expect(r.rtp).toBeLessThan(0.935);
    expect(r.jackpots).toBeCloseTo(0.0687, 4);
    expect(megaWheelChance(1000)).toBeCloseTo(0.01, 10);
    expect(megaWheelChance(10_000)).toBeCloseTo(0.1, 10);
    const h = { rng: 2 };
    let wheels = 0;
    for (let i = 0; i < 100_000; i++) { const m = spinMega(() => next(h), 10_000); if (m.wheel) { wheels++; expect(WHEEL[m.wheel.seg]).toBe(m.wheel.pot); } }
    expect(wheels / 100_000).toBeGreaterThan(0.09);
    expect(wheels / 100_000).toBeLessThan(0.11);
  });
});

describe('machines vidéo dans la partie', () => {
  const open = (seed = 7) => { const s = setup(seed); bot(s).casino = { paid: CASINO_COST, earned: 0, since: 0 }; return s; };

  it('chaque machine se joue, la trésorerie suit le gain et l\'investisseur touche 7 % de la perte', () => {
    for (const game of ['dragon', 'bonanza', 'mega'] as const) {
      let s = open();
      for (let i = 0; i < 30; i++) {
        const cash = playerById(s, 'h')!.cash;
        const invCash = bot(s).cash;
        const r = applyAction(s, 'h', { type: 'casino', game, bet: 100 });
        expect(r.error).toBeUndefined();
        s = r.state;
        const last = playerById(s, 'h')!.casinoLast!;
        expect(last.game).toBe(game);
        expect(last[game]).toBeTruthy();
        expect(playerById(s, 'h')!.cash).toBeCloseTo(cash - 100 + last.ret, 6);
        expect(bot(s).cash).toBeCloseTo(invCash + Math.max(0, 100 - last.ret) * 0.07, 6);
      }
    }
  });

  it('achat du bonus : 100 fois la mise, refusé sans la trésorerie', () => {
    const s = open();
    playerById(s, 'h')!.cash = 9_000;
    expect(applyAction(s, 'h', { type: 'casino', game: 'bonanza', bet: 100, buy: true }).error).toMatch(/bonus coûte/);
    playerById(s, 'h')!.cash = 20_000;
    const r = applyAction(s, 'h', { type: 'casino', game: 'bonanza', bet: 100, buy: true });
    expect(r.error).toBeUndefined();
    const last = playerById(r.state, 'h')!.casinoLast!;
    expect(last.bet).toBe(100 * BZ_BUY);
    expect(last.bonanza!.bought).toBe(true);
    expect(last.bonanza!.free!.length).toBeGreaterThanOrEqual(10);
    expect(playerById(r.state, 'h')!.cash).toBeCloseTo(20_000 - 10_000 + last.ret, 6);
  });

  it('jackpots partagés : chaque mise les alimente, le gagnant vide le pot qui repart de son montant de départ', () => {
    let s = open(13);
    playerById(s, 'h')!.cash = 10_000_000;
    let won = false;
    for (let i = 0; i < 200 && !won; i++) {
      const before = { ...(s.casino?.pots ?? POT_SEED) };
      s = applyAction(s, 'h', { type: 'casino', game: 'mega', bet: 10_000 }).state;
      const m = playerById(s, 'h')!.casinoLast!.mega!;
      for (const k of POTS) {
        if (m.wheel?.pot === k) {
          expect(m.won).toBeCloseTo(before[k] + 10_000 * POT_RATE[k], 6);
          expect(s.casino!.pots![k]).toBe(POT_SEED[k]);
          won = true;
        } else expect(s.casino!.pots![k]).toBeCloseTo(before[k] + 10_000 * POT_RATE[k], 6);
      }
    }
    expect(won).toBe(true);
  });
});
