// Trois machines à sous « vidéo » du casino d'Angers, inspirées de vrais jeux de casino, chacune avec sa mécanique.
// Règles pures avec un `rand` injecté ; chaque lancer est résolu d'un coup (bonus compris) et l'interface le rejoue.
//  - Dragon d'Or (façon Dragon Link) : 5 × 4, 40 lignes fixes, boules de feu ; 6 boules ou plus lancent le
//    Hold & Spin (3 relances, remises à 3 à chaque nouvelle boule). Pendant les relances, un dragon peut se poser :
//    il double toutes les boules de sa colonne. Boules BRONZE / ARGENT / OR, écran plein = GRAND.
//    Lignes calculées exactement, Hold & Spin mesuré par simulation (`dragonRtp`).
//  - Avalanche Sucrée (façon Sweet Bonanza) : 6 × 5, gains dès 8 symboles identiques n'importe où, cascades,
//    4 sucettes = 10 tours gratuits avec bombes multiplicatrices, achat du bonus à 100 fois la mise. Mesuré par simulation.
//  - Millionnaire d'Angers (façon Mega Moolah + Megaways) : 6 rouleaux de 2 à 7 symboles, jusqu'à 117 649 combinaisons,
//    et le jeu des pièces : 12 pièces à retourner, les 3 premières identiques donnent l'un des quatre jackpots
//    progressifs partagés par toute la table, d'autant plus souvent que la mise est forte. Calculé exactement (`megaRtp`).

import type { Rand } from './casino';

function pick(rand: Rand, w: readonly number[], total: number): number {
  let x = rand() * total;
  for (let i = 0; i < w.length; i++) { if (x < w[i]) return i; x -= w[i]; }
  return w.length - 1;
}
const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);
export const cents = (x: number) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- Dragon d'Or (40 lignes, Hold & Spin)

export const DG_COLS = 5;
export const DG_ROWS = 4;
export const DRAGON_CELLS = DG_COLS * DG_ROWS; // case = rouleau × 4 + rangée

/** Les 40 lignes fixes : une rangée par rouleau, sans sauter de rangée d'un rouleau à l'autre, les plus droites d'abord. */
export const DRAGON_LINES: readonly (readonly number[])[] = (() => {
  const all: number[][] = [];
  const walk = (path: number[]) => {
    if (path.length === DG_COLS) { all.push(path); return; }
    for (const d of [0, -1, 1]) { const r = path[path.length - 1] + d; if (r >= 0 && r < DG_ROWS) walk([...path, r]); }
  };
  for (let r = 0; r < DG_ROWS; r++) walk([r]);
  const key = (l: number[]) => {
    let moves = 0;
    let turns = 0;
    for (let i = 1; i < l.length; i++) {
      moves += Math.abs(l[i] - l[i - 1]);
      if (i > 1 && l[i] - l[i - 1] !== l[i - 1] - l[i - 2]) turns++;
    }
    return moves * 100 + turns;
  };
  return all.sort((a, b) => key(a) - key(b) || a.join('').localeCompare(b.join(''))).slice(0, 40);
})();

