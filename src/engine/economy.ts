// Conjoncture : un cycle commun à tous les joueurs, qui pilote taux, cours, immobilier et chômage.

import type { EcoPhase, Economy } from './types';
import type { RngHolder } from './rng';
import { gauss, int, next } from './rng';
import { INSTRUMENTS, instrument, type Instrument } from './data/instruments';

export const PHASES: Record<EcoPhase, {
  label: string; icon: string; next: EcoPhase; drift: number; fear: number; re: number; rate: number; livret: number; inflation: number;
  ecb: number; oil: number; risk: number; conso: number; hint: string; text: string;
}> = {
  expansion: { fear: 0.85, label: 'Expansion', icon: '☀️', next: 'surchauffe', drift: 0.012, re: 0.004, rate: 0.034, livret: 0.017, inflation: 0.02,
    ecb: 0.0225, oil: 0, risk: 0.002, conso: 0.003,
    hint: 'Les prix s\'envolent, la BCE s\'inquiète de l\'inflation…', text: 'L\'économie tourne bien : la bourse monte, l\'emploi est solide.' },
  surchauffe: { fear: 1.1, label: 'Surchauffe', icon: '🔥', next: 'recession', drift: 0.003, re: 0.005, rate: 0.042, livret: 0.025, inflation: 0.05,
    ecb: 0.035, oil: 0.25, risk: -0.003, conso: 0,
    hint: 'Les commandes industrielles ralentissent, la courbe des taux s\'inverse…', text: 'Inflation forte, taux en hausse : l\'argent qui dort perd de la valeur.' },
  recession: { fear: 1.5, label: 'Récession', icon: '🌧️', next: 'reprise', drift: -0.025, re: -0.006, rate: 0.038, livret: 0.02, inflation: 0.01,
    ecb: 0.02, oil: -0.2, risk: -0.006, conso: -0.006,
    hint: 'Les banques centrales baissent leurs taux, l\'espoir revient…', text: 'Bourse en baisse, chômage plus long, immobilier qui recule. L\'or et les obligations servent d\'abri.' },
  reprise: { fear: 1.15, label: 'Reprise', icon: '🌱', next: 'expansion', drift: 0.02, re: 0.001, rate: 0.029, livret: 0.015, inflation: 0.015,
    ecb: 0.0125, oil: -0.05, risk: 0.006, conso: 0.003,
    hint: 'Les embauches repartent, la confiance revient…', text: 'Taux bas et bourse qui rebondit : le moment d\'investir.' },
};

/** Transitions plus rares que le cycle habituel : on ne peut pas apprendre la conjoncture par cœur. */
const ALT: Partial<Record<EcoPhase, { to: EcoPhase; p: number; hint: string; text: string }>> = {
  surchauffe: { to: 'expansion', p: 0.25, hint: 'L\'inflation reflue sans casse, la BCE évoque un atterrissage en douceur…',
    text: 'Atterrissage en douceur : l\'inflation retombe sans récession.' },
  reprise: { to: 'recession', p: 0.15, hint: 'Les commandes rechutent, la reprise s\'essouffle…',
    text: 'Fausse reprise : l\'économie replonge.' },
};

/** Écart entre le crédit immobilier et les taux longs (emprunts d'État à 10 ans). */
const SPREAD = 0.009;
/** Volatilité commune du marché, par mois. */
const MARKET_VOL = 0.04;
/** Mois entre deux réunions de la BCE (deux tours). */
const ECB_EVERY = 6;

export type Factor = 'conjoncture' | 'marche' | 'taux' | 'energie' | 'risque' | 'conso' | 'propre' | 'cartes';
const FACTOR_LABEL: Record<Factor, string> = {
  conjoncture: 'conjoncture', marche: 'humeur du marché', taux: 'taux', energie: 'prix de l\'énergie',
  risque: 'appétit pour le risque', conso: 'consommation mondiale', propre: 'nouvelles du titre', cartes: 'cartes',
};

const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const pts = (x: number) => `${x >= 0 ? '+' : '−'}${(Math.abs(x) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} pt`;
const pct = (x: number) => `${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`;
/** Variation en pourcentage à partir d'un rendement logarithmique. */
export const move = (x: number) => { const v = Math.round((Math.exp(x) - 1) * 100); return `${v >= 0 ? '+' : '−'}${Math.abs(v)} %`; };
const short = (i: Instrument) => i.name.replace(/ \(.*\)$/, '');

