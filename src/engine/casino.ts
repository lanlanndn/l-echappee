// Casino d'Angers : machine à sous, roulette européenne et black jack.
// Règles et probabilités réelles : l'avantage reste toujours au casino.
//  - Roulette européenne (un seul zéro) : avantage de 2,7 % sur toutes les mises.
//  - Black jack : sabot « infini » (équivalent à beaucoup de jeux), le croupier reste sur 17, black jack payé 3 pour 2,
//    double sur deux cartes (et après séparation), une seule séparation, as séparés : une carte chacun.
//    Règle européenne : le croupier ne tire sa deuxième carte qu'après les joueurs, et son black jack
//    emporte toutes les mises (doublées et séparées comprises). Avantage ≈ 0,6 % avec la stratégie de base.
//  - Machine à sous : 3 rouleaux, taux de redistribution de 92 % (calculé exactement dans les tests).

export const CASINO_COST = 10_000; // prix d'une part du casino (carte petite affaire)
export const CASINO_SHARE = 0.07; // part de chaque mise perdue reversée à chaque investisseur
export const BET_MIN = 10;
export const BET_MAX = 10_000;

export type Rand = () => number;

// ---------------------------------------------------------------- machine à sous

/** Symboles d'un rouleau et leur fréquence (les trois rouleaux sont identiques). */
export const REEL: { sym: string; w: number; name: string }[] = [
  { sym: '🍒', w: 6, name: 'cerise' },
  { sym: '🍋', w: 7, name: 'citron' },
  { sym: '🍊', w: 6, name: 'orange' },
  { sym: '🔔', w: 5, name: 'cloche' },
  { sym: '⭐', w: 4, name: 'étoile' },
  { sym: '7️⃣', w: 2, name: 'sept' },
  { sym: '💎', w: 1, name: 'diamant' },
];
const REEL_TOTAL = REEL.reduce((a, r) => a + r.w, 0);

/** Gain (en nombre de fois la mise, mise comprise) pour trois symboles identiques. */
export const SLOT_THREE: Record<string, number> = { '💎': 500, '7️⃣': 100, '⭐': 30, '🔔': 18, '🍊': 10, '🍋': 8, '🍒': 8 };
/** Deux cerises (sans la troisième) : 2 fois la mise. Une paire de n'importe quel autre symbole : mise rendue. */
export const SLOT_TWO_CHERRIES = 2;
export const SLOT_PAIR = 1;

function reelStop(rand: Rand): string {
  let x = rand() * REEL_TOTAL;
  for (const r of REEL) { if (x < r.w) return r.sym; x -= r.w; }
  return REEL[REEL.length - 1].sym;
}

/** Gain d'une combinaison, en nombre de fois la mise (0 = mise perdue). */
export function slotMult(reels: string[]): number {
  const [a, b, c] = reels;
  if (a === b && b === c) return SLOT_THREE[a];
  if (reels.filter((x) => x === '🍒').length === 2) return SLOT_TWO_CHERRIES;
  if (a === b || b === c || a === c) return SLOT_PAIR;
  return 0;
}

export function spinSlots(rand: Rand) {
  const reels = [reelStop(rand), reelStop(rand), reelStop(rand)];
  return { reels, mult: slotMult(reels) };
}

/** Taux de redistribution exact de la machine (≈ 0,92). */
export function slotRtp(): number {
  let rtp = 0;
  for (const a of REEL) for (const b of REEL) for (const c of REEL) {
    rtp += ((a.w * b.w * c.w) / REEL_TOTAL ** 3) * slotMult([a.sym, b.sym, c.sym]);
  }
  return rtp;
}

// ---------------------------------------------------------------- roulette européenne

export type RouletteBet =
  | { kind: 'number'; n: number }
  | { kind: 'red' | 'black' | 'even' | 'odd' | 'low' | 'high' }
  | { kind: 'dozen' | 'column'; n: number };

export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const rouletteColor = (n: number) => (n === 0 ? 'vert' : RED.has(n) ? 'rouge' : 'noir');

