import { describe, expect, it } from 'vitest';
import { applyAction, createGame, playerById, casinoOpen } from '../src/engine/game';
import { next } from '../src/engine/rng';
import {
  minesMult, minesReveal, minesFinish, MINES_CELLS, MINES_RTP, MINES_CAP, type MinesGame, rouletteMult, bjDeal, bjAdvance, bjHit, bjStand, bjDouble, bjSplit, bjSettle, bjBotMove, canDouble, canSplit,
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
  it('démineur : 96 % exactement, quelle que soit la façon de jouer', () => {
    // Avec m bombes, encaisser après k diamants rend P(k diamants) × multiplicateur ≤ 96 %, à moins d'un centime près.
    for (let m = 1; m <= 24; m++) {
      let p = 1;
      for (let k = 1; k <= MINES_CELLS - m; k++) {
        p *= (MINES_CELLS - m - k + 1) / (MINES_CELLS - k + 1);
        const x = minesMult(m, k);
        expect(p * x).toBeLessThanOrEqual(MINES_RTP + 1e-9);
        if (x < MINES_CAP) expect(p * (x + 0.01)).toBeGreaterThan(MINES_RTP - 1e-9);
      }
    }
    expect(minesMult(1, 1)).toBe(1); // 1 bombe : le premier diamant rend juste la mise
    expect(minesMult(24, 1)).toBe(24); // 24 bombes : 1 chance sur 25
    expect(minesMult(3, 1)).toBe(1.09);
    // Simulation : 3 bombes, on encaisse après 4 diamants.
    const h = { rng: 3 };
    const rand = () => next(h);
    let ret = 0;
    const N = 60_000;
    for (let i = 0; i < N; i++) {
      const g: MinesGame = { bet: 1, mines: 3, picks: [] };
      let ok = true;
      for (let k = 0; k < 4 && ok; k++) ok = minesReveal(rand, g, [...Array(MINES_CELLS).keys()].find((t) => !g.picks.includes(t))!);
      if (ok) ret += minesMult(3, 4);
      minesFinish(rand, g);
      expect(g.bombs!.length).toBe(3);
      if (!ok) expect(g.bombs).toContain(g.boom);
      for (const t of g.picks) expect(g.bombs).not.toContain(t);
    }
    expect(ret / N).toBeGreaterThan(0.93);
    expect(ret / N).toBeLessThan(0.99);
  }, 30_000);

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
    const r = applyAction(s, 'h', { type: 'casino', game: 'dragon', bet: 100 });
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
    expect(applyAction(s, 'h', { type: 'casino', game: 'dragon', bet: 9 }).error).toBeTruthy();
    expect(applyAction(s, 'h', { type: 'casino', game: 'dragon', bet: 10_001 }).error).toBeTruthy();
    expect(applyAction(s, 'h', { type: 'casino', game: 'dragon', bet: 10_000 }).error).toBeUndefined();
    playerById(s, 'h')!.cash = 50;
    expect(applyAction(s, 'h', { type: 'casino', game: 'dragon', bet: 100 }).error).toMatch(/trésorerie/);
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
  dragonRtp, dragonLines, holdTotal, spinDragon, DRAGON_LINES, DRAGON_CELLS, DRAGON_GRAND, DRAGON_DRAGON, DRAGON_TABLE,
  spinBonanza, bonanzaWins, BZ_BUY, BZ_CAP, megaRtp, megaPay, megaWays, spinMega, megaBonusChance, coinOrder, coinWinner,
  MW_MIN, MW_MAX, MW_REELS, POT_SEED, POT_RATE, POTS,
} from '../src/engine/machines';