export function initEconomy(h: RngHolder): Economy {
  const phase: EcoPhase = 'expansion';
  const cfg = PHASES[phase];
  const e: Economy = {
    phase,
    monthsInPhase: 0,
    phaseLength: int(h, 15, 30),
    hint: null,
    mortgageRate: cfg.rate,
    livretRate: cfg.livret,
    inflation: cfg.inflation,
    reIndex: 1,
    prices: Object.fromEntries(INSTRUMENTS.filter((i) => !i.ipo).map((i) => [i.symbol, i.price])),
    dividends: Object.fromEntries(INSTRUMENTS.map((i) => [i.symbol, i.dividend])),
    cpi: 1,
    fear: cfg.fear,
    trend: {},
  };
  ensureFactors(e);
  e.ecbIn = 3;
  return e;
}

/** Crée les facteurs absents (anciennes sauvegardes) et cote les titres ajoutés depuis (or, obligations). */
export function ensureFactors(e: Economy) {
  const cfg = PHASES[e.phase];
  e.next ??= cfg.next;
  e.mdrift ??= cfg.drift;
  e.ecb ??= cfg.ecb;
  e.ecbIn ??= 3;
  e.lt ??= Math.max(0.002, e.mortgageRate - SPREAD);
  e.oil ??= 0;
  e.risk ??= 0;
  e.conso ??= 0;
  e.after ??= {};
  e.acc ??= {};
  e.accEco ??= { lt: 0, oil: 0, notes: [] };
  e.trend ??= {};
  for (const i of INSTRUMENTS) {
    if (!i.ipo && e.prices[i.symbol] === undefined) e.prices[i.symbol] = r2(basePrice(e, i.symbol));
    if (e.dividends[i.symbol] === undefined) e.dividends[i.symbol] = i.dividend * (e.cpi ?? 1);
  }
}

/** Fourchette habituelle d'un titre, qui suit l'inflation (sauf les obligations). */
export const rangeOf = (e: Economy, sym: string): [number, number] => {
  const inst = instrument(sym);
  const k = inst.fixedRange ? 1 : e.cpi ?? 1;
  return [inst.range[0] * k, inst.range[1] * k];
};

/** Cours de référence d'un titre (cours de départ indexé sur l'inflation). */
export const basePrice = (e: Economy, sym: string) => instrument(sym).price * (instrument(sym).fixedRange ? 1 : e.cpi ?? 1);

/** Choc de peur sur le marché (krach, faillite…) : la volatilité monte puis retombe en quelques mois. */
export function scare(e: Economy, amount: number) {
  e.fear = Math.min(3, (e.fear ?? 1) + amount);
}

/** Taux longs visés, tendance, rotation des secteurs… : la bourse anticipe la phase suivante dès les indicateurs avancés. */
function outlook(e: Economy) {
  const cur = PHASES[e.phase], nx = PHASES[e.next ?? cur.next];
  const w = e.hint ? clamp((e.monthsInPhase - (e.phaseLength - 6) + 1) / 6, 0, 1) * 0.6 : 0;
  const mix = (a: number, b: number) => a + (b - a) * w;
  return {
    drift: mix(cur.drift, nx.drift),
    lt: mix(cur.rate, nx.rate) - SPREAD,
    oil: mix(cur.oil, nx.oil),
    risk: mix(cur.risk, nx.risk),
    conso: mix(cur.conso, nx.conso),
    tilt: (i: Instrument) => mix(i.tilt?.[e.phase] ?? 0, i.tilt?.[e.next ?? cur.next] ?? 0),
  };
}

function hintOf(e: Economy) {
  const alt = ALT[e.phase];
  return alt && alt.to === e.next ? alt.hint : PHASES[e.phase].hint;
}

/**
 * Fait avancer l'économie d'un mois. Renvoie les messages à afficher dans le journal.
 * `noise` : part de la variance mensuelle jouée ici (le reste l'a été entre deux joueurs, voir `marketSession`).
 */
