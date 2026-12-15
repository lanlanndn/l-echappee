// Conjoncture : un cycle commun à tous les joueurs, qui pilote taux, cours, immobilier et chômage.

import type { EcoPhase, Economy } from './types';
import type { RngHolder } from './rng';
import { gauss, int, next } from './rng';
import { INSTRUMENTS, instrument } from './data/instruments';

export const PHASES: Record<EcoPhase, {
  label: string; icon: string; next: EcoPhase; drift: number; fear: number; re: number; rate: number; livret: number; inflation: number;
  hint: string; text: string;
}> = {
  expansion: { fear: 0.85, label: 'Expansion', icon: '☀️', next: 'surchauffe', drift: 0.012, re: 0.004, rate: 0.034, livret: 0.017, inflation: 0.02,
    hint: 'Les prix s\'envolent, la BCE s\'inquiète de l\'inflation…', text: 'L\'économie tourne bien : la bourse monte, l\'emploi est solide.' },
  surchauffe: { fear: 1.1, label: 'Surchauffe', icon: '🔥', next: 'recession', drift: 0.003, re: 0.005, rate: 0.042, livret: 0.025, inflation: 0.05,
    hint: 'Les commandes industrielles ralentissent, la courbe des taux s\'inverse…', text: 'Inflation forte, taux en hausse : l\'argent qui dort perd de la valeur.' },
  recession: { fear: 1.5, label: 'Récession', icon: '🌧️', next: 'reprise', drift: -0.025, re: -0.006, rate: 0.038, livret: 0.02, inflation: 0.01,
    hint: 'Les banques centrales baissent leurs taux, l\'espoir revient…', text: 'Bourse en baisse, chômage plus long, immobilier qui recule.' },
  reprise: { fear: 1.15, label: 'Reprise', icon: '🌱', next: 'expansion', drift: 0.02, re: 0.001, rate: 0.029, livret: 0.015, inflation: 0.015,
    hint: 'Les embauches repartent, la confiance revient…', text: 'Taux bas et bourse qui rebondit : le moment d\'investir.' },
};

