// Calculs financiers : mensualités, impôt, fiche patrimoine, taux d'endettement.

import type { GameState, Player, Property } from './types';
import { instrument } from './data/instruments';

export const NOTAIRE = 0.075; // frais d'acquisition dans l'ancien
export const PS = 0.172; // prélèvements sociaux
export const PFU = 0.3; // flat tax
export const PV_IMMO = 0.362; // impôt + prélèvements sur la plus-value immobilière
export const GLI_RATE = 0.03; // garantie loyers impayés, % du loyer
export const INSURANCE_COST = 45; // prévoyance / mutuelle renforcée
export const LIVRET_CAP = 22950;
export const HCSF_MAX = 0.35;
export const HCSF_DEROGATION = 0.45;
export const CONSO_RATE = 0.08;
export const CONSO_MONTHS = 36;
export const ARE_RATE = 0.72;

export const round = (n: number) => Math.round(n);

export function payment(principal: number, annualRate: number, months: number): number {
  if (principal <= 0) return 0;
  const r = annualRate / 12;
  if (r === 0) return principal / months;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}

// Barème simplifié de l'impôt sur le revenu (par part).
const BRACKETS: [number, number][] = [
  [11500, 0],
  [29300, 0.11],
  [83800, 0.3],
  [180300, 0.41],
  [Infinity, 0.45],
];

export function parts(children: number): number {
  return 1 + 0.5 * Math.min(children, 2) + Math.max(0, children - 2);
}

export function incomeTaxAnnual(taxable: number, children: number): number {
  const p = parts(children);
  const q = taxable / p;
  let tax = 0;
  let prev = 0;
  for (const [cap, rate] of BRACKETS) {
    if (q > prev) tax += (Math.min(q, cap) - prev) * rate;
    prev = cap;
  }
  return Math.max(0, tax * p);
}

export function marginalRate(taxable: number, children: number): number {
  const q = taxable / parts(children);
  let prev = 0;
  for (const [cap, rate] of BRACKETS) {
    if (q <= cap && q > prev) return rate;
    prev = cap;
  }
  return 0;
}

export function propertyRent(p: Property): number {
  return p.banned || p.vacantMonths > 0 ? 0 : p.rent;
}

export function propertyFlow(p: Property): number {
  const rent = propertyRent(p);
  return rent - p.charges - p.loanPayment - (p.insured ? p.rent * GLI_RATE : 0);
}

export function propertyValue(p: Property, reIndex: number): number {
  return p.price * (reIndex / p.purchaseIndex) * (p.uplift ?? 1);
}

export interface Line {
  label: string;
  amount: number;
  help?: string;
}

export interface Sheet {
  incomes: Line[];
  expenses: Line[];
  salary: number;
  passive: number; // revenu passif brut (avant impôt)
  loanIncome: number; // intérêts reçus d'autres joueurs (déjà encaissés à leur paie, avec le capital)
  passiveTax: number;
  passiveNet: number;
  taxes: number;
  incomeTax: number; // impôt sur le revenu annuel (hors prélèvements sociaux)
  totalIncome: number;
  totalExpenses: number;
  lifeExpenses: number; // dépenses hors impôts
  cashflow: number;
  ratio: number; // revenu passif net / dépenses de vie
  assets: Line[];
  liabilities: Line[];
  netWorth: number;
  debtRatio: number;
  marginal: number;
}

export function effectiveSalary(p: Player): number {
  if (p.ring === 'large') return 0;
  return p.unemployedTurns > 0 ? p.salary * ARE_RATE : p.salary;
}