export function stepEconomy(e: Economy, h: RngHolder, noise = 1): string[] {
  ensureFactors(e);
  const out: string[] = [];
  let cfg = PHASES[e.phase];
  e.monthsInPhase++;
  if (e.monthsInPhase === e.phaseLength - 6) {
    e.hint = hintOf(e);
    out.push(`📰 Indicateurs avancés : ${e.hint}`);
  }
  if (e.monthsInPhase >= e.phaseLength) {
    const alt = ALT[e.phase];
    const soft = alt?.to === e.next;
    e.phase = e.next!;
    cfg = PHASES[e.phase];
    e.monthsInPhase = 0;
    e.phaseLength = int(h, 15, 30);
    e.hint = null;
    const nAlt = ALT[e.phase];
    e.next = nAlt && next(h) < nAlt.p ? nAlt.to : cfg.next;
    out.push(`${cfg.icon} Nouvelle phase économique : ${cfg.label}. ${soft ? `${alt!.text} ` : ''}${cfg.text}`);
  }
  const o = outlook(e);
  const k = Math.sqrt(noise);
  const fear = e.fear ?? 1;

  // Taux longs : ils glissent vers le niveau de la phase (anticipée), avec du bruit et les surprises de la BCE.
  const ltBefore = e.lt!;
  let lt = ltBefore + 0.12 * (o.lt - ltBefore) + 0.001 * Math.sqrt(fear) * k * gauss(h);
  e.ecbIn = (e.ecbIn ?? 3) - 1;
  if (e.ecbIn <= 0) {
    e.ecbIn = ECB_EVERY;
    const gap = cfg.ecb - e.ecb!;
    const expected = clamp(Math.round(gap / 0.0025) * 0.0025, -0.005, 0.005);
    const surprise = next(h) < 0.25 ? (next(h) < 0.5 ? -0.0025 : 0.0025) : 0;
    const decided = Math.max(-e.ecb!, expected + surprise);
    e.ecb = r4(e.ecb! + decided);
    lt += 0.6 * surprise;
    const what = (x: number) => (Math.abs(x) < 1e-6 ? 'un statu quo' : x > 0 ? `une hausse de ${pts(x).slice(1)}` : `une baisse de ${pts(x).slice(1)}`);
    const head = Math.abs(decided) < 1e-6 ? `🏦 BCE : taux directeur inchangé à ${pct(e.ecb)}.` : `🏦 BCE : ${decided > 0 ? 'hausse' : 'baisse'} de ${pts(decided).slice(1)} du taux directeur, à ${pct(e.ecb)}.`;
    out.push(surprise
      ? `${head} Surprise : les marchés attendaient ${what(expected)}. Les taux longs ${surprise > 0 ? 'bondissent : banques en hausse, obligations, SCPI et valeurs de croissance en baisse' : 'reculent : obligations, SCPI et valeurs de croissance en hausse, banques en baisse'}.`
      : `${head} Décision attendue : les marchés l'avaient déjà intégrée.`);
    e.accEco!.notes.push(`BCE ${Math.abs(decided) < 1e-6 ? 'inchangée' : pts(decided)}${surprise ? ' (surprise)' : ''}`);
  }
  e.lt = r4(clamp(lt, 0.002, 0.08) * 10) / 10;
  const dlt = e.lt - ltBefore;
  e.accEco!.lt += dlt;
  e.mortgageRate = r4(clamp(e.mortgageRate + (e.lt + SPREAD - e.mortgageRate) * 0.3, 0.01, 0.07));
  e.livretRate = cfg.livret;
  e.inflation = cfg.inflation;
  // L'immobilier suit la conjoncture et recule quand les taux montent (les acheteurs empruntent moins).
  e.reIndex = r4(e.reIndex * (1 + cfg.re + gauss(h) * 0.003) * Math.exp(-3 * dlt));

  // Énergie, appétit pour le risque et consommation : des facteurs qui durent plusieurs mois.
  const dOil = 0.15 * (o.oil - e.oil!) + 0.055 * Math.sqrt(fear) * k * gauss(h);
  e.oil = r4(e.oil! + dOil);
  e.accEco!.oil += dOil;
  e.risk = r4(0.5 * e.risk! + o.risk + 0.03 * fear * k * gauss(h));
  e.conso = r4(0.5 * e.conso! + o.conso + 0.025 * k * gauss(h));
  e.mdrift = r4(e.mdrift! + 0.35 * (o.drift - e.mdrift!)) || 0;

  e.cpi = r4((e.cpi ?? 1) * (1 + cfg.inflation / 12));
  stepPrices(e, h, o, out, dlt, dOil, k);
  return out;
}