export function validRouletteBet(b: RouletteBet | undefined): b is RouletteBet {
  if (!b) return false;
  if (b.kind === 'number') return Number.isInteger(b.n) && b.n >= 0 && b.n <= 36;
  if (b.kind === 'dozen' || b.kind === 'column') return [1, 2, 3].includes(b.n);
  return ['red', 'black', 'even', 'odd', 'low', 'high'].includes(b.kind);
}

/** Gain d'une mise pour le numéro sorti, en nombre de fois la mise, mise comprise (0 = perdu). Le zéro fait perdre les chances simples. */
export function rouletteMult(b: RouletteBet, n: number): number {
  switch (b.kind) {
    case 'number': return b.n === n ? 36 : 0;
    case 'red': return RED.has(n) ? 2 : 0;
    case 'black': return n > 0 && !RED.has(n) ? 2 : 0;
    case 'even': return n > 0 && n % 2 === 0 ? 2 : 0;
    case 'odd': return n % 2 === 1 ? 2 : 0;
    case 'low': return n >= 1 && n <= 18 ? 2 : 0;
    case 'high': return n >= 19 ? 2 : 0;
    case 'dozen': return n > 0 && Math.ceil(n / 12) === b.n ? 3 : 0;
    case 'column': return n > 0 && ((n - 1) % 3) + 1 === b.n ? 3 : 0;
  }
}

export function rouletteLabel(b: RouletteBet): string {
  switch (b.kind) {
    case 'number': return `le ${b.n}`;
    case 'red': return 'rouge';
    case 'black': return 'noir';
    case 'even': return 'pair';
    case 'odd': return 'impair';
    case 'low': return 'manque (1-18)';
    case 'high': return 'passe (19-36)';
    case 'dozen': return `la ${b.n === 1 ? '1re' : `${b.n}e`} douzaine`;
    case 'column': return `la ${b.n === 1 ? '1re' : `${b.n}e`} colonne`;
  }
}

export const spinRoulette = (rand: Rand) => Math.floor(rand() * 37);

// ---------------------------------------------------------------- black jack

export type BjMove = 'deal' | 'hit' | 'stand' | 'double' | 'split';

export interface BjHand {
  cards: number[]; // 1 = as, 11 = valet, 12 = dame, 13 = roi
  bet: number;
  doubled?: boolean;
  split?: boolean; // main issue d'une séparation : 21 en deux cartes n'est pas un black jack
  done?: boolean;
  result?: 'blackjack' | 'win' | 'push' | 'lose' | 'bust';
  ret?: number; // somme rendue au joueur (mise comprise)
}

export interface BjGame {
  hands: BjHand[];
  i: number; // main en cours
  dealer: number[];
}

export const drawCard = (rand: Rand) => 1 + Math.floor(rand() * 13);
export const cardValue = (c: number) => (c === 1 ? 11 : Math.min(10, c));
export const cardLabel = (c: number) => (c === 1 ? 'A' : c === 11 ? 'V' : c === 12 ? 'D' : c === 13 ? 'R' : String(c));

export function handValue(cards: number[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) { total += cardValue(c); if (c === 1) aces++; }
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return { total, soft: aces > 0 };
}

export const isBlackjack = (h: { cards: number[]; split?: boolean }) => !h.split && h.cards.length === 2 && handValue(h.cards).total === 21;

export function canDouble(g: BjGame) {
  const h = g.hands[g.i];
  return !!h && h.cards.length === 2 && !(h.split && h.cards[0] === 1);
}

export function canSplit(g: BjGame) {
  const h = g.hands[g.i];
  return !!h && g.hands.length === 1 && h.cards.length === 2 && cardValue(h.cards[0]) === cardValue(h.cards[1]);
}

/** Nouvelle donne : deux cartes au joueur, une au croupier (il tirera la deuxième après le joueur). */
export function bjDeal(rand: Rand, bet: number): BjGame {
  const g: BjGame = { hands: [{ cards: [drawCard(rand), drawCard(rand)], bet }], i: 0, dealer: [drawCard(rand)] };
  if (isBlackjack(g.hands[0])) g.hands[0].done = true;
  return g;
}