export const DRAGON_SYMS = ['🐉', '🐯', '🐢', '🏮', '🧧', '🀄', '🪙'];
const DRAGON_W = [2, 3, 4, 5, 6, 7, 8];
const DRAGON_TOTAL = sum(DRAGON_W);
/** Gain d'une ligne, en fois la mise totale, pour 3, 4 et 5 symboles alignés depuis la gauche. */
export const DRAGON_TABLE = [
  [2, 10, 50],
  [1.25, 5, 25],
  [0.8, 3, 15],
  [0.6, 2, 8],
  [0.4, 1.6, 5],
  [0.35, 1.2, 4],
  [0.2, 0.6, 2],
];
export const DRAGON_ORB = 0.09; // chance qu'une case montre une boule de feu
export const DRAGON_TRIGGER = 6; // boules nécessaires pour le Hold & Spin
export const DRAGON_RESPINS = 3;
export const DRAGON_RESPIN_ORB = 0.06; // pendant le Hold & Spin, chance qu'une case vide reçoive quelque chose à chaque relance
export const DRAGON_DOUBLER = 0.08; // part de ces arrivées qui sont des dragons (doublent les boules de leur colonne)
/** Valeur des boules (en fois la mise) et leur fréquence. 20, 50 et 200 sont les boules BRONZE, ARGENT et OR. */
export const DRAGON_ORBS: readonly [number, number][] = [[1, 30], [2, 24], [3, 16], [5, 12], [8, 8], [10, 5], [15, 3], [20, 1.4], [50, 0.45], [200, 0.06]];
export const DRAGON_JACKPOT: Record<number, string> = { 20: 'BRONZE', 50: 'ARGENT', 200: 'OR' };
export const DRAGON_GRAND = 2000; // les 20 cases remplies
export const DRAGON_DRAGON = -1; // valeur d'une case occupée par un dragon pendant le Hold & Spin
const ORB_W = DRAGON_ORBS.map((o) => o[1]);
const ORB_TOTAL = sum(ORB_W);

export interface LineWin { line: number; sym: number; k: number; pay: number }

export interface DragonSpin {
  grid: number[]; // 20 cases : indice du symbole, ou −1 pour une boule de feu
  orbs: number[]; // valeur de la boule de chaque case (0 = pas de boule)
  ways: number; // gains de lignes, en fois la mise
  hold?: { steps: [number, number][][]; grand: boolean; total: number }; // relances : arrivées [case, valeur] (−1 = dragon)
  mult: number; // gain total, en fois la mise
}

/** Gains des 40 lignes : le symbole de la première case, aligné sur au moins 3 rouleaux consécutifs depuis la gauche. */
export function dragonLines(grid: readonly number[]): { total: number; wins: LineWin[] } {
  const wins: LineWin[] = [];
  let total = 0;
  DRAGON_LINES.forEach((line, li) => {
    const sym = grid[line[0]];
    if (sym < 0) return;
    let k = 1;
    while (k < DG_COLS && grid[k * DG_ROWS + line[k]] === sym) k++;
    if (k >= 3) { const pay = DRAGON_TABLE[sym][k - 3]; wins.push({ line: li, sym, k, pay }); total += pay; }
  });
  return { total: Math.round(total * 1e6) / 1e6, wins };
}

/** Cases des lignes gagnantes (pour les faire briller). */
export function lineCells(wins: readonly LineWin[]): Set<number> {
  const out = new Set<number>();
  for (const w of wins) for (let c = 0; c < w.k; c++) out.add(c * DG_ROWS + DRAGON_LINES[w.line][c]);
  return out;
}

const orbValue = (rand: Rand) => DRAGON_ORBS[pick(rand, ORB_W, ORB_TOTAL)][0];

/** Paiement final du Hold & Spin : chaque dragon double les boules de sa colonne ; écran plein = GRAND en plus. */
export function holdTotal(held: readonly number[]): { total: number; grand: boolean } {
  let total = 0;
  for (let c = 0; c < DG_COLS; c++) {
    let col = 0;
    let x = 1;
    for (let r = 0; r < DG_ROWS; r++) { const v = held[c * DG_ROWS + r]; if (v === DRAGON_DRAGON) x *= 2; else col += v; }
    total += col * x;
  }
  const grand = held.every((v) => v !== 0);
  return { total: total + (grand ? DRAGON_GRAND : 0), grand };
}

