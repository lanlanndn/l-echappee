// Placements cotés. Noms fictifs. Les cours évoluent chaque mois selon la conjoncture.

export interface Instrument {
  symbol: string;
  name: string;
  kind: 'etf' | 'action' | 'crypto' | 'scpi';
  price: number; // cours initial
  range: [number, number]; // fourchette « habituelle » (bornes souples)
  dividend: number; // dividende / distribution mensuelle brute par titre
  beta: number; // sensibilité à la conjoncture
  vol: number; // volatilité mensuelle
  pea: boolean; // éligible au PEA (fiscalité douce)
  saleFactor?: number; // frais à la revente (SCPI)
  help: string;
}

export const INSTRUMENTS: Instrument[] = [
  { symbol: 'MONDE', name: 'ETF Monde', kind: 'etf', price: 100, range: [60, 180], dividend: 0, beta: 1, vol: 0.035, pea: true,
    help: 'Un panier de 1 500 entreprises mondiales. Capitalisant : pas de dividende, la valeur grossit avec le temps. Frais très faibles.' },
  { symbol: 'ENERG', name: 'Énergéa (énergie)', kind: 'action', price: 40, range: [25, 60], dividend: 0.15, beta: 0.6, vol: 0.04, pea: true,
    help: 'Grande entreprise d\'énergie, peu volatile, verse un dividende régulier (≈ 4,5 %/an).' },
  { symbol: 'LUXE', name: 'Maison Orsel (luxe)', kind: 'action', price: 600, range: [380, 900], dividend: 1, beta: 1.1, vol: 0.05, pea: true,
    help: 'Groupe de luxe : action chère, petit dividende, suit l\'économie mondiale.' },
  { symbol: 'BANQ', name: 'Crédit Rhodanien (banque)', kind: 'action', price: 30, range: [12, 45], dividend: 0.13, beta: 1.4, vol: 0.06, pea: true,
    help: 'Banque régionale : beau dividende, mais souffre beaucoup en récession.' },
  { symbol: 'BIOV', name: 'Biovance (biotech US)', kind: 'action', price: 12, range: [2, 40], dividend: 0, beta: 1.6, vol: 0.12, pea: false,
    help: 'Biotech spéculative : peut tout perdre ou tout gagner sur un résultat d\'essai clinique. Hors PEA.' },
  { symbol: 'CRYPTO', name: 'Panier crypto', kind: 'crypto', price: 100, range: [20, 400], dividend: 0, beta: 2.5, vol: 0.18, pea: false,
    help: 'Aucun revenu, volatilité extrême. Plus-values taxées à 30 %.' },
  { symbol: 'SCPI', name: 'SCPI Pierre Rendement', kind: 'scpi', price: 200, range: [170, 220], dividend: 0.85, beta: 0.2, vol: 0.005, pea: false, saleFactor: 0.9,
    help: 'Immobilier « papier » : on achète des parts, on touche des loyers (≈ 5 %/an), sans gestion. Frais d\'entrée : on revend à 90 % du prix.' },
];

export const instrument = (s: string) => INSTRUMENTS.find((i) => i.symbol === s)!;
