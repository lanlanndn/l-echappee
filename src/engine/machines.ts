// Trois machines à sous « vidéo » du casino d'Angers, inspirées de vrais jeux de casino.
// Règles pures avec un `rand` injecté ; chaque lancer est résolu d'un coup (bonus compris) et l'interface le rejoue.
//  - Dragon d'Or (façon Dragon Link / Lightning Link) : 5 × 3, 243 combinaisons, boules de feu ; 6 boules ou plus
//    lancent le Hold & Spin (3 relances, remises à 3 à chaque nouvelle boule), écran plein = GRAND jackpot.
//    Taux de redistribution calculé exactement (`dragonRtp`).
//  - Avalanche Sucrée (façon Sweet Bonanza) : 6 × 5, gains dès 8 symboles identiques n'importe où, cascades,
//    4 sucettes = 10 tours gratuits avec bombes multiplicatrices, achat du bonus à 100 fois la mise. Mesuré par simulation.
//  - Millionnaire d'Angers (façon Mega Moolah) : 5 × 3, 243 combinaisons, et une roue des jackpots progressifs
//    partagés par toute la table, d'autant plus fréquente que la mise est forte. Calculé exactement (`megaRtp`).

import type { Rand } from './casino';

function pick(rand: Rand, w: readonly number[], total: number): number {
  let x = rand() * total;
  for (let i = 0; i < w.length; i++) { if (x < w[i]) return i; x -= w[i]; }
  return w.length - 1;
}
const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);
export const cents = (x: number) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- 243 combinaisons (5 rouleaux × 3 rangées)

export const COLS = 5;
export const ROWS = 3;

export interface WaysWin { sym: number; k: number; ways: number; pay: number }

/**
 * Gains « 243 combinaisons » : un symbole présent sur les k premiers rouleaux (k ≥ 3), de gauche à droite.
 * Gain = table[symbole][k − 3] × nombre de combinaisons (produit des occurrences sur chaque rouleau), en fois la mise.
 * La grille est rangée par rouleau : case = rouleau × 3 + rangée.
 */
export function waysPay(grid: readonly number[], table: readonly (readonly number[])[]): { total: number; wins: WaysWin[] } {
  const wins: WaysWin[] = [];
  let total = 0;
  for (let sym = 0; sym < table.length; sym++) {
    let ways = 1;
    let k = 0;
    for (let c = 0; c < COLS; c++) {
      let n = 0;
      for (let r = 0; r < ROWS; r++) if (grid[c * ROWS + r] === sym) n++;
      if (!n) break;
      ways *= n;
      k++;
    }
    if (k >= 3) {
      const pay = table[sym][k - 3] * ways;
      wins.push({ sym, k, ways, pay });
      total += pay;
    }
  }
  return { total: Math.round(total * 1e6) / 1e6, wins };
}

/** Cases gagnantes (pour les faire briller). */
export function waysCells(grid: readonly number[], wins: readonly WaysWin[]): Set<number> {
  const out = new Set<number>();
  for (const w of wins) for (let i = 0; i < w.k * ROWS; i++) if (grid[i] === w.sym) out.add(i);
  return out;
}

/** Espérance exacte des gains de lignes quand chaque case tire son symbole indépendamment (probabilités `p`). */
export function waysRtp(p: readonly number[], table: readonly (readonly number[])[]): number {
  let rtp = 0;
  for (let s = 0; s < table.length; s++) {
    const en = ROWS * p[s];
    const none = (1 - p[s]) ** ROWS;
    for (let k = 3; k <= COLS; k++) rtp += table[s][k - 3] * en ** k * (k < COLS ? none : 1);
  }
  return rtp;
}

// ---------------------------------------------------------------- Dragon d'Or (Hold & Spin)

export const DRAGON_SYMS = ['🐉', '🐯', '🐢', '🏮', '🧧', '🀄'];
const DRAGON_W = [3, 4, 5, 6, 7, 8];
/** Gains par combinaison, en fois la mise, pour 3, 4 et 5 rouleaux. */
export const DRAGON_TABLE = [
  [1, 3.5, 14],
  [0.7, 2, 7],
  [0.4, 1.4, 4],
  [0.25, 0.85, 2.75],
  [0.2, 0.5, 1.7],
  [0.15, 0.35, 1],
];
export const DRAGON_ORB = 0.125; // chance qu'une case montre une boule de feu
export const DRAGON_TRIGGER = 6; // boules nécessaires pour le Hold & Spin
export const DRAGON_RESPINS = 3;
export const DRAGON_RESPIN_ORB = 0.074; // pendant le Hold & Spin, chance qu'une case vide reçoive une boule à chaque relance
/** Valeur des boules (en fois la mise) et leur fréquence. 20, 50 et 200 sont les jackpots MINI, MINEUR et MAJEUR. */
export const DRAGON_ORBS: readonly [number, number][] = [[1, 30], [2, 24], [3, 16], [5, 12], [8, 8], [10, 5], [15, 3], [20, 1.4], [50, 0.45], [200, 0.06]];
export const DRAGON_JACKPOT: Record<number, string> = { 20: 'MINI', 50: 'MINEUR', 200: 'MAJEUR' };
export const DRAGON_GRAND = 1000; // écran rempli de boules
const ORB_W = DRAGON_ORBS.map((o) => o[1]);
const ORB_TOTAL = sum(ORB_W);
const DRAGON_TOTAL = sum(DRAGON_W);
export const DRAGON_CELLS = COLS * ROWS;