export function spinDragon(rand: Rand): DragonSpin {
  const grid: number[] = [];
  const orbs: number[] = [];
  for (let i = 0; i < DRAGON_CELLS; i++) {
    if (rand() < DRAGON_ORB) { grid.push(-1); orbs.push(orbValue(rand)); } else { grid.push(pick(rand, DRAGON_W, DRAGON_TOTAL)); orbs.push(0); }
  }
  const ways = dragonLines(grid).total;
  const res: DragonSpin = { grid, orbs, ways, mult: ways };
  if (orbs.filter((v) => v > 0).length >= DRAGON_TRIGGER) {
    const held = orbs.slice();
    const steps: [number, number][][] = [];
    let left = DRAGON_RESPINS;
    let filled = held.filter((v) => v !== 0).length;
    while (left > 0 && filled < DRAGON_CELLS) {
      const fresh: [number, number][] = [];
      for (let i = 0; i < DRAGON_CELLS; i++) {
        if (held[i] || rand() >= DRAGON_RESPIN_ORB) continue;
        held[i] = rand() < DRAGON_DOUBLER ? DRAGON_DRAGON : orbValue(rand);
        fresh.push([i, held[i]]);
      }
      steps.push(fresh);
      filled += fresh.length;
      left = fresh.length ? DRAGON_RESPINS : left - 1;
    }
    const { total, grand } = holdTotal(held);
    res.hold = { steps, grand, total };
    res.mult = ways + total;
  }
  return res;
}

/** Contenu des cases après chaque relance (pour l'affichage). */
export function dragonFrames(d: DragonSpin): number[][] {
  const frames = [d.orbs.slice()];
  for (const st of d.hold?.steps ?? []) {
    const f = frames[frames.length - 1].slice();
    for (const [i, v] of st) f[i] = v;
    frames.push(f);
  }
  return frames;
}

/** Relances restantes après chaque relance (3 au départ). */
export function dragonLeft(d: DragonSpin): number[] {
  const out = [DRAGON_RESPINS];
  for (const st of d.hold?.steps ?? []) out.push(st.length ? DRAGON_RESPINS : out[out.length - 1] - 1);
  return out;
}

/** Espérance exacte des gains de lignes, en fois la mise. */
export function dragonLinesRtp(): number {
  let rtp = 0;
  DRAGON_W.forEach((w, s) => {
    const q = ((1 - DRAGON_ORB) * w) / DRAGON_TOTAL;
    for (let k = 3; k <= DG_COLS; k++) rtp += DRAGON_TABLE[s][k - 3] * q ** k * (k < DG_COLS ? 1 - q : 1);
  });
  return rtp * DRAGON_LINES.length;
}

/** Taux de redistribution du Dragon d'Or : lignes (exact) + Hold & Spin (simulé sur `n` déclenchements). */
export function dragonRtp(rand: Rand, n = 200_000): { rtp: number; ways: number; hold: number; trigger: number; grand: number } {
  const ways = dragonLinesRtp();
  let trigger = 0;
  for (let k = DRAGON_TRIGGER; k <= DRAGON_CELLS; k++) trigger += binom(DRAGON_CELLS, k) * DRAGON_ORB ** k * (1 - DRAGON_ORB) ** (DRAGON_CELLS - k);
  // Nombre de boules au départ, sachant qu'il y en a au moins 6.
  const start: number[] = [];
  for (let k = DRAGON_TRIGGER; k <= DRAGON_CELLS; k++) start.push(binom(DRAGON_CELLS, k) * DRAGON_ORB ** k * (1 - DRAGON_ORB) ** (DRAGON_CELLS - k));
  const startTotal = sum(start);
  let pay = 0;
  let grands = 0;
  for (let t = 0; t < n; t++) {
    const k0 = DRAGON_TRIGGER + pick(rand, start, startTotal);
    const held = new Array(DRAGON_CELLS).fill(0);
    const cells = [...held.keys()];
    for (let j = 0; j < k0; j++) { const x = j + Math.floor(rand() * (DRAGON_CELLS - j)); [cells[j], cells[x]] = [cells[x], cells[j]]; held[cells[j]] = orbValue(rand); }
    let left = DRAGON_RESPINS;
    while (left > 0 && held.some((v) => v === 0)) {
      let any = false;
      for (let i = 0; i < DRAGON_CELLS; i++) if (!held[i] && rand() < DRAGON_RESPIN_ORB) { held[i] = rand() < DRAGON_DOUBLER ? DRAGON_DRAGON : orbValue(rand); any = true; }
      left = any ? DRAGON_RESPINS : left - 1;
    }
    const h = holdTotal(held);
    pay += h.total;
    if (h.grand) grands++;
  }
  const hold = (trigger * pay) / n;
  return { rtp: ways + hold, ways, hold, trigger, grand: (trigger * grands) / n };
}