/** Passe à la main suivante encore en jeu ; renvoie vrai quand le joueur a fini toutes ses mains. */
export function bjAdvance(rand: Rand, g: BjGame): boolean {
  while (g.i < g.hands.length && g.hands[g.i].done) g.i++;
  const h = g.hands[g.i];
  if (h && h.cards.length === 1) { // main issue d'une séparation : elle reçoit sa deuxième carte
    h.cards.push(drawCard(rand));
    if (h.cards[0] === 1 || handValue(h.cards).total === 21) h.done = true; // as séparés : une seule carte
    return bjAdvance(rand, g);
  }
  return g.i >= g.hands.length;
}

export function bjHit(rand: Rand, g: BjGame) {
  const h = g.hands[g.i];
  h.cards.push(drawCard(rand));
  const t = handValue(h.cards).total;
  if (t >= 21) h.done = true;
}

export function bjStand(g: BjGame) {
  g.hands[g.i].done = true;
}

export function bjDouble(rand: Rand, g: BjGame) {
  const h = g.hands[g.i];
  h.bet *= 2;
  h.doubled = true;
  h.cards.push(drawCard(rand));
  h.done = true;
}

export function bjSplit(g: BjGame) {
  const h = g.hands[0];
  g.hands = [{ cards: [h.cards[0]], bet: h.bet, split: true }, { cards: [h.cards[1]], bet: h.bet, split: true }];
  g.i = 0;
}

/** Le croupier joue (reste sur 17), puis chaque main est payée. Renvoie la somme rendue et les mises perdues. */
export function bjSettle(rand: Rand, g: BjGame): { ret: number; lost: number } {
  const live = g.hands.some((h) => handValue(h.cards).total <= 21);
  const natural = g.hands.length === 1 && isBlackjack(g.hands[0]);
  if (natural) g.dealer.push(drawCard(rand)); // il ne regarde que s'il a lui aussi un black jack
  else if (live) {
    g.dealer.push(drawCard(rand));
    if (!isBlackjack({ cards: g.dealer })) while (handValue(g.dealer).total < 17) g.dealer.push(drawCard(rand));
  }
  const dealerBj = isBlackjack({ cards: g.dealer });
  const d = handValue(g.dealer).total;
  let ret = 0;
  let lost = 0;
  for (const h of g.hands) {
    const t = handValue(h.cards).total;
    if (t > 21) { h.result = 'bust'; h.ret = 0; }
    else if (isBlackjack(h)) { h.result = dealerBj ? 'push' : 'blackjack'; h.ret = dealerBj ? h.bet : h.bet * 2.5; }
    else if (dealerBj) { h.result = 'lose'; h.ret = 0; }
    else if (d > 21 || t > d) { h.result = 'win'; h.ret = h.bet * 2; }
    else if (t === d) { h.result = 'push'; h.ret = h.bet; }
    else { h.result = 'lose'; h.ret = 0; }
    ret += h.ret;
    if (h.ret === 0) lost += h.bet;
  }
  g.i = g.hands.length;
  return { ret, lost };
}

/** Stratégie de base simplifiée (pour les robots). */
export function bjBotMove(g: BjGame): Exclude<BjMove, 'deal'> {
  const h = g.hands[g.i];
  const up = cardValue(g.dealer[0]);
  if (canSplit(g) && (h.cards[0] === 1 || h.cards[0] === 8)) return 'split';
  const { total, soft } = handValue(h.cards);
  if (canDouble(g) && !soft && (total === 11 || (total === 10 && up <= 9) || (total === 9 && up >= 3 && up <= 6))) return 'double';
  if (soft) return total >= 19 || (total === 18 && up <= 8) ? 'stand' : 'hit';
  if (total >= 17) return 'stand';
  if (total >= 13 && up <= 6) return 'stand';
  if (total === 12 && up >= 4 && up <= 6) return 'stand';
  return 'hit';
}