function addAcc(e: Economy, sym: string, f: Factor, x: number) {
  if (!x) return;
  const a = ((e.acc ??= {})[sym] ??= {});
  a[f] = (a[f] ?? 0) + x;
}

/**
 * Cours du mois, en rendements logarithmiques, somme de :
 * conjoncture (tendance × bêta + rotation des secteurs) + humeur du marché (choc commun × bêta, à l'envers pour les refuges)
 * + taux + énergie + appétit pour le risque + consommation + nouvelles propres au titre + suite des cartes.
 */
function stepPrices(e: Economy, h: RngHolder, o: ReturnType<typeof outlook>, out: string[], dlt: number, dOil: number, k: number) {
  const cfg = PHASES[e.phase];
  const fear = e.fear ?? 1;
  const trend = e.trend!;
  const zm = gauss(h);
  let crash = 0;
  // Rare krach collectif (≈ une fois tous les 5 ans), plus probable quand le marché a déjà peur.
  if (next(h) < 0.015 * fear) {
    crash = -(0.08 + next(h) * 0.1);
    out.push(`📉 Séance noire : les marchés mondiaux décrochent de ${Math.round(-crash * 100)} %, l'or et les obligations d'État servent de refuge.`);
  }
  const noiseM = fear * MARKET_VOL * k * zm;
  const shock = noiseM + crash;

  for (const inst of INSTRUMENTS) {
    const sym = inst.symbol;
    const p = e.prices[sym];
    if (p === undefined) continue;
    const [lo, hi] = rangeOf(e, sym);
    const L = inst.load ?? {};
    const c: Partial<Record<Factor, number>> = {
      taux: (L.r ?? 0) * dlt,
      energie: (L.e ?? 0) * dOil,
      risque: (L.x ?? 0) * e.risk!,
      conso: (L.c ?? 0) * e.conso!,
    };
    // Suite des nouvelles des cartes : la moitié de ce qui reste chaque mois.
    const rest = e.after?.[sym];
    if (rest) {
      const take = Math.abs(rest) < 0.01 ? rest : rest * 0.5;
      c.cartes = take;
      if (rest - take === 0) delete e.after![sym]; else e.after![sym] = rest - take;
    }
    if (inst.kind === 'scpi') {
      // Immobilier papier : très lent, suit l'inflation, recule quand les taux montent.
      c.conjoncture = inst.beta * e.mdrift! + (cfg.inflation / 12) * 0.5;
      c.propre = inst.vol * k * gauss(h);
      const r = Object.values(c).reduce((a, b) => a + (b ?? 0), 0);
      const np = clamp(p * Math.exp(r), lo * 0.94, hi * 1.05);
      for (const [f, v] of Object.entries(c)) addAcc(e, sym, f as Factor, v ?? 0);
      e.prices[sym] = r2(np);
      continue;
    }
    c.conjoncture = inst.beta * e.mdrift! + o.tilt(inst) + (sym === 'OR' ? cfg.inflation / 12 : 0);
    // Valeur refuge : elle part un peu à l'inverse du marché au quotidien, et franchement à l'inverse pendant les krachs.
    c.marche = inst.beta * shock - (inst.haven ?? 0) * (0.5 * noiseM + crash);
    const young = e.young?.[sym];
    // Jeune titre : volatilité décuplée qui retombe en quelques mois (×4 au début, ≈ ×1,5 après 6 mois).
    const boost = young ? 1 + 3 * Math.exp(-young.age / 4) : 1;
    let own = fear * boost * inst.vol * k * gauss(h) + (inst.momentum ?? 0) * (trend[sym] ?? 0);
    // Hors de la fourchette habituelle : rappel en proportion de l'écart, et une bulle trop gonflée finit par éclater.
    // Pas pendant les premiers mois d'un jeune titre : il cherche encore son prix.
    const dev = p > hi ? Math.log(p / hi) : p < lo ? Math.log(p / lo) : 0;
    if (!young || young.age > 8) {
      // Les valeurs refuges (or, obligations) n'éclatent pas : elles reviennent plus vite vers leur fourchette.
      own -= (inst.haven ? 0.35 : 0.2) * dev;
      if (!inst.haven && dev > 0 && next(h) < Math.min(0.4, dev * 0.7)) {
        own -= 0.25 + next(h) * 0.3;
        out.push(`💥 ${inst.name} : la bulle éclate, le cours dégringole.`);
      }
    }
    if (inst.jump && next(h) < inst.jump.p * boost) own += inst.jump.size * (next(h) < 0.5 ? -1 : 1) * (0.6 + next(h) * 0.8);
    if (young) {
      // La tendance du premier mois se prolonge en s'essoufflant, puis le titre se stabilise.
      own += young.dir * 0.22 * Math.exp(-young.age / 3);
      young.age++;
      if (young.age >= 15) {
        delete e.young![sym];
        out.push(`⚖️ ${inst.name} se stabilise : après ses premiers mois agités, le titre bouge comme une action de croissance ordinaire.`);
      }
    }
    c.propre = own;
    if (e.ipo === sym) {
      // Premier mois de cotation : une chance sur deux de s'envoler ou de chuter, puis des mois très agités dans le même sens.
      const up = next(h) < 0.5;
      const mult = up ? 1.5 + next(h) * 0.9 : 0.4 + next(h) * 0.25;
      for (const f of Object.keys(c)) delete c[f as Factor];
      c.propre = Math.log(mult);
      e.ipo = undefined;
      e.young = { ...e.young, [sym]: { age: 1, dir: up ? 1 : -1 } };
      out.push(up
        ? `🚀 ${inst.name} : premier mois de cotation triomphal, le cours est multiplié par ${mult.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}. Les prochains mois s'annoncent très agités.`
        : `💥 ${inst.name} : l'introduction en bourse tourne mal, le cours perd ${Math.round((1 - mult) * 100)} %. Les prochains mois s'annoncent très agités.`);
    }
    const r = Object.values(c).reduce((a, b) => a + (b ?? 0), 0);
    for (const [f, v] of Object.entries(c)) addAcc(e, sym, f as Factor, v ?? 0);
    trend[sym] = clamp(r - inst.beta * e.mdrift!, -0.3, 0.3);
    e.prices[sym] = Math.max(0.5, r2(p * Math.exp(r)));
  }

  // Dividendes : ils reviennent peu à peu vers leur niveau normal, indexé sur l'inflation (demi-vie ≈ 2 ans).
  // Le coupon des obligations suit les taux longs.
  for (const inst of INSTRUMENTS) {
    if (!inst.dividend || e.dividends[inst.symbol] === undefined) continue;
    if (inst.symbol === 'OBLIG') {
      const base = ((e.prices.OBLIG ?? inst.price) * e.lt!) / 12;
      e.dividends.OBLIG = r4(e.dividends.OBLIG + (base - e.dividends.OBLIG) * 0.1);
      continue;
    }
    const base = inst.dividend * (e.cpi ?? 1);
    e.dividends[inst.symbol] = r4(e.dividends[inst.symbol] + (base - e.dividends[inst.symbol]) * 0.03);
  }

  // La peur retombe vers le niveau de la phase ; les fortes baisses et les krachs la ravivent.
  let f = cfg.fear + (fear - cfg.fear) * 0.7;
  if (zm < -1) f += 0.35 * (-zm - 1);
  if (crash) f += 0.8;
  e.fear = Math.round(clamp(f, 0.6, 3) * 1000) / 1000;
}