const binom = (n: number, k: number) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };

// ---------------------------------------------------------------- Avalanche Sucrée (cascades)

export const BZ_COLS = 6;
export const BZ_ROWS = 5;
export const BZ_CELLS = BZ_COLS * BZ_ROWS;
/** Symboles ordinaires, du plus cher au moins cher (codés 'a' à 'h' dans la grille). */
export const BZ_SYMS = ['🍬', '🧁', '🍩', '🍪', '🍇', '🍉', '🍎', '🍌'];
export const BZ_SCATTER = '🍭'; // codée 's'
/** Gains en fois la mise pour 8-9, 10-11 et 12 symboles ou plus. */
export const BZ_TABLE = [
  [10, 25, 50],
  [2.5, 10, 25],
  [2, 5, 15],
  [1.5, 2, 12],
  [1, 1.5, 10],
  [0.8, 1.2, 8],
  [0.5, 1, 5],
  [0.25, 0.75, 2],
];
const BZ_W = [1, 1.3, 1.6, 2, 2.3, 2.6, 3, 3.4];
const BZ_SCAT_W = 0.29;
/** Bombes multiplicatrices des tours gratuits (codées 'A', 'B'…) et leur fréquence. */
export const BZ_BOMBS: readonly [number, number][] = [[2, 30], [3, 22], [4, 15], [5, 12], [6, 8], [8, 6], [10, 4], [12, 2], [15, 1.4], [20, 0.9], [25, 0.5], [50, 0.15], [100, 0.05]];
const BZ_BOMB_CHANCE = 0.03; // chance qu'une case des tours gratuits soit une bombe
const BOMB_W = BZ_BOMBS.map((b) => b[1]);
const BOMB_TOTAL = sum(BOMB_W);
export const BZ_SCATTER_PAY: Record<number, number> = { 4: 3, 5: 5, 6: 100 };
export const BZ_FREE = 10; // tours gratuits pour 4 sucettes
export const BZ_RETRIGGER = 5; // tours de plus pour 3 sucettes pendant les tours gratuits
export const BZ_FREE_MAX = 50;
export const BZ_BUY = 100; // prix de l'achat du bonus, en fois la mise
export const BZ_CAP = 5000; // gain maximal, en fois la mise
const BZ_ALL_W = [...BZ_W, BZ_SCAT_W];
const BZ_ALL_TOTAL = sum(BZ_ALL_W);

export interface BonanzaRound { steps: string[]; win: number; mult: number } // grilles après chaque cascade, gain (avant multiplicateur), multiplicateur total des tours gratuits
export interface BonanzaSpin {
  base?: BonanzaRound; // absent quand le bonus est acheté
  scat: number; // sucettes du lancer de base
  scatPay: number;
  free?: BonanzaRound[];
  bought?: boolean;
  capped?: boolean;
  mult: number; // gain total, en fois la mise
}

export const isBomb = (ch: string) => ch >= 'A' && ch <= 'Z';
export const bombValue = (ch: string) => BZ_BOMBS[ch.charCodeAt(0) - 65][0];
const symIndex = (ch: string) => ch.charCodeAt(0) - 97; // 'a' → 0

function bzCell(rand: Rand, free: boolean): string {
  if (free && rand() < BZ_BOMB_CHANCE) return String.fromCharCode(65 + pick(rand, BOMB_W, BOMB_TOTAL));
  const i = pick(rand, BZ_ALL_W, BZ_ALL_TOTAL);
  return i === BZ_W.length ? 's' : String.fromCharCode(97 + i);
}

