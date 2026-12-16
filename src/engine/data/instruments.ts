// Placements cotés. Noms fictifs. Les cours évoluent chaque mois selon la conjoncture.

export interface Instrument {
  symbol: string;
  name: string;
  kind: 'etf' | 'action' | 'crypto' | 'scpi';
  price: number; // cours initial
  range: [number, number]; // fourchette « habituelle » (bornes souples)
  dividend: number; // dividende / distribution mensuelle brute par titre
  beta: number; // sensibilité au marché (conjoncture et chocs communs)
  vol: number; // volatilité mensuelle propre au titre (en plus du marché)
  jump?: { p: number; size: number }; // nouvelles soudaines : probabilité par mois et ampleur typique (en log)
  momentum?: number; // part de la tendance du mois précédent qui se prolonge (bulles et paniques)
  ipo?: boolean; // pas coté au départ : entre en bourse par une carte « Introduction en bourse »
  pea: boolean; // éligible au PEA (fiscalité douce)
  saleFactor?: number; // frais à la revente (SCPI)
  /**
   * Sensibilités aux facteurs communs, en rendement logarithmique :
   * r : par unité de variation des taux longs (+0,25 point = 0,0025) ; e : par variation du prix de l'énergie (en log) ;
   * x : appétit pour le risque ; c : consommation mondiale.
   */
  load?: { r?: number; e?: number; x?: number; c?: number };
  tilt?: Partial<Record<'expansion' | 'surchauffe' | 'recession' | 'reprise', number>>; // surperformance mensuelle propre à chaque phase (rotation des secteurs)
  haven?: number; // valeur refuge : part des chocs de marché négatifs prise à l'envers
  fixedRange?: boolean; // fourchette non indexée sur l'inflation (obligations)
  help: string;
}

