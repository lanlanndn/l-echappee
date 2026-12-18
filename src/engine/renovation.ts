// Travaux de rénovation énergétique : un seul chantier par bien, payé d'avance.
// Le DPE gagne une à quatre classes au hasard ; plus il monte, plus le bien prend de valeur et plus le loyer augmente.

import type { Property } from './types';

export const DPE_ORDER = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

export const WORKS = {
  bankrupt: 0.06, // l'artisan fait faillite : chantier annulé, 50 % remboursés
  refund: 0.5,
  overrun: 1 / 3, // dépassement du devis
  overrunMin: 0.15,
  overrunMax: 0.4,
  valuePerClass: 0.08, // « valeur verte » : prix de revente par classe gagnée
  rentPerClass: 0.06, // loyer par classe gagnée
  audit: 900, // audit énergétique et maîtrise d'œuvre
};

/** Coût au m² d'une rénovation énergétique (isolation, fenêtres, ventilation, chauffage), selon le DPE de départ. */
const RATE: Record<string, number> = { G: 420, F: 360, E: 300, D: 240, C: 180, B: 130 };

/** Surface estimée du bien, en m². */
export function surfaceOf(pr: Pick<Property, 'kind' | 'rent'>): number {
  const table: Record<string, number> = { studio: 20, chambre: 14, t2: 45, t3: 68, maison2: 110, gite: 190 };
  return table[pr.kind] ?? Math.round(pr.rent / 11);
}

/** Probabilité de chaque DPE final, de la classe la plus proche à la plus lointaine (une à quatre classes gagnées). */
export function worksOdds(dpe: string): { dpe: string; p: number; gain: number }[] {
  const i = DPE_ORDER.indexOf(dpe);
  if (i <= 0) return [];
  const n = Math.min(4, i);
  const weights = ({ 1: [1], 2: [0.55, 0.45], 3: [0.25, 0.5, 0.25], 4: [0.15, 0.35, 0.35, 0.15] } as Record<number, number[]>)[n];
  return weights.map((p, k) => ({ dpe: DPE_ORDER[i - 1 - k], p, gain: k + 1 }));
}

export const canRenovate = (pr: Property) => !pr.renovated && !pr.works && DPE_ORDER.indexOf(pr.dpe) > 0;

export const worksMonths = (pr: Pick<Property, 'kind'>) => (['immeuble', 'maison2', 'gite'].includes(pr.kind) ? 6 : 3);

export interface WorksQuote {
  surface: number;
  rate: number;
  cost: number;
  months: number;
  odds: { dpe: string; p: number; gain: number; rent: number; valuePct: number }[];
  overrunMax: number;
  refund: number;
}

export function worksQuote(pr: Property): WorksQuote {
  const surface = surfaceOf(pr);
  const rate = RATE[pr.dpe] ?? 200;
  const cost = Math.round((WORKS.audit + surface * rate) / 100) * 100;
  return {
    surface, rate, cost, months: worksMonths(pr),
    odds: worksOdds(pr.dpe).map((o) => ({ ...o, rent: Math.round(pr.rent * (1 + WORKS.rentPerClass * o.gain)), valuePct: WORKS.valuePerClass * o.gain })),
    overrunMax: Math.round(cost * WORKS.overrunMax),
    refund: Math.round(cost * WORKS.refund),
  };
}

/** Tire le DPE final selon les probabilités. */
export function rollDpe(dpe: string, r: number): { dpe: string; gain: number } {
  let acc = 0;
  const odds = worksOdds(dpe);
  for (const o of odds) { acc += o.p; if (r < acc) return o; }
  return odds[odds.length - 1];
}