/** Symboles gagnants d'une grille (8 ou plus) et leur gain, en fois la mise. */
export function bonanzaWins(grid: string): { win: number; syms: Set<string> } {
  const count: Record<string, number> = {};
  for (const ch of grid) count[ch] = (count[ch] ?? 0) + 1;
  let win = 0;
  const syms = new Set<string>();
  for (const [ch, n] of Object.entries(count)) {
    if (ch < 'a' || ch > 'h' || n < 8) continue;
    win += BZ_TABLE[symIndex(ch)][n >= 12 ? 2 : n >= 10 ? 1 : 0];
    syms.add(ch);
  }
  return { win, syms };
}

/** Cascade : les symboles gagnants disparaissent, le reste tombe, de nouveaux symboles arrivent par le haut. */
function tumble(grid: string, syms: Set<string>, rand: Rand, free: boolean): string {
  let out = '';
  for (let c = 0; c < BZ_COLS; c++) {
    const keep = [...grid.slice(c * BZ_ROWS, (c + 1) * BZ_ROWS)].filter((ch) => !syms.has(ch));
    const fresh: string[] = [];
    while (fresh.length + keep.length < BZ_ROWS) fresh.push(bzCell(rand, free));
    out += fresh.join('') + keep.join('');
  }
  return out;
}

function bzRound(rand: Rand, free: boolean, acc = 0): BonanzaRound {
  let g = '';
  for (let i = 0; i < BZ_CELLS; i++) g += bzCell(rand, free);
  const steps = [g];
  let win = 0;
  for (;;) {
    const w = bonanzaWins(g);
    if (!w.win) break;
    win += w.win;
    g = tumble(g, w.syms, rand, free);
    steps.push(g);
  }
  // Tours gratuits : les bombes d'un tour gagnant s'ajoutent au multiplicateur total, gardé jusqu'à la fin du bonus.
  let mult = acc;
  if (free && win > 0) for (const ch of g) if (isBomb(ch)) mult += bombValue(ch);
  return { steps, win: Math.round(win * 1e6) / 1e6, mult };
}

export const roundPay = (r: BonanzaRound) => r.win * Math.max(1, r.mult);
export const scatters = (g: string) => [...g].filter((ch) => ch === 's').length;

function freeSpins(rand: Rand): BonanzaRound[] {
  const out: BonanzaRound[] = [];
  let spins = BZ_FREE;
  while (out.length < spins) {
    const r = bzRound(rand, true, out.length ? out[out.length - 1].mult : 0);
    out.push(r);
    if (scatters(r.steps[r.steps.length - 1]) >= 3) spins = Math.min(BZ_FREE_MAX, spins + BZ_RETRIGGER);
  }
  return out;
}

/** Un lancer (ou l'achat du bonus : 10 tours gratuits directs, pour 100 fois la mise). */
export function spinBonanza(rand: Rand, buy = false): BonanzaSpin {
  const res: BonanzaSpin = { scat: 0, scatPay: 0, mult: 0 };
  let total = 0;
  if (buy) {
    res.bought = true;
    res.free = freeSpins(rand);
  } else {
    const base = bzRound(rand, false);
    res.base = base;
    res.scat = scatters(base.steps[base.steps.length - 1]);
    res.scatPay = BZ_SCATTER_PAY[Math.min(6, res.scat)] ?? 0;
    total += base.win + res.scatPay;
    if (res.scat >= 4) res.free = freeSpins(rand);
  }
  for (const r of res.free ?? []) total += roundPay(r);
  if (total > BZ_CAP) { total = BZ_CAP; res.capped = true; }
  res.mult = Math.round(total * 1e6) / 1e6;
  return res;
}

// ---------------------------------------------------------------- Millionnaire d'Angers (Megaways + jeu des pièces)

