// Holding et SCI du Grand Large : calculs purs (flux, fiscalité allégée, valorisation selon la conjoncture).
// Les règles qui modifient l'état (achats, ventes, paie) sont dans game.ts.

import type { EcoPhase, GameState, HoldingCo, Player, Property, Sci } from './types';
import { LARGE } from './data/board';
import type { LargeBusiness } from './data/board';
import { NOTAIRE, PFU, propertyFlow, propertyValue, round } from './finance';

/** Fiscalité simplifiée et allégée du Grand Large (la case Contrôle fiscal reste le gros risque). */
export const STRUCT_TAX = {
  salary: 0.12, // salaire de dirigeant : cotisations et impôt, simplifiés
  dividends: 0.07, // dividendes (et versements exceptionnels)
  reserve: 0.02, // impôt sur les sociétés, taux réduit, sur ce qui reste dans la holding
  sciIr: 0.05, // SCI à l'IR : loyers imposés chez le joueur, versés ou non
  sciIs: 0.03, // SCI à l'IS : l'amortissement efface presque l'impôt sur les loyers…
  sciIsPayout: 0.07, // … mais ce qui est versé au joueur est un dividende
  pvIr: 0.15, // plus-value immobilière d'une SCI à l'IR
  pvIs: 0.3, // plus-value d'une SCI à l'IS : calculée sur la valeur amortie, donc plus lourde
  cession: 0.05, // droits d'enregistrement sur l'achat de parts de SCI
} as const;

export const DEFAULT_MIX = { salary: 30, dividends: 60 } as const;
export const DEFAULT_PAYOUT = 100;
export const SCI_MAX_OPEN = 49; // le joueur garde toujours la majorité de sa SCI
export const SCI_STEPS = [0.1, 0.25] as const;

/** Prix de revente des entreprises selon la conjoncture (en part du prix d'achat). */
export const PHASE_VALUE: Record<EcoPhase, number> = { expansion: 1, surchauffe: 1.2, recession: 0.7, reprise: 0.9 };
/** Revente volontaire : 90 % de la valeur du moment (frais de cession, négociation). */
export const RESALE = 0.9;
export const valueFactor = (s: GameState) => PHASE_VALUE[s.economy.phase] * RESALE;

/** Capacité d'emprunt de la holding : la banque aime les salaires réguliers (40 % de la rente avec le réglage par défaut, de 31 % sans salaire à 61 % tout en salaire). */
export const proRatio = (p: Player) => 0.31 + 0.3 * ((p.holdingCo?.salary ?? DEFAULT_MIX.salary) / 100);

export const newHolding = (): HoldingCo => ({ cash: 0, cca: 0, salary: DEFAULT_MIX.salary, dividends: DEFAULT_MIX.dividends });
export const newSci = (): Sci => ({ cash: 0, cca: 0, regime: 'ir', payout: DEFAULT_PAYOUT, forSale: 0, ext: 0 });

const shareOf = (s: GameState, i: number) => s.largeShares?.[i] ?? 1;

/** Loyer net mensuel d'un bien (crédit payé), tel que compté dans la rente. */
export const propFlow = (pr: Property) => Math.max(0, round(propertyFlow(pr)));
/** Bénéfice mensuel d'une entreprise du Manège, tel que compté dans la rente. */
export const companyFlow = (cashflow: number) => Math.max(0, round(cashflow * (1 - PFU)));

export interface StructAsset {
  what: 'company' | 'business' | 'small' | 'stake';
  id: string;
  name: string;
  icon: string;
  flow: number; // rente mensuelle
  cost: number; // prix payé
  share?: number;
}

/** Actifs logés dans la holding : entreprises du Manège et du Grand Large, petites affaires, parts de SCI. */
export function holdingAssets(s: GameState, p: Player): StructAsset[] {
  const out: StructAsset[] = [];
  for (const b of p.businesses) out.push({ what: 'company', id: b.id, name: b.name, icon: '🏪', flow: companyFlow(b.cashflow), cost: b.invested });
  for (const [i, o] of Object.entries(s.largeOwners)) {
    if (o !== p.id) continue;
    const cell = LARGE[+i] as LargeBusiness;
    if (cell.cashWin) continue;
    const share = shareOf(s, +i);
    out.push({ what: 'business', id: i, name: cell.name, icon: cell.icon, flow: round(cell.cashflow * share), cost: round(cell.cost * share), share });
  }
  for (const a of p.largeSmall ?? []) out.push({ what: 'small', id: a.uid, name: a.name, icon: a.icon, flow: a.cashflow, cost: a.cost });
  for (const st of p.sciStakes ?? []) {
    const o = s.players.find((x) => x.id === st.owner);
    out.push({ what: 'stake', id: st.owner, name: `Parts de la SCI de ${o?.name ?? '?'}`, icon: '🔑', flow: st.flow, cost: st.paid, share: st.share });
  }
  return out;
}

export const holdingFlow = (s: GameState, p: Player) => holdingAssets(s, p).reduce((a, x) => a + x.flow, 0);
export const hasHoldingAssets = (s: GameState, p: Player) => holdingAssets(s, p).length > 0;