export interface DragonSpin {
  grid: number[]; // 15 cases : indice du symbole, ou −1 pour une boule de feu
  orbs: number[]; // valeur de la boule de chaque case (0 = pas de boule)
  ways: number; // gains de lignes, en fois la mise
  hold?: { steps: [number, number][][]; grand: boolean; total: number }; // relances : nouvelles boules [case, valeur]
  mult: number; // gain total, en fois la mise
}

const orbValue = (rand: Rand) => DRAGON_ORBS[pick(rand, ORB_W, ORB_TOTAL)][0];

export function spinDragon(rand: Rand): DragonSpin {
  const grid: number[] = [];
  const orbs: number[] = [];
  for (let i = 0; i < DRAGON_CELLS; i++) {
    if (rand() < DRAGON_ORB) { grid.push(-1); orbs.push(orbValue(rand)); } else { grid.push(pick(rand, DRAGON_W, DRAGON_TOTAL)); orbs.push(0); }
  }
  const ways = waysPay(grid, DRAGON_TABLE).total;
  const res: DragonSpin = { grid, orbs, ways, mult: ways };
  if (orbs.filter((v) => v > 0).length >= DRAGON_TRIGGER) {
    const held = orbs.slice();
    const steps: [number, number][][] = [];
    let left = DRAGON_RESPINS;
    let filled = held.filter((v) => v > 0).length;
    while (left > 0 && filled < DRAGON_CELLS) {
      const fresh: [number, number][] = [];
      for (let i = 0; i < DRAGON_CELLS; i++) if (!held[i] && rand() < DRAGON_RESPIN_ORB) { held[i] = orbValue(rand); fresh.push([i, held[i]]); }
      steps.push(fresh);
      filled += fresh.length;
      left = fresh.length ? DRAGON_RESPINS : left - 1;
    }
    const grand = filled === DRAGON_CELLS;
    const total = sum(held) + (grand ? DRAGON_GRAND : 0);
    res.hold = { steps, grand, total };
    res.mult = ways + total;
  }
  return res;
}

/** Valeurs des boules après chaque relance (pour l'affichage). */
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

const binom = (n: number, k: number) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };

/** Loi exacte du nombre final de boules du Hold & Spin, en partant de `start` boules. */
export function holdDistribution(start: number): number[] {
  // état (boules, relances restantes) → probabilité
  const out = new Array(DRAGON_CELLS + 1).fill(0);
  let cur = new Map<string, number>([[`${start},${DRAGON_RESPINS}`, 1]]);
  while (cur.size) {
    const nxt = new Map<string, number>();
    for (const [key, pr] of cur) {
      const [n, left] = key.split(',').map(Number);
      if (left === 0 || n === DRAGON_CELLS) { out[n] += pr; continue; }
      const m = DRAGON_CELLS - n;
      for (let x = 0; x <= m; x++) {
        const px = binom(m, x) * DRAGON_RESPIN_ORB ** x * (1 - DRAGON_RESPIN_ORB) ** (m - x);
        const k2 = x ? `${n + x},${DRAGON_RESPINS}` : `${n},${left - 1}`;
        nxt.set(k2, (nxt.get(k2) ?? 0) + pr * px);
      }
    }
    cur = nxt;
  }
  return out;
}

/** Taux de redistribution exact du Dragon d'Or et la fréquence du Hold & Spin. */
export function dragonRtp(): { rtp: number; ways: number; hold: number; trigger: number } {
  const p = DRAGON_W.map((w) => ((1 - DRAGON_ORB) * w) / DRAGON_TOTAL);
  const ways = waysRtp(p, DRAGON_TABLE);
  const meanOrb = DRAGON_ORBS.reduce((a, [v, w]) => a + v * w, 0) / ORB_TOTAL;
  let hold = 0;
  let trigger = 0;
  for (let n = DRAGON_TRIGGER; n <= DRAGON_CELLS; n++) {
    const pn = binom(DRAGON_CELLS, n) * DRAGON_ORB ** n * (1 - DRAGON_ORB) ** (DRAGON_CELLS - n);
    trigger += pn;
    const dist = holdDistribution(n);
    let e = 0;
    dist.forEach((q, k) => { e += q * (k * meanOrb + (k === DRAGON_CELLS ? DRAGON_GRAND : 0)); });
    hold += pn * e;
  }
  return { rtp: ways + hold, ways, hold, trigger };
}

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