export function computeSheet(p: Player, s: GameState): Sheet {
  const eco = s.economy;
  const salary = effectiveSalary(p);
  const incomes: Line[] = [];
  const expenses: Line[] = [];

  incomes.push({ label: p.unemployedTurns > 0 ? `Allocation chômage (ARE, ${p.unemployedTurns} mois)` : 'Salaire net', amount: salary,
    help: 'Revenu actif : il s\'arrête dès que vous arrêtez de travailler.' });
  if (p.otherIncome) incomes.push({ label: 'Allocations familiales', amount: p.otherIncome });

  const interest = (p.livretA * eco.livretRate) / 12;
  if (p.livretA > 0) incomes.push({ label: `Intérêts du livret A (${(eco.livretRate * 100).toFixed(1)} %)`, amount: interest, help: 'Sans impôt ni risque, mais souvent sous l\'inflation.' });

  let divCto = 0;
  let divPea = 0;
  let scpi = 0;
  for (const h of p.holdings) {
    const d = (eco.dividends[h.symbol] ?? 0) * h.qty;
    if (!d) continue;
    if (h.symbol === 'SCPI') scpi += d;
    else if (instrument(h.symbol).pea) divPea += d;
    else divCto += d;
  }
  if (divCto + divPea > 0) incomes.push({ label: 'Dividendes', amount: divCto + divPea, help: 'Une part des bénéfices versée aux actionnaires.' });
  if (scpi > 0) incomes.push({ label: 'Loyers de SCPI', amount: scpi });

  let realEstate = 0;
  let taxableFoncier = 0;
  let grossRents = 0;
  for (const pr of p.properties) {
    const flow = propertyFlow(pr);
    realEstate += flow;
    grossRents += propertyRent(pr);
    if (pr.regime !== 'lmnp') taxableFoncier += propertyRent(pr) * 0.7;
    incomes.push({ label: `🏠 ${pr.name}${pr.works ? ' (travaux en cours)' : pr.banned ? ' (interdit à la location)' : pr.vacantMonths > 0 ? ' (vacant)' : ''}`, amount: flow,
      help: `Loyer ${round(propertyRent(pr))} € − charges ${pr.charges} € − crédit ${round(pr.loanPayment)} €${pr.insured ? ' − GLI' : ''}. Régime : ${pr.regime === 'lmnp' ? 'meublé (LMNP), loyers quasi non imposés grâce à l\'amortissement' : 'location nue, 70 % des loyers imposés (micro-foncier)'}.` });
  }
  taxableFoncier += scpi * 0.7;

  let biz = 0;
  for (const b of p.businesses) {
    biz += b.cashflow;
    incomes.push({ label: `🏪 ${b.name}`, amount: b.cashflow, help: 'Bénéfices distribués : flat tax de 30 %.' });
  }

  // Seuls les intérêts sont un revenu : le capital remboursé n'est que votre argent qui revient.
  let loanIncome = 0;
  for (const other of s.players) {
    for (const d of other.debts) {
      if (d.kind === 'joueur' && d.creditorId === p.id) loanIncome += Math.min(d.payment, (d.balance * d.annualRate) / 12);
    }
  }
  if (loanIncome) incomes.push({ label: 'Intérêts des prêts accordés à des joueurs', amount: loanIncome,
    help: 'Le capital remboursé vous revient aussi, mais ce n\'est pas un revenu : seuls les intérêts comptent.' });

  const passive = interest + divCto + divPea + scpi + realEstate + biz + loanIncome;

  // Impôts (mensualisés)
  const taxableSalary = salary * 12 * 0.9;
  const taxableAll = taxableSalary + taxableFoncier * 12;
  const irAll = incomeTaxAnnual(taxableAll, p.children) / 12;
  const irSalary = incomeTaxAnnual(taxableSalary, p.children) / 12;
  const flat = (divCto + biz + loanIncome) * PFU;
  const passiveTax = irAll - irSalary + taxableFoncier * PS + flat + divPea * PS;
  const taxes = p.ring === 'large' ? 0 : irAll + taxableFoncier * PS + flat + divPea * PS;
  if (taxes > 0) expenses.push({ label: 'Impôts et prélèvements sociaux', amount: taxes,
    help: `Impôt sur le revenu (barème, ${parts(p.children)} part${parts(p.children) > 1 ? 's' : ''}) + 17,2 % sur les loyers imposables + flat tax de 30 % sur les dividendes, les bénéfices d'entreprise et les intérêts (17,2 % dans le PEA).` });

  if (p.housingRent) expenses.push({ label: 'Loyer de votre logement', amount: p.housingRent });
  for (const d of p.debts) expenses.push({ label: `${d.label} (${(d.annualRate * 100).toFixed(1)} %)`, amount: d.payment });
  expenses.push({ label: 'Vie courante (courses, énergie, transports…)', amount: p.lifeCost });
  if (p.extraCost) expenses.push({ label: 'Abonnements et habitudes', amount: p.extraCost, help: 'Les petites dépenses récurrentes s\'accumulent.' });
  if (p.children) expenses.push({ label: `Enfants (${p.children})`, amount: p.children * p.childCost });
  if (p.insurance) expenses.push({ label: 'Prévoyance et mutuelle renforcée', amount: INSURANCE_COST, help: 'Rembourse 80 % des imprévus de santé.' });

  const totalIncome = salary + p.otherIncome + passive;
  const totalExpenses = expenses.reduce((a, l) => a + l.amount, 0);
  const lifeExpenses = totalExpenses - taxes;
  const passiveNet = passive - passiveTax;
  const cashflow = totalIncome - totalExpenses;

  // Bilan
  const assets: Line[] = [];
  const liabilities: Line[] = [];
  assets.push({ label: 'Trésorerie', amount: p.cash });
  if (p.livretA) assets.push({ label: 'Livret A', amount: p.livretA });
  for (const h of p.holdings) {
    assets.push({ label: `${instrument(h.symbol).name} × ${h.qty}`, amount: h.qty * (eco.prices[h.symbol] ?? 0) * (instrument(h.symbol).saleFactor ?? 1) });
  }
  for (const pr of p.properties) {
    assets.push({ label: `🏠 ${pr.name} (DPE ${pr.dpe})`, amount: propertyValue(pr, eco.reIndex) });
    if (pr.loanBalance > 0) liabilities.push({ label: `Crédit : ${pr.name}`, amount: pr.loanBalance });
  }
  if (p.homeValue) assets.push({ label: '🏡 Résidence principale', amount: p.homeValue * eco.reIndex });
  for (const b of p.businesses) assets.push({ label: `🏪 ${b.name}`, amount: b.invested });
  if (p.casino) assets.push({ label: '🎰 Parts du casino', amount: p.casino.paid });
  // Grand Large : trésorerie des sociétés, parts de SCI croisées.
  if (p.holdingCo?.cash) assets.push({ label: '🏛️ Trésorerie de la holding', amount: p.holdingCo.cash });
  if (p.sci?.cash) assets.push({ label: '🏠 Trésorerie de la SCI', amount: p.sci.cash });
  const sciValue = (o: Player) => o.properties.reduce((a, pr) => a + propertyValue(pr, eco.reIndex) - pr.loanBalance, 0);
  for (const st of p.sciStakes ?? []) {
    const o = s.players.find((x) => x.id === st.owner);
    if (o) assets.push({ label: `🔑 ${Math.round(st.share * 100)} % de la SCI de ${o.name}`, amount: st.share * sciValue(o) });
  }
  let outside = p.sci?.ext ?? 0;
  for (const q of s.players) for (const st of q.sciStakes ?? []) if (st.owner === p.id) outside += st.share;
  if (outside > 0) liabilities.push({ label: 'Parts de votre SCI détenues par d\'autres', amount: outside * sciValue(p) });
  for (const d of p.debts) liabilities.push({ label: d.label, amount: d.balance });
  const netWorth = assets.reduce((a, l) => a + l.amount, 0) - liabilities.reduce((a, l) => a + l.amount, 0);

  return {
    incomes, expenses, salary, passive, loanIncome, passiveTax, passiveNet, taxes, incomeTax: p.ring === 'large' ? 0 : irAll * 12, totalIncome, totalExpenses, lifeExpenses, cashflow,
    ratio: lifeExpenses > 0 ? passiveNet / lifeExpenses : 0,
    assets, liabilities, netWorth,
    debtRatio: debtRatio(p, 0, 0),
    marginal: marginalRate(taxableAll, p.children),
  };
}

// Taux d'endettement au sens du HCSF : mensualités de crédit / revenus (70 % des loyers).
export function debtRatio(p: Player, extraPayment: number, extraRent: number): number {
  const credits = p.debts.filter((d) => d.kind !== 'joueur').reduce((a, d) => a + d.payment, 0)
    + p.properties.reduce((a, pr) => a + pr.loanPayment, 0) + extraPayment;
  const income = effectiveSalary(p) + p.otherIncome + 0.7 * (p.properties.reduce((a, pr) => a + propertyRent(pr), 0) + extraRent);
  return income > 0 ? credits / income : 99;
}

export function isFree(sheet: Sheet): boolean {
  return sheet.passiveNet >= sheet.lifeExpenses && sheet.lifeExpenses > 0;
}

export const fmt = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('fr-FR').replace(/ | /g, ' ')} €`;