/** Loyers nets de tous les biens de la SCI (100 % des parts). */
export const sciGross = (p: Player) => p.properties.reduce((a, pr) => a + propFlow(pr), 0);
/** Parts de la SCI que le joueur ne détient plus (autres joueurs et investisseurs extérieurs). */
export function sciOutside(s: GameState, owner: Player): number {
  let out = owner.sci?.ext ?? 0;
  for (const q of s.players) for (const st of q.sciStakes ?? []) if (st.owner === owner.id) out += st.share;
  return Math.min(1, out);
}
export const sciOwnFlow = (s: GameState, p: Player) => round(sciGross(p) * (1 - sciOutside(s, p)));
/** Valeur nette de la SCI (biens au prix du marché, crédits déduits). */
export const sciNetValue = (s: GameState, p: Player) => round(p.properties.reduce((a, pr) => a + propertyValue(pr, s.economy.reIndex) - pr.loanBalance, 0));
/** Prix d'une part de la SCI d'un autre joueur (droits d'enregistrement en plus). */
export const stakePrice = (s: GameState, owner: Player, share: number) => round(share * sciNetValue(s, owner));

/** Vente d'un bien de la SCI : prix du marché moins les frais, crédit soldé, plus-value selon le régime. */
export function sciPropertyQuote(s: GameState, p: Player, pr: Property, factor: number) {
  const offer = round(propertyValue(pr, s.economy.reIndex) * factor);
  const ira = round(Math.min(pr.loanBalance * 0.03, pr.loanBalance * pr.loanRate / 2));
  const gain = offer - pr.price * (1 + NOTAIRE) - (pr.worksCost ?? 0);
  const tax = round(Math.max(0, gain) * (p.sci?.regime === 'is' ? STRUCT_TAX.pvIs : STRUCT_TAX.pvIr));
  return { offer, ira, tax, net: round(offer - pr.loanBalance - ira - tax) };
}

/** Répartition mensuelle de la rente entre la holding, la SCI et le joueur. */
export interface PayPlan {
  holdingIn: number; pro: number; profit: number;
  salaryGross: number; salaryTax: number; divGross: number; divTax: number; reserve: number; reserveTax: number;
  sciIn: number; sciTax: number; payoutGross: number; payoutTax: number; sciKept: number;
  other: number; // revenus restés personnels (placements d'avant, intérêts…)
  personal: number; // ce que le joueur touche chaque mois, net
  taxes: number;
}

export function payPlan(s: GameState, p: Player): PayPlan {
  const h = p.holdingCo;
  const holdingIn = h ? holdingFlow(s, p) : 0;
  const pro = h ? p.debts.filter((d) => d.id === 'pret-pro').reduce((a, d) => a + d.payment, 0) : 0;
  const profit = holdingIn - pro;
  const pos = Math.max(0, profit);
  const salaryGross = h ? round(pos * h.salary / 100) : 0;
  const divGross = h ? round(pos * h.dividends / 100) : 0;
  const reserveGross = round(pos - salaryGross - divGross);
  const salaryTax = round(salaryGross * STRUCT_TAX.salary);
  const divTax = round(divGross * STRUCT_TAX.dividends);
  const reserveTax = round(reserveGross * STRUCT_TAX.reserve);

  const sci = p.sci;
  const sciIn = sci ? sciOwnFlow(s, p) : 0;
  const sciTax = sci ? round(sciIn * (sci.regime === 'is' ? STRUCT_TAX.sciIs : STRUCT_TAX.sciIr)) : 0;
  const payoutGross = sci ? round((sciIn - sciTax) * sci.payout / 100) : 0;
  const payoutTax = sci?.regime === 'is' ? round(payoutGross * STRUCT_TAX.sciIsPayout) : 0;
  const sciKept = sciIn - sciTax - payoutGross;

  const other = round(p.largeIncome - holdingIn - sciIn);
  const personal = other + salaryGross - salaryTax + divGross - divTax + payoutGross - payoutTax;
  return {
    holdingIn, pro, profit, salaryGross, salaryTax, divGross, divTax, reserve: reserveGross - reserveTax, reserveTax,
    sciIn, sciTax, payoutGross, payoutTax, sciKept, other, personal,
    taxes: salaryTax + divTax + reserveTax + sciTax + payoutTax,
  };
}

/** Taux d'impôt sur l'argent sorti d'une structure (au-delà du compte courant, remboursé sans impôt). */
export const drawRate = (p: Player, from: 'holding' | 'sci') =>
  from === 'holding' ? STRUCT_TAX.dividends : p.sci?.regime === 'is' ? STRUCT_TAX.sciIsPayout : 0;

/** Ce que le joueur toucherait en vidant ses structures (compte courant sans impôt, le reste imposé). */
export function structNet(p: Player): number {
  let net = 0;
  for (const from of ['holding', 'sci'] as const) {
    const st = from === 'holding' ? p.holdingCo : p.sci;
    if (!st || st.cash <= 0) continue;
    const free = Math.min(st.cca, st.cash);
    net += free + (st.cash - free) * (1 - drawRate(p, from));
  }
  return round(net);
}

/** Argent disponible pour investir : la holding paie d'abord, la SCI lui avance ses liquidités, le joueur complète en compte courant. */
export const investable = (p: Player) => Math.max(0, p.cash) + Math.max(0, p.holdingCo?.cash ?? 0) + Math.max(0, p.sci?.cash ?? 0);