export const INSTRUMENTS: Instrument[] = [
  { symbol: 'MONDE', name: 'ETF Monde', kind: 'etf', price: 100, range: [60, 180], dividend: 0, beta: 1, vol: 0.008, pea: true,
    load: { r: -3, c: 0.2, x: 0.1 },
    help: 'Un panier de 1 500 entreprises mondiales. Capitalisant : pas de dividende, la valeur grossit avec le temps. Frais très faibles.' },
  { symbol: 'ENERG', name: 'Énergéa (énergie)', kind: 'action', price: 40, range: [25, 60], dividend: 0.15, beta: 0.6, vol: 0.06, pea: true,
    jump: { p: 0.02, size: 0.12 },
    load: { r: -4, e: 0.5, x: -0.25, c: 0.1 }, tilt: { expansion: -0.003, surchauffe: 0.01, recession: 0.012, reprise: -0.005 },
    help: 'Grande entreprise d\'énergie, verse un dividende régulier (≈ 4,5 %/an). Monte avec le prix de l\'énergie et en surchauffe, résiste mieux que les autres en récession.' },
  { symbol: 'LUXE', name: 'Maison Orsel (luxe)', kind: 'action', price: 600, range: [380, 900], dividend: 1, beta: 1.1, vol: 0.045, pea: true,
    jump: { p: 0.03, size: 0.12 },
    load: { r: -2, e: -0.15, c: 1 }, tilt: { expansion: 0.006, surchauffe: -0.004, recession: -0.004 },
    help: 'Groupe de luxe : action chère, petit dividende. Suit la consommation mondiale (Chine en tête) ; souffre quand l\'énergie flambe.' },
  { symbol: 'BANQ', name: 'Crédit Rhodanien (banque)', kind: 'action', price: 30, range: [12, 45], dividend: 0.13, beta: 1.5, vol: 0.05, pea: true,
    jump: { p: 0.03, size: 0.18 },
    load: { r: 9, c: 0.3 }, tilt: { expansion: 0.006, surchauffe: -0.006, recession: -0.008, reprise: 0.012 },
    help: 'Banque régionale : beau dividende. Profite de la hausse des taux (ses marges grossissent), mais souffre beaucoup en récession et brille à la reprise.' },
  { symbol: 'BIOV', name: 'Biovance (biotech US)', kind: 'action', price: 12, range: [2, 40], dividend: 0, beta: 1.6, vol: 0.065, pea: false,
    jump: { p: 0.07, size: 0.3 }, momentum: 0.15,
    load: { r: -8, x: 1 }, tilt: { surchauffe: -0.008, reprise: 0.008 },
    help: 'Biotech spéculative : peut tout perdre ou tout gagner sur un résultat d\'essai clinique. Craint la hausse des taux, adore l\'appétit pour le risque. Hors PEA.' },
  { symbol: 'CRYPTO', name: 'Panier crypto', kind: 'crypto', price: 100, range: [20, 400], dividend: 0, beta: 2.2, vol: 0.165, pea: false,
    jump: { p: 0.1, size: 0.3 }, momentum: 0.35,
    load: { r: -10, x: 1.6 }, tilt: { surchauffe: -0.006, reprise: 0.015 },
    help: 'Aucun revenu, volatilité extrême, emballements et paniques qui durent plusieurs mois. Très sensible aux taux et à l\'appétit pour le risque. Plus-values taxées à 30 %.' },
  { symbol: 'SCPI', name: 'SCPI Pierre Rendement', kind: 'scpi', price: 200, range: [170, 220], dividend: 0.85, beta: 0.2, vol: 0.004, pea: false, saleFactor: 0.9,
    load: { r: -5 },
    help: 'Immobilier « papier » : on achète des parts, on touche des loyers (≈ 5 %/an), sans gestion. Recule quand les taux montent. Frais d\'entrée : on revend à 90 % du prix.' },
  { symbol: 'NOVA', name: 'Novalis (jeune pousse IA)', kind: 'action', price: 20, range: [2, 400], dividend: 0, beta: 1.5, vol: 0.07, pea: true, ipo: true,
    jump: { p: 0.05, size: 0.25 }, momentum: 0.15,
    load: { r: -12, x: 1.2 }, tilt: { surchauffe: -0.01, reprise: 0.01 },
    help: 'Jeune entreprise d\'intelligence artificielle, cotée seulement après son introduction en bourse. Ses premiers mois sont extrêmement agités, à la hausse ou à la baisse, puis le titre se stabilise. Aucun dividende.' },
  { symbol: 'OR', name: 'ETF Or (valeur refuge)', kind: 'etf', price: 50, range: [35, 90], dividend: 0, beta: 0, vol: 0.04, pea: false,
    load: { r: -5, e: 0.1, x: -0.3 }, haven: 0.5, tilt: { expansion: -0.005, surchauffe: 0.008, recession: 0.012, reprise: -0.008 },
    help: 'De l\'or physique stocké en coffre. Aucun revenu, mais il monte souvent quand tout le reste baisse : krachs, récessions, inflation. Il recule quand les taux montent (garder de l\'or coûte alors plus cher que de placer son argent). Hors PEA.' },
  { symbol: 'OBLIG', name: 'ETF Obligations d\'État', kind: 'etf', price: 100, range: [85, 115], dividend: 0.21, beta: 0, vol: 0.014, pea: false, fixedRange: true,
    load: { r: -10, x: -0.1 }, haven: 0.15, tilt: { recession: 0.003, surchauffe: -0.002 },
    help: 'Des prêts aux États de la zone euro. Verse un coupon qui suit les taux. Son cours monte quand les taux baissent (souvent en récession) et baisse quand ils montent : environ −10 % pour +1 point de taux. Hors PEA.' },
];

export const instrument = (s: string) => INSTRUMENTS.find((i) => i.symbol === s)!;

/** Titres cotés à ce moment de la partie (Novalis n'apparaît qu'après son introduction en bourse). */
export const listed = (prices: Record<string, number>) => INSTRUMENTS.filter((i) => prices[i.symbol] !== undefined);