export const MW_REELS = 6;
export const MW_MIN = 2;
export const MW_MAX = 7;
/** Hauteur de chaque rouleau (2 à 7 symboles) et sa fréquence. */
const MW_HEIGHT_W = [1, 1, 1, 1, 1, 1];
const MW_HEIGHT_TOTAL = sum(MW_HEIGHT_W);
export const MEGA_SYMS = ['🦁', '🐘', '🦏', '🦒', '🦓', '🐆', '🦜', '🐒'];
const MEGA_W = [2, 3, 4, 5, 6, 7, 8, 9];
const MEGA_TOTAL = sum(MEGA_W);
/** Gain par combinaison, en fois la mise, pour 3, 4, 5 et 6 rouleaux. */
export const MEGA_TABLE = [
  [0.5, 1.2, 3.5, 12],
  [0.25, 0.6, 1.75, 6],
  [0.15, 0.35, 1, 3],
  [0.1, 0.25, 0.6, 1.75],
  [0.09, 0.2, 0.35, 1.2],
  [0.06, 0.12, 0.25, 0.7],
  [0.04, 0.1, 0.2, 0.5],
  [0.04, 0.07, 0.14, 0.35],
];
export const MEGA_MAX_WAYS = MW_MAX ** MW_REELS;

export type Pot = 'mini' | 'minor' | 'major' | 'mega';
export const POTS: Pot[] = ['mini', 'minor', 'major', 'mega'];
export const POT_LABEL: Record<Pot, string> = { mini: 'MINI', minor: 'MINEUR', major: 'MAJEUR', mega: 'MÉGA' };
/** Montant de départ de chaque jackpot (remis par le casino après chaque gain). */
export const POT_SEED: Record<Pot, number> = { mini: 500, minor: 2_500, major: 20_000, mega: 100_000 };
/** Part de chaque mise versée à chaque jackpot. */
export const POT_RATE: Record<Pot, number> = { mini: 0.005, minor: 0.005, major: 0.01, mega: 0.02 };
/** Chance du jeu des pièces par euro misé : 1 % pour 1 000 € misés. */
export const MEGA_BONUS_PER_EURO = 1 / 100_000;
/** Probabilité de chaque jackpot une fois le jeu des pièces lancé. */
export const POT_ODDS: Record<Pot, number> = { mini: 0.74, minor: 0.2, major: 0.05, mega: 0.01 };
export const COINS = 12; // 3 pièces de chaque jackpot

export interface MegaWin { sym: number; k: number; ways: number; pay: number }

export interface MegaSpin {
  reels: number[][]; // symboles de chaque rouleau, de haut en bas (2 à 7)
  ways: number; // gains, en fois la mise
  coins?: { pot: Pot; order: Pot[] }; // jeu des pièces : les 12 pièces dans l'ordre où on les retourne (le montant est réglé par le moteur)
}

/** Gains « Megaways » : un symbole présent sur les k premiers rouleaux (k ≥ 3) ; gain = table × produit des occurrences. */
export function megaPay(reels: readonly (readonly number[])[]): { total: number; wins: MegaWin[] } {
  const wins: MegaWin[] = [];
  let total = 0;
  for (let sym = 0; sym < MEGA_TABLE.length; sym++) {
    let ways = 1;
    let k = 0;
    for (const reel of reels) {
      const n = reel.filter((x) => x === sym).length;
      if (!n) break;
      ways *= n;
      k++;
    }
    if (k >= 3) { const pay = MEGA_TABLE[sym][k - 3] * ways; wins.push({ sym, k, ways, pay }); total += pay; }
  }
  return { total: Math.round(total * 1e6) / 1e6, wins };
}

/** Cases gagnantes, notées rouleau × 7 + rangée. */
export function megaCells(reels: readonly (readonly number[])[], wins: readonly MegaWin[]): Set<number> {
  const out = new Set<number>();
  for (const w of wins) for (let c = 0; c < w.k; c++) reels[c].forEach((x, r) => { if (x === w.sym) out.add(c * MW_MAX + r); });
  return out;
}