describe('machines vidéo : probabilités (toujours en faveur de la maison)', () => {
  it('Dragon d\'Or : 40 lignes distinctes, 93 % de redistribution, Hold & Spin environ une fois sur 150', () => {
    expect(DRAGON_LINES.length).toBe(40);
    expect(new Set(DRAGON_LINES.map((l) => l.join())).size).toBe(40);
    for (const l of DRAGON_LINES) for (let c = 1; c < 5; c++) expect(Math.abs(l[c] - l[c - 1])).toBeLessThanOrEqual(1);
    const h = { rng: 4 };
    const r = dragonRtp(() => next(h), 200_000);
    expect(r.rtp).toBeGreaterThan(0.92);
    expect(r.rtp).toBeLessThan(0.95);
    expect(1 / r.trigger).toBeGreaterThan(130);
    expect(1 / r.trigger).toBeLessThan(170);
  }, 60_000);

  it('Dragon d\'Or : la simulation des lancers confirme le calcul', () => {
    const h = { rng: 5 };
    let ret = 0;
    let lines = 0;
    let holds = 0;
    const N = 200_000;
    for (let i = 0; i < N; i++) {
      const d = spinDragon(() => next(h));
      ret += d.mult;
      lines += d.ways;
      if (d.hold) {
        holds++;
        const n = d.orbs.filter((v) => v > 0).length + d.hold.steps.flat().length;
        expect(d.hold.grand).toBe(n === DRAGON_CELLS);
        let empty = 0;
        for (const st of d.hold.steps) { empty = st.length ? 0 : empty + 1; expect(empty).toBeLessThanOrEqual(3); }
      }
    }
    const exact = dragonRtp(() => 0.5, 1).ways;
    expect(lines / N).toBeGreaterThan(exact * 0.95);
    expect(lines / N).toBeLessThan(exact * 1.05);
    expect(ret / N).toBeGreaterThan(0.8);
    expect(ret / N).toBeLessThan(1.05);
    expect(N / holds).toBeGreaterThan(120);
    expect(N / holds).toBeLessThan(180);
  }, 30_000);

  it('Dragon d\'Or : lignes de gauche à droite, le dragon double sa colonne', () => {
    // la rangée du haut : trois 🐉 puis autre chose ; tout le reste en 🪙 sans ligne complète
    const g = Array.from({ length: 20 }, (_, i) => (i % 4 === 0 ? (i < 12 ? 0 : 1) : [2, 3, 4][(i + Math.floor(i / 4)) % 3]));
    const w = dragonLines(g);
    const top = w.wins.find((x) => x.line === 0)!;
    expect(top).toMatchObject({ sym: 0, k: 3, pay: DRAGON_TABLE[0][0] });
    const held = new Array(20).fill(5);
    expect(holdTotal(held)).toEqual({ total: 100 + DRAGON_GRAND, grand: true });
    held[0] = DRAGON_DRAGON; // première colonne : 3 boules de 5, doublées
    held[1] = 0;
    expect(holdTotal(held)).toEqual({ total: 2 * 10 + 80, grand: false });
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

  it('Millionnaire : 93 % jackpots compris (exact = simulation), pièces proportionnelles à la mise', () => {
    const r = megaRtp();
    expect(r.rtp).toBeGreaterThan(0.92);
    expect(r.rtp).toBeLessThan(0.935);
    expect(r.jackpots).toBeCloseTo(0.0687, 4);
    expect(megaBonusChance(1000)).toBeCloseTo(0.01, 10);
    expect(megaBonusChance(10_000)).toBeCloseTo(0.1, 10);
    const h = { rng: 2 };
    let bonus = 0;
    let ways = 0;
    const N = 200_000;
    const seen = new Set<number>();
    for (let i = 0; i < N; i++) {
      const m = spinMega(() => next(h), 10_000);
      ways += m.ways;
      expect(m.reels.length).toBe(MW_REELS);
      for (const reel of m.reels) { expect(reel.length).toBeGreaterThanOrEqual(MW_MIN); expect(reel.length).toBeLessThanOrEqual(MW_MAX); seen.add(reel.length); }
      if (m.coins) { bonus++; expect(coinWinner(m.coins.order).pot).toBe(m.coins.pot); expect(m.coins.order.length).toBe(12); }
    }
    expect(seen.size).toBe(6);
    expect(ways / N).toBeGreaterThan(r.ways * 0.93);
    expect(ways / N).toBeLessThan(r.ways * 1.07);
    expect(bonus / N).toBeGreaterThan(0.09);
    expect(bonus / N).toBeLessThan(0.11);
  }, 30_000);

  it('Millionnaire : combinaisons = produit des hauteurs, jeu des pièces cohérent', () => {
    const reels = [[0, 1], [0, 0, 2], [0, 3, 4, 5], [1, 1], [2, 2], [3, 3]];
    expect(megaWays(reels)).toBe(2 * 3 * 4 * 2 * 2 * 2);
    const w = megaPay(reels);
    expect(w.wins).toEqual([expect.objectContaining({ sym: 0, k: 3, ways: 2 })]);
    const h = { rng: 8 };
    for (const pot of POTS) for (let i = 0; i < 50; i++) {
      const order = coinOrder(() => next(h), pot);
      expect(coinWinner(order).pot).toBe(pot);
      for (const k of POTS) expect(order.filter((x) => x === k).length).toBe(3);
    }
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
        if (m.coins?.pot === k) {
          expect(m.won).toBeCloseTo(before[k] + 10_000 * POT_RATE[k], 6);
          expect(s.casino!.pots![k]).toBe(POT_SEED[k]);
          won = true;
        } else expect(s.casino!.pots![k]).toBeCloseTo(before[k] + 10_000 * POT_RATE[k], 6);
      }
    }
    expect(won).toBe(true);
  });
});