/**
 * Séance entre deux joueurs : les cours bougent un peu (bruit du marché et des facteurs, sans tendance),
 * pour que la bourse vive pendant tout le tour. `frac` : part de la variance d'un mois jouée ici.
 */
export function marketSession(e: Economy, h: RngHolder, frac: number) {
  ensureFactors(e);
  const k = Math.sqrt(frac);
  const fear = e.fear ?? 1;
  const shock = fear * MARKET_VOL * k * gauss(h);
  const dlt = 0.001 * Math.sqrt(fear) * k * gauss(h);
  const dOil = 0.055 * Math.sqrt(fear) * k * gauss(h);
  const dRisk = 0.03 * fear * k * gauss(h);
  const dConso = 0.025 * k * gauss(h);
  e.lt = r4(clamp(e.lt! + dlt, 0.002, 0.08) * 10) / 10;
  e.oil = r4(e.oil! + dOil);
  e.risk = r4(e.risk! + dRisk);
  e.conso = r4(e.conso! + dConso);
  e.accEco!.lt += dlt;
  e.accEco!.oil += dOil;
  for (const inst of INSTRUMENTS) {
    const sym = inst.symbol;
    const p = e.prices[sym];
    if (p === undefined || e.ipo === sym) continue;
    const L = inst.load ?? {};
    const young = e.young?.[sym];
    const boost = young ? 1 + 3 * Math.exp(-young.age / 4) : 1;
    const c: Partial<Record<Factor, number>> = {
      taux: (L.r ?? 0) * dlt, energie: (L.e ?? 0) * dOil, risque: (L.x ?? 0) * dRisk, conso: (L.c ?? 0) * dConso,
      marche: inst.kind === 'scpi' ? 0 : inst.beta * shock - (inst.haven ?? 0) * 0.5 * shock,
      propre: (inst.kind === 'scpi' ? 1 : fear * boost) * inst.vol * k * gauss(h),
    };
    const r = Object.values(c).reduce((a, b) => a + (b ?? 0), 0);
    for (const [f, v] of Object.entries(c)) addAcc(e, sym, f as Factor, v ?? 0);
    const [lo, hi] = rangeOf(e, sym);
    const np = p * Math.exp(r);
    e.prices[sym] = Math.max(0.5, r2(inst.kind === 'scpi' ? clamp(np, lo * 0.94, hi * 1.05) : np));
  }
  (e.intra ??= []).push({ ...e.prices });
}

