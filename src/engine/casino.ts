// Casino d'Angers : démineur, roulette européenne et black jack (les machines vidéo sont dans machines.ts).
// Règles et probabilités réelles : l'avantage reste toujours au casino.
//  - Roulette européenne (un seul zéro) : avantage de 2,7 % sur toutes les mises.
//  - Black jack : sabot « infini » (équivalent à beaucoup de jeux), le croupier reste sur 17, black jack payé 3 pour 2,
//    double sur deux cartes (et après séparation), une seule séparation, as séparés : une carte chacun.
//    Règle européenne : le croupier ne tire sa deuxième carte qu'après les joueurs, et son black jack
//    emporte toutes les mises (doublées et séparées comprises). Avantage ≈ 0,6 % avec la stratégie de base.
//  - Démineur : 25 cases, de 1 à 24 bombes ; chaque diamant fait monter le multiplicateur, on encaisse quand on veut.
//    Redistribution de 96 % exactement, quelle que soit la stratégie.

export const CASINO_COST = 10_000; // prix d'une part du casino (carte petite affaire)
export const CASINO_SHARE = 0.07; // part de chaque mise perdue reversée à chaque investisseur
export const BET_MIN = 10;
export const BET_MAX = 10_000;

export type Rand = () => number;

// ---------------------------------------------------------------- démineur (diamants et bombes)

export const MINES_CELLS = 25; // grille de 5 × 5
export const MINES_MIN = 1;
export const MINES_MAX = 24;
export const MINES_RTP = 0.96; // avantage du casino : 4 %, quelle que soit la façon de jouer
export const MINES_CAP = 5000; // gain maximal, en fois la mise

export type MinesMove = 'start' | 'reveal' | 'cashout';

/**
 * Partie de démineur en cours. Les bombes ne sont pas placées à l'avance : chaque case retournée cache une bombe avec
 * la probabilité bombes / cases encore cachées, ce qui revient exactement au même qu'un placement au départ et ne laisse
 * aucune information secrète dans l'état envoyé aux invités. À la fin, les autres bombes sont posées pour l'affichage.
 */
export interface MinesGame {
  bet: number;
  mines: number;
  picks: number[]; // diamants trouvés, dans l'ordre
  boom?: number; // case de la bombe qui a fait perdre
  bombs?: number[]; // fin de partie : où étaient les bombes
  mult?: number; // fin de partie : multiplicateur encaissé (0 si perdu)
}

/** Multiplicateur après `safe` diamants avec `mines` bombes : 96 % divisés par la chance d'en arriver là, arrondi au centime inférieur. */
export function minesMult(mines: number, safe: number): number {
  if (safe <= 0) return 1;
  let p = 1;
  for (let i = 0; i < safe; i++) p *= (MINES_CELLS - mines - i) / (MINES_CELLS - i);
  return Math.min(MINES_CAP, Math.floor((MINES_RTP / p) * 100 + 1e-9) / 100);
}

/** La partie s'arrête d'elle-même : plus aucun diamant à trouver, ou gain maximal atteint. */
export const minesDone = (g: MinesGame) => g.picks.length >= MINES_CELLS - g.mines || minesMult(g.mines, g.picks.length) >= MINES_CAP;

/** Retourne une case : vrai si c'est un diamant. */
export function minesReveal(rand: Rand, g: MinesGame, tile: number): boolean {
  if (rand() < g.mines / (MINES_CELLS - g.picks.length)) { g.boom = tile; return false; }
  g.picks.push(tile);
  return true;
}

/** Fin de partie : pose les bombes restantes au hasard parmi les cases cachées, pour les montrer. */
export function minesFinish(rand: Rand, g: MinesGame) {
  const hidden = [...Array(MINES_CELLS).keys()].filter((i) => !g.picks.includes(i) && i !== g.boom);
  const bombs = g.boom === undefined ? [] : [g.boom];
  while (bombs.length < g.mines && hidden.length) bombs.push(hidden.splice(Math.floor(rand() * hidden.length), 1)[0]);
  g.bombs = bombs.sort((x, y) => x - y);
  g.mult = g.boom === undefined ? minesMult(g.mines, g.picks.length) : 0;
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