describe('démineur dans la partie', () => {
  const open = (seed = 7) => { const s = setup(seed); bot(s).casino = { paid: CASINO_COST, earned: 0, since: 0 }; return s; };

  it('miser, retourner, encaisser : la mise part au début, le gain arrive à la fin', () => {
    let s = open();
    expect(applyAction(s, 'h', { type: 'casino', game: 'mines', move: 'start', bet: 100, mines: 0 }).error).toMatch(/bombes/);
    expect(applyAction(s, 'h', { type: 'casino', game: 'mines', move: 'start', bet: 100, mines: 25 }).error).toMatch(/bombes/);
    expect(applyAction(s, 'h', { type: 'casino', game: 'mines', move: 'reveal', tile: 0 }).error).toMatch(/Aucune partie/);
    s = applyAction(s, 'h', { type: 'casino', game: 'mines', move: 'start', bet: 100, mines: 1 }).state;
    expect(playerById(s, 'h')!.cash).toBe(49_900);
    expect(applyAction(s, 'h', { type: 'casino', game: 'mines', move: 'start', bet: 100, mines: 1 }).error).toMatch(/en cours/);
    expect(applyAction(s, 'h', { type: 'casino', game: 'mines', move: 'cashout' }).error).toMatch(/au moins une case/);
    // Une seule bombe : on retourne jusqu'à la trouver ou tout gagner.
    let lost = false;
    for (let t = 0; t < 25 && playerById(s, 'h')!.mines; t++) {
      const r = applyAction(s, 'h', { type: 'casino', game: 'mines', move: 'reveal', tile: t });
      expect(r.error).toBeUndefined();
      s = r.state;
      if (t > 0 && playerById(s, 'h')!.mines) expect(applyAction(s, 'h', { type: 'casino', game: 'mines', move: 'reveal', tile: t }).error).toMatch(/déjà/);
    }
    const p = playerById(s, 'h')!;
    expect(p.mines).toBeUndefined();
    const last = p.casinoLast!;
    expect(last.game).toBe('mines');
    lost = last.mines!.boom !== undefined;
    if (lost) {
      expect(last.ret).toBe(0);
      expect(bot(s).casino!.earned).toBeCloseTo(7, 6);
    } else expect(last.ret).toBe(100 * minesMult(1, 24));
    expect(p.cash).toBeCloseTo(49_900 + last.ret, 6);
  });

  it('encaisser après deux diamants paie le multiplicateur affiché', () => {
    for (let seed = 1; seed < 40; seed++) {
      let s = open(seed);
      s = applyAction(s, 'h', { type: 'casino', game: 'mines', move: 'start', bet: 1000, mines: 5 }).state;
      s = applyAction(s, 'h', { type: 'casino', game: 'mines', move: 'reveal', tile: 12 }).state;
      if (!playerById(s, 'h')!.mines) continue;
      s = applyAction(s, 'h', { type: 'casino', game: 'mines', move: 'reveal', tile: 3 }).state;
      if (!playerById(s, 'h')!.mines) continue;
      s = applyAction(s, 'h', { type: 'casino', game: 'mines', move: 'cashout' }).state;
      const last = playerById(s, 'h')!.casinoLast!;
      expect(last.ret).toBeCloseTo(1000 * minesMult(5, 2), 6);
      expect(last.mines!.bombs!.length).toBe(5);
      expect(last.mines!.bombs).not.toContain(12);
      return;
    }
    throw new Error('aucune partie gagnante');
  });
});