export function initEconomy(h: RngHolder): Economy {
  const phase: EcoPhase = 'expansion';
  const cfg = PHASES[phase];
  return {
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
}

/** Fait avancer l'économie d'un mois. Renvoie les messages à afficher dans le journal. */
export function stepEconomy(e: Economy, h: RngHolder): string[] {
  const out: string[] = [];
  let cfg = PHASES[e.phase];
  e.monthsInPhase++;
  if (e.monthsInPhase === e.phaseLength - 6) {
    e.hint = cfg.hint;
    out.push(`📰 Indicateurs avancés : ${cfg.hint}`);
  }
  if (e.monthsInPhase >= e.phaseLength) {
    e.phase = cfg.next;
    cfg = PHASES[e.phase];
    e.monthsInPhase = 0;
    e.phaseLength = int(h, 15, 30);
    e.hint = null;
    out.push(`${cfg.icon} Nouvelle phase économique : ${cfg.label}. ${cfg.text}`);
  }
  // Les taux convergent progressivement vers la cible de la phase.
  e.mortgageRate = Math.round((e.mortgageRate + (cfg.rate - e.mortgageRate) * 0.15) * 10000) / 10000;
  e.livretRate = cfg.livret;
  e.inflation = cfg.inflation;
  e.reIndex = Math.round(e.reIndex * (1 + cfg.re + gauss(h) * 0.003) * 10000) / 10000;

  e.cpi = Math.round((e.cpi ?? 1) * (1 + cfg.inflation / 12) * 10000) / 10000;
  stepPrices(e, h, cfg, out);
  return out;
}

/** Volatilité commune du marché, par mois. */
const MARKET_VOL = 0.04;

/** Fourchette habituelle d'un titre, qui suit l'inflation. */
export const rangeOf = (e: Economy, sym: string): [number, number] => {
  const r = instrument(sym).range;
  const k = e.cpi ?? 1;
  return [r[0] * k, r[1] * k];
};

/** Cours de référence d'un titre (cours de départ indexé sur l'inflation). */
export const basePrice = (e: Economy, sym: string) => instrument(sym).price * (e.cpi ?? 1);

/** Choc de peur sur le marché (krach, faillite…) : la volatilité monte puis retombe en quelques mois. */
export function scare(e: Economy, amount: number) {
  e.fear = Math.min(3, (e.fear ?? 1) + amount);
}

/**
 * Cours du mois, en rendements logarithmiques :
 * conjoncture × bêta + marché commun × bêta + bruit propre + élan du mois précédent + nouvelles soudaines.
 * La volatilité du marché (« peur ») grimpe après les baisses et les krachs, plus forte en récession, puis retombe.
 */
function stepPrices(e: Economy, h: RngHolder, cfg: (typeof PHASES)[EcoPhase], out: string[]) {
  const fear = e.fear ?? 1;
  const trend = (e.trend ??= {});
  const zm = gauss(h);
  let crash = 0;
  // Rare krach collectif (≈ une fois tous les 5 ans), plus probable quand le marché a déjà peur.
  if (next(h) < 0.015 * fear) {
    crash = -(0.08 + next(h) * 0.1);
    out.push(`📉 Séance noire : les marchés mondiaux décrochent de ${Math.round(-crash * 100)} % en quelques jours.`);
  }
  const market = cfg.drift + fear * MARKET_VOL * zm + crash;

  for (const inst of INSTRUMENTS) {
    const sym = inst.symbol;
    const p = e.prices[sym];
    if (p === undefined) continue;
    const [lo, hi] = rangeOf(e, sym);
    if (inst.kind === 'scpi') {
      // Immobilier papier : très lent, suit l'inflation.
      const np = p * Math.exp(inst.beta * cfg.drift + inst.vol * gauss(h) + (cfg.inflation / 12) * 0.5);
      e.prices[sym] = Math.round(Math.min(Math.max(np, lo * 0.94), hi * 1.05) * 100) / 100;
      continue;
    }
    const young = e.young?.[sym];
    // Jeune titre : volatilité décuplée qui retombe en quelques mois (×4 au début, ≈ ×1,5 après 6 mois).
    const boost = young ? 1 + 3 * Math.exp(-young.age / 4) : 1;
    let r = inst.beta * market + fear * boost * inst.vol * gauss(h) + (inst.momentum ?? 0) * (trend[sym] ?? 0);
    // Hors de la fourchette habituelle : rappel en proportion de l'écart, et une bulle trop gonflée finit par éclater.
    // Pas pendant les premiers mois d'un jeune titre : il cherche encore son prix.
    const dev = p > hi ? Math.log(p / hi) : p < lo ? Math.log(p / lo) : 0;
    if (!young || young.age > 8) {
      r -= 0.2 * dev;
      if (dev > 0 && next(h) < Math.min(0.4, dev * 0.7)) {
        r -= 0.25 + next(h) * 0.3;
        out.push(`💥 ${inst.name} : la bulle éclate, le cours dégringole.`);
      }
    }
    if (inst.jump && next(h) < inst.jump.p * boost) r += inst.jump.size * (next(h) < 0.5 ? -1 : 1) * (0.6 + next(h) * 0.8);
    if (young) {
      // La tendance du premier mois se prolonge en s'essoufflant, puis le titre se stabilise.
      r += young.dir * 0.22 * Math.exp(-young.age / 3);
      young.age++;
      if (young.age >= 15) {
        delete e.young![sym];
        out.push(`⚖️ ${inst.name} se stabilise : après ses premiers mois agités, le titre bouge comme une action de croissance ordinaire.`);
      }
    }
    if (e.ipo === sym) {
      // Premier mois de cotation : une chance sur deux de s'envoler ou de chuter, puis des mois très agités dans le même sens.
      const up = next(h) < 0.5;
      const mult = up ? 1.5 + next(h) * 0.9 : 0.4 + next(h) * 0.25;
      r = Math.log(mult);
      e.ipo = undefined;
      e.young = { ...e.young, [sym]: { age: 1, dir: up ? 1 : -1 } };
      out.push(up
        ? `🚀 ${inst.name} : premier mois de cotation triomphal, le cours est multiplié par ${mult.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}. Les prochains mois s'annoncent très agités.`
        : `💥 ${inst.name} : l'introduction en bourse tourne mal, le cours perd ${Math.round((1 - mult) * 100)} %. Les prochains mois s'annoncent très agités.`);
    }
    trend[sym] = Math.max(-0.3, Math.min(0.3, r - inst.beta * cfg.drift));
    e.prices[sym] = Math.max(0.5, Math.round(p * Math.exp(r) * 100) / 100);
  }

  // Dividendes : ils reviennent peu à peu vers leur niveau normal, indexé sur l'inflation (demi-vie ≈ 2 ans).
  for (const inst of INSTRUMENTS) {
    if (!inst.dividend || e.dividends[inst.symbol] === undefined) continue;
    const base = inst.dividend * (e.cpi ?? 1);
    e.dividends[inst.symbol] = Math.round((e.dividends[inst.symbol] + (base - e.dividends[inst.symbol]) * 0.03) * 10000) / 10000;
  }

  // La peur retombe vers le niveau de la phase ; les fortes baisses et les krachs la ravivent.
  let f = cfg.fear + (fear - cfg.fear) * 0.7;
  if (zm < -1) f += 0.35 * (-zm - 1);
  if (crash) f += 0.8;
  e.fear = Math.round(Math.min(3, Math.max(0.6, f)) * 1000) / 1000;
}