// ---------------------------------------------------------------- nouvelles des cartes

/** Titres liés : part de la nouvelle d'un titre qui se répercute sur les autres (négatif : en sens inverse). */
const CONTAGION: Record<string, Record<string, number>> = {
  BANQ: { MONDE: 0.12, LUXE: 0.05, SCPI: 0.04, OR: -0.1, OBLIG: -0.03 },
  ENERG: { LUXE: -0.1, MONDE: 0.04 },
  LUXE: { MONDE: 0.08 },
  BIOV: { NOVA: 0.15, MONDE: 0.02 },
  NOVA: { BIOV: 0.1, CRYPTO: 0.1, MONDE: 0.02 },
  CRYPTO: { NOVA: 0.08, BIOV: 0.04, OR: -0.05 },
  MONDE: { LUXE: 0.8, BANQ: 1, ENERG: 0.5, BIOV: 1, CRYPTO: 1.2, NOVA: 1, OR: -0.3, OBLIG: -0.1 },
};

/** Applique un rendement logarithmique à un titre coté (sans effet s'il n'est pas coté). */
function nudge(e: Economy, sym: string, x: number, f: Factor = 'cartes') {
  const p = e.prices[sym];
  if (p === undefined || !x) return;
  e.prices[sym] = Math.max(0.5, r2(p * Math.exp(x)));
  addAcc(e, sym, f, x);
}

export interface StockShock { before: number; after: number; damped: boolean; rest: number }

/**
 * Nouvelle sur un titre (carte) : l'essentiel tout de suite, la suite sur les mois suivants, et les titres liés suivent.
 * Une baisse frappe moins fort un titre déjà très en dessous de sa fourchette habituelle.
 */
export function shockStock(e: Economy, sym: string, mult: number, spread = true): StockShock | null {
  ensureFactors(e);
  const before = e.prices[sym];
  if (before === undefined) return null;
  let x = Math.log(mult);
  let damped = false;
  const lo = rangeOf(e, sym)[0];
  if (x < 0 && before < lo) {
    x *= Math.max(0.3, Math.exp(2 * Math.log(before / lo)));
    damped = true;
  }
  const now = spread ? x * (x > 0 ? 0.7 : 0.85) : x;
  const rest = x - now;
  nudge(e, sym, now);
  if (rest) e.after![sym] = (e.after![sym] ?? 0) + rest;
  for (const [other, kx] of Object.entries(CONTAGION[sym] ?? {})) nudge(e, other, x * kx);
  return { before, after: e.prices[sym], damped, rest };
}

/** Krach ou euphorie sur toutes les actions : la SCPI ne bouge pas, l'or et les obligations partent en sens inverse. */
export function shockMarket(e: Economy, mult: number, crypto: number) {
  ensureFactors(e);
  for (const sym of Object.keys(e.prices)) {
    if (sym === 'SCPI') continue;
    const m = sym === 'CRYPTO' ? crypto : sym === 'OR' ? (mult < 1 ? 1.06 : 0.97) : sym === 'OBLIG' ? (mult < 1 ? 1.02 : 0.99) : mult;
    nudge(e, sym, Math.log(m));
  }
}

