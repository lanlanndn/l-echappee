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
