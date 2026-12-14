// Conjoncture : un cycle commun à tous les joueurs, qui pilote taux, cours, immobilier et chômage.

import type { EcoPhase, Economy } from './types';
import type { RngHolder } from './rng';
import { gauss, int } from './rng';
import { INSTRUMENTS } from './data/instruments';

export const PHASES: Record<EcoPhase, {
  label: string; icon: string; next: EcoPhase; drift: number; re: number; rate: number; livret: number; inflation: number;
  hint: string; text: string;
}> = {
  expansion: { label: 'Expansion', icon: '☀️', next: 'surchauffe', drift: 0.012, re: 0.004, rate: 0.034, livret: 0.017, inflation: 0.02,
    hint: 'Les prix s\'envolent, la BCE s\'inquiète de l\'inflation…', text: 'L\'économie tourne bien : la bourse monte, l\'emploi est solide.' },
  surchauffe: { label: 'Surchauffe', icon: '🔥', next: 'recession', drift: 0.003, re: 0.005, rate: 0.042, livret: 0.025, inflation: 0.05,
    hint: 'Les commandes industrielles ralentissent, la courbe des taux s\'inverse…', text: 'Inflation forte, taux en hausse : l\'argent qui dort perd de la valeur.' },
  recession: { label: 'Récession', icon: '🌧️', next: 'reprise', drift: -0.025, re: -0.006, rate: 0.038, livret: 0.02, inflation: 0.01,
    hint: 'Les banques centrales baissent leurs taux, l\'espoir revient…', text: 'Bourse en baisse, chômage plus long, immobilier qui recule.' },
  reprise: { label: 'Reprise', icon: '🌱', next: 'expansion', drift: 0.02, re: 0.001, rate: 0.029, livret: 0.015, inflation: 0.015,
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
    prices: Object.fromEntries(INSTRUMENTS.map((i) => [i.symbol, i.price])),
    dividends: Object.fromEntries(INSTRUMENTS.map((i) => [i.symbol, i.dividend])),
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

  for (const inst of INSTRUMENTS) {
    const p = e.prices[inst.symbol];
    let np = p * (1 + inst.beta * cfg.drift + inst.vol * gauss(h));
    // Rappel doux vers la fourchette habituelle.
    if (np < inst.range[0]) np += (inst.range[0] - np) * 0.15;
    if (np > inst.range[1]) np -= (np - inst.range[1]) * 0.15;
    if (inst.kind === 'scpi') np = Math.min(Math.max(np, 160), 230);
    e.prices[inst.symbol] = Math.max(0.5, Math.round(np * 100) / 100);
  }
  return out;
}