/** Les plus forts mouvements, en clair : « Énergéa +15 %, Maison Orsel −5 % ». */
function describe(e: Economy, before: Record<string, number>, n = 4) {
  return INSTRUMENTS.filter((i) => before[i.symbol] !== undefined && e.prices[i.symbol] !== undefined)
    .map((i) => ({ i, x: Math.log(e.prices[i.symbol] / before[i.symbol]) }))
    .filter((m) => Math.abs(m.x) >= 0.01)
    .sort((a, b) => Math.abs(b.x) - Math.abs(a.x))
    .slice(0, n)
    .map((m) => `${short(m.i)} ${move(m.x)}`)
    .join(', ');
}

/** Choc de taux (BCE, inflation surprise) : crédit, taux longs, immobilier et cours bougent ensemble. Renvoie les effets en bourse. */
export function shockRate(e: Economy, delta: number, ecb = true): string {
  ensureFactors(e);
  const before = { ...e.prices };
  e.mortgageRate = r4(clamp(e.mortgageRate + delta, 0.01, 0.07));
  e.lt = r4(clamp(e.lt! + delta, 0.002, 0.08));
  if (ecb) e.ecb = r4(Math.max(0, e.ecb! + Math.sign(delta) * 0.0025));
  e.accEco!.lt += delta;
  e.reIndex = r4(e.reIndex * Math.exp(-3 * delta));
  for (const inst of INSTRUMENTS) nudge(e, inst.symbol, (inst.load?.r ?? 0) * delta, 'taux');
  return describe(e, before);
}

/** Carte qui touche un facteur entier (choc pétrolier, crise bancaire…). Renvoie les effets en bourse. */
export function shockFactor(e: Economy, fx: { moves: Record<string, number>; rate?: number; oil?: number; fear?: number }): string {
  ensureFactors(e);
  const before = { ...e.prices };
  if (fx.rate) shockRate(e, fx.rate, false);
  if (fx.oil) { e.oil = r4(e.oil! + fx.oil); e.accEco!.oil += fx.oil; }
  if (fx.fear) scare(e, fx.fear);
  for (const [sym, m] of Object.entries(fx.moves)) nudge(e, sym, Math.log(m));
  return describe(e, before);
}

// ---------------------------------------------------------------- pourquoi ça bouge

/** Bilan du tour : ce qui a fait bouger les taux, l'énergie et les cours. Remet les compteurs à zéro. */
export function explainRound(e: Economy): string | null {
  ensureFactors(e);
  const head: string[] = [];
  const { lt, oil, notes } = e.accEco!;
  if (notes.length) head.push(notes.join(', '));
  if (Math.abs(lt) >= 0.0005) head.push(`taux longs ${pts(lt)} (à ${pct(e.lt!)})`);
  if (Math.abs(oil) >= 0.03) head.push(`énergie ${move(oil)}`);
  const movers = INSTRUMENTS.filter((i) => e.acc![i.symbol]).map((i) => {
    const a = e.acc![i.symbol];
    const total = Object.values(a).reduce((x, y) => x + y, 0);
    const [f] = Object.entries(a).sort((x, y) => y[1] * Math.sign(total) - x[1] * Math.sign(total))[0];
    return { i, total, why: FACTOR_LABEL[f as Factor] };
  }).filter((m) => Math.abs(Math.exp(m.total) - 1) >= 0.02);
  const up = movers.filter((m) => m.total > 0).sort((a, b) => b.total - a.total).slice(0, 2);
  const down = movers.filter((m) => m.total < 0).sort((a, b) => a.total - b.total).slice(0, 2);
  const list = (ms: typeof movers) => ms.map((m) => `${short(m.i)} ${move(m.total)} (surtout ${m.why})`).join(', ');
  e.acc = {};
  e.accEco = { lt: 0, oil: 0, notes: [] };
  if (!head.length && !up.length && !down.length) { e.why = undefined; return null; }
  const parts = [
    head.length ? head.join(' · ') : '',
    up.length ? `en hausse : ${list(up)}` : '',
    down.length ? `en baisse : ${list(down)}` : '',
  ].filter(Boolean);
  e.why = parts.join(' ; ');
  return `🔎 Pourquoi ça bouge : ${e.why}.`;
}