export const megaWays = (reels: readonly (readonly number[])[]) => reels.reduce((a, r) => a * r.length, 1);
export const megaBonusChance = (bet: number) => Math.min(1, bet * MEGA_BONUS_PER_EURO);

/** Ordre des 12 pièces, tiré au hasard parmi ceux où `pot` est le premier jackpot à réunir 3 pièces. */
export function coinOrder(rand: Rand, pot: Pot): Pot[] {
  for (let t = 0; t < 1000; t++) {
    const coins = POTS.flatMap((k) => [k, k, k]);
    for (let i = coins.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [coins[i], coins[j]] = [coins[j], coins[i]]; }
    if (coinWinner(coins).pot === pot) return coins;
  }
  const others = POTS.filter((k) => k !== pot);
  return [pot, pot, pot, ...others.flatMap((k) => [k, k, k])];
}

/** Premier jackpot à réunir 3 pièces, et le nombre de pièces retournées à ce moment-là. */
export function coinWinner(order: readonly Pot[]): { pot: Pot; at: number } {
  const n: Partial<Record<Pot, number>> = {};
  for (let i = 0; i < order.length; i++) if ((n[order[i]] = (n[order[i]] ?? 0) + 1) === 3) return { pot: order[i], at: i + 1 };
  return { pot: order[0], at: order.length };
}

export function spinMega(rand: Rand, bet: number): MegaSpin {
  const reels: number[][] = [];
  for (let c = 0; c < MW_REELS; c++) {
    const h = MW_MIN + pick(rand, MW_HEIGHT_W, MW_HEIGHT_TOTAL);
    reels.push(Array.from({ length: h }, () => pick(rand, MEGA_W, MEGA_TOTAL)));
  }
  const res: MegaSpin = { reels, ways: megaPay(reels).total };
  if (rand() < megaBonusChance(bet)) {
    const pot = POTS[pick(rand, POTS.map((k) => POT_ODDS[k]), 1)];
    res.coins = { pot, order: coinOrder(rand, pot) };
  }
  return res;
}

/** Espérance exacte des gains de rouleaux, en fois la mise (les cases sont tirées indépendamment). */
export function megaWaysRtp(): number {
  let rtp = 0;
  const heights = MW_HEIGHT_W.map((_, i) => MW_MIN + i);
  const eh = heights.reduce((a, h, i) => a + h * MW_HEIGHT_W[i], 0) / MW_HEIGHT_TOTAL;
  MEGA_W.forEach((w, s) => {
    const p = w / MEGA_TOTAL;
    const en = eh * p; // occurrences moyennes du symbole sur un rouleau
    const none = heights.reduce((a, h, i) => a + (1 - p) ** h * MW_HEIGHT_W[i], 0) / MW_HEIGHT_TOTAL;
    for (let k = 3; k <= MW_REELS; k++) rtp += MEGA_TABLE[s][k - 3] * en ** k * (k < MW_REELS ? none : 1);
  });
  return rtp;
}

/**
 * Taux de redistribution du Millionnaire : rouleaux (exact) + jackpots. En régime établi, chaque jackpot rend
 * ce qu'on y verse (`POT_RATE`) plus son montant de départ chaque fois qu'il tombe.
 */
export function megaRtp(): { rtp: number; ways: number; jackpots: number; meanPot: Record<Pot, number> } {
  const ways = megaWaysRtp();
  let jackpots = 0;
  const meanPot = {} as Record<Pot, number>;
  for (const k of POTS) {
    const perEuro = MEGA_BONUS_PER_EURO * POT_ODDS[k];
    jackpots += POT_RATE[k] + perEuro * POT_SEED[k];
    meanPot[k] = POT_SEED[k] + POT_RATE[k] / perEuro;
  }
  return { rtp: ways + jackpots, ways, jackpots, meanPot };
}