// ---------------------------------------------------------------- Millionnaire d'Angers (jackpots progressifs)

export const MEGA_SYMS = ['🦁', '🐘', '🦒', '🦓', '🐒', '🦜'];
const MEGA_W = [3, 4, 5, 6, 7, 8];
const MEGA_TOTAL = sum(MEGA_W);
export const MEGA_TABLE = [
  [0.9, 3.5, 14],
  [0.6, 1.8, 7],
  [0.35, 1.1, 3.6],
  [0.22, 0.7, 2.3],
  [0.16, 0.45, 1.4],
  [0.11, 0.28, 0.9],
];
export type Pot = 'mini' | 'minor' | 'major' | 'mega';
export const POTS: Pot[] = ['mini', 'minor', 'major', 'mega'];
export const POT_LABEL: Record<Pot, string> = { mini: 'MINI', minor: 'MINEUR', major: 'MAJEUR', mega: 'MÉGA' };
/** Montant de départ de chaque jackpot (remis par le casino après chaque gain). */
export const POT_SEED: Record<Pot, number> = { mini: 500, minor: 2_500, major: 20_000, mega: 100_000 };
/** Part de chaque mise versée à chaque jackpot. */
export const POT_RATE: Record<Pot, number> = { mini: 0.005, minor: 0.005, major: 0.01, mega: 0.02 };
/** Chance de la roue par euro misé : 1 % pour 1 000 € misés. */
export const MEGA_WHEEL_PER_EURO = 1 / 100_000;
/** Probabilité de chaque jackpot une fois la roue lancée. */
export const POT_ODDS: Record<Pot, number> = { mini: 0.74, minor: 0.2, major: 0.05, mega: 0.01 };
/** La roue affichée : 16 secteurs (1 MÉGA, 2 MAJEUR, 4 MINEUR, 9 MINI), le MÉGA entre deux MAJEUR. */
export const WHEEL: Pot[] = ['mega', 'mini', 'minor', 'mini', 'mini', 'minor', 'mini', 'major', 'mini', 'minor', 'mini', 'mini', 'minor', 'mini', 'mini', 'major'];

export interface MegaSpin {
  grid: number[];
  ways: number; // gains de lignes, en fois la mise
  wheel?: { seg: number; pot: Pot }; // roue des jackpots (le montant est réglé par le moteur, avec le pot de la table)
}

export const megaWheelChance = (bet: number) => Math.min(1, bet * MEGA_WHEEL_PER_EURO);

export function spinMega(rand: Rand, bet: number): MegaSpin {
  const grid: number[] = [];
  for (let i = 0; i < DRAGON_CELLS; i++) grid.push(pick(rand, MEGA_W, MEGA_TOTAL));
  const res: MegaSpin = { grid, ways: waysPay(grid, MEGA_TABLE).total };
  if (rand() < megaWheelChance(bet)) {
    const pot = POTS[pick(rand, POTS.map((k) => POT_ODDS[k]), 1)];
    const segs = WHEEL.map((k, i) => [k, i] as const).filter(([k]) => k === pot);
    res.wheel = { pot, seg: segs[Math.floor(rand() * segs.length)][1] };
  }
  return res;
}

/**
 * Taux de redistribution du Millionnaire : lignes (exact) + jackpots. En régime établi, chaque jackpot rend
 * ce qu'on y verse (`POT_RATE`) plus son montant de départ chaque fois qu'il tombe.
 */
export function megaRtp(): { rtp: number; ways: number; jackpots: number; meanPot: Record<Pot, number> } {
  const ways = waysRtp(MEGA_W.map((w) => w / MEGA_TOTAL), MEGA_TABLE);
  let jackpots = 0;
  const meanPot = {} as Record<Pot, number>;
  for (const k of POTS) {
    const perEuro = MEGA_WHEEL_PER_EURO * POT_ODDS[k];
    jackpots += POT_RATE[k] + perEuro * POT_SEED[k];
    meanPot[k] = POT_SEED[k] + POT_RATE[k] / perEuro;
  }
  return { rtp: ways + jackpots, ways, jackpots, meanPot };
}
