// Types du moteur de « L'Échappée ».
// L'état est un objet JSON simple : il se sérialise tel quel pour le réseau et la sauvegarde.

import type { BjGame, BjMove, MinesGame, MinesMove, RouletteBet } from './casino';
import type { BonanzaSpin, DragonSpin, MegaSpin, Pot } from './machines';

export type Ring = 'manege' | 'large';
export type EcoPhase = 'expansion' | 'surchauffe' | 'recession' | 'reprise';
export type Regime = 'nu' | 'lmnp' | 'pro';
export type ApportChoice = 'min' | 'moitie' | 'comptant';

export interface Debt {
  id: string;
  label: string;
  kind: 'immo_rp' | 'etudiant' | 'auto' | 'conso' | 'revolving' | 'joueur' | 'pro';
  balance: number;
  payment: number; // mensualité
  annualRate: number; // ex. 0.035
  creditorId?: string; // prêt entre joueurs
  large?: boolean; // contracté sur le Grand Large : remboursé à la paie et déduit de la progression
}

export interface Property {
  id: string;
  cardId: string;
  name: string;
  kind: string; // 'studio' | 't2' | 'parking' | 'immeuble' | 'commerce' | ...
  price: number; // prix d'achat
  purchaseIndex: number; // indice immobilier au moment de l'achat
  rent: number; // loyer mensuel
  charges: number; // charges, taxe foncière, entretien (mensualisé)
  regime: Regime;
  dpe: string; // A..G
  loanBalance: number;
  loanPayment: number;
  loanRate: number;
  insured: boolean; // garantie loyers impayés (GLI)
  vacantMonths: number; // mois restants sans loyer
  banned: boolean; // passoire interdite à la location
  share: number; // 1 = 100 % (co-investissement futur)
  works?: { cost: number; left: number }; // chantier de rénovation en cours : coût payé, mois restants
  renovated?: boolean; // un seul chantier par bien (même annulé)
  uplift?: number; // gain de valeur dû aux travaux (1,16 = +16 %)
  worksCost?: number; // travaux payés, déduits de la plus-value à la revente
}

export interface Holding {
  symbol: string;
  qty: number;
  avgPrice: number;
}

/** Registre de la bourse d'un joueur : de quoi calculer la performance totale (absent des anciennes sauvegardes). */
export interface MarketLedger {
  bought: number; // argent placé en titres, frais d'achat compris (titres offerts par une carte : à leur cours)
  sold: number; // produit des ventes, avant impôt
  realized: number; // plus-values réalisées (moins-values en négatif), avant impôt
  dividends: number; // dividendes et loyers de SCPI reçus, bruts
  fees: number; // frais d'achat et de vente
  taxes: number; // impôt payé sur les plus-values
  since: number | null; // mois du premier achat
  partial?: boolean; // registre ouvert en cours de partie : l'historique d'avant manque
}

export interface Business {
  id: string;
  name: string;
  invested: number;
  cashflow: number;
  ring: Ring;
  startup?: { value: number; years: number }; // start-up d'un ami : valorisation qui grandit chaque année, revendable par la carte « Vente de la start-up »
}

/** Holding du Grand Large : elle détient les entreprises et verse au joueur un salaire et des dividendes. */
export interface HoldingCo {
  cash: number; // trésorerie de la holding
  cca: number; // compte courant d'associé : argent apporté par le joueur, qu'il reprend sans impôt
  salary: number; // part du bénéfice versée en salaire (en %)
  dividends: number; // part versée en dividendes (en %) ; le reste est mis en réserve
}

/** SCI du Grand Large : elle détient l'immobilier du joueur. */
export interface Sci {
  cash: number;
  cca: number;
  regime: 'ir' | 'is';
  payout: number; // part des loyers nets versée au joueur (en %)
  forSale: number; // part maximale des parts ouverte aux autres joueurs (en %)
  ext: number; // part détenue par des investisseurs extérieurs (parts revendues par d'autres joueurs)
}

/** Parts détenues (par la holding) dans la SCI d'un autre joueur. */
export interface SciStake {
  owner: string;
  share: number; // 0,1 = 10 %
  flow: number; // loyers nets mensuels correspondants
  paid: number; // prix payé
}

export interface Player {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  connected: boolean;
  professionId: string;
  ring: Ring;
  pos: number;
  cash: number;
  salary: number;
  otherIncome: number; // allocations familiales
  housingRent: number; // loyer de la résidence principale (0 si propriétaire)
  homeValue?: number; // valeur de la résidence principale au départ (propriétaires), indexée sur l'immobilier
  lifeCost: number; // dépenses de vie courante
  extraCost: number; // abonnements et habitudes ajoutés en cours de partie
  childCost: number;
  children: number;
  insurance: boolean; // prévoyance / mutuelle renforcée
  debts: Debt[];
  properties: Property[];
  holdings: Holding[];
  market?: MarketLedger; // registre de la bourse
  livretA: number;
  businesses: Business[];
  loansGiven: { debtorId: string; debtId: string }[];
  unemployedTurns: number;
  skipTurns: number;
  charityTurns: number; // Manège : tours à 2 dés
  largeDice: number; // Grand Large : nombre de dés choisi (1 à 3)
  taxCredit: number; // réduction d'impôt à toucher en fin d'année
  dreamId: string | null;
  dreamBought: boolean;
  largeStartIncome: number;
  largeIncome: number; // rente mensuelle sur le Grand Large
  largeLifestyle?: number; // Grand Large : train de vie mensuel (vie courante, logement, enfants), indexé sur l'inflation
  largeLaps?: number; // Grand Large : tours complets du plateau (le projet de vie se débloque après le premier)
  largeEntries?: number; // nombre de sorties du Manège (le gros capital n'est levé qu'à la première)
  divorced?: boolean; // on ne divorce qu'une fois
  holdingCo?: HoldingCo; // Grand Large : holding (entreprises)
  sci?: Sci; // Grand Large : SCI (immobilier)
  sciStakes?: SciStake[]; // Grand Large : parts dans les SCI d'autres joueurs
  largeSmall?: { uid: string; id: string; name: string; cost: number; cashflow: number; icon: string }[]; // petites affaires du Grand Large
  casino?: { paid: number; earned: number; since: number }; // parts du casino : 10 % de chaque mise perdue au casino
  bj?: BjGame; // main de black jack en cours
  mines?: MinesGame; // partie de démineur en cours
  casinoLast?: CasinoResult; // dernier coup joué au casino (pour l'affichage)
  eliminated: boolean;
  monthsPlayed: number;
  hostBot?: boolean; // confié à un robot par l'hôte : le joueur reprend la main en revenant
  stats: { bestDeal: string; bestDealValue: number; worstHit: string; worstHitValue: number };
}

/** Résultat d'un coup au casino. */
export interface CasinoResult {
  n: number; // numéro du coup (change à chaque partie jouée)
  game: CasinoGame;
  bet: number; // total misé (achat du bonus compris)
  ret: number; // somme rendue, mise comprise (0 = tout perdu)
  mines?: MinesGame; // démineur : la grille à la fin de la partie
  num?: number; // roulette : numéro sorti
  on?: RouletteBet; // roulette : mise jouée
  bj?: BjGame; // black jack : la table à la fin du coup
  dragon?: DragonSpin; // Dragon d'Or
  bonanza?: BonanzaSpin; // Avalanche Sucrée
  mega?: MegaSpin & { won?: number }; // Millionnaire d'Angers (won : montant du jackpot remporté au jeu des pièces)
}

/** Jeux du casino : le démineur, les trois machines vidéo, la roulette et le black jack. */
export type CasinoGame = 'mines' | 'dragon' | 'bonanza' | 'mega' | 'roulette' | 'blackjack';

export interface Economy {
  phase: EcoPhase;
  monthsInPhase: number;
  phaseLength: number;
  hint: string | null;
  mortgageRate: number; // taux du crédit immobilier sur 20 ans
  livretRate: number;
  inflation: number; // annuelle
  reIndex: number; // indice des prix immobiliers (1 = départ)
  prices: Record<string, number>;
  dividends: Record<string, number>; // dividende mensuel brut par titre
  cpi?: number; // indice des prix à la consommation (1 = départ), absent dans les anciennes sauvegardes
  fear?: number; // multiplicateur de volatilité du marché (1 = normal), monte après les chocs puis retombe
  trend?: Record<string, number>; // rendement du mois précédent hors conjoncture, prolongé par l'élan (momentum)
  ipoPrices?: Record<string, number>; // prix d'introduction en bourse de chaque titre introduit en cours de partie
  young?: Record<string, { age: number; dir: 1 | -1 }>; // titres récemment introduits : mois de cotation et sens du premier mois
  ipo?: string; // titre tout juste introduit en bourse : son premier mois de cotation tranche (envol ou chute)
  // Facteurs communs (absents des anciennes sauvegardes : `ensureFactors` les crée).
  next?: EcoPhase; // phase suivante, tirée dès le début de la phase (atterrissage en douceur, rechute)
  mdrift?: number; // tendance mensuelle du marché, qui glisse vers celle de la phase (et de la suivante, anticipée)
  ecb?: number; // taux directeur de la BCE
  ecbIn?: number; // mois avant la prochaine réunion de la BCE
  lt?: number; // taux longs (emprunts d'État à 10 ans)
  oil?: number; // prix de l'énergie, en log (0 = départ)
  risk?: number; // appétit pour le risque (persistant)
  conso?: number; // consommation mondiale (persistante)
  after?: Record<string, number>; // suite attendue des nouvelles des cartes (en log), répartie sur les mois suivants
  acc?: Record<string, Record<string, number>>; // contributions de chaque facteur aux cours depuis le dernier bilan
  accEco?: { lt: number; oil: number; notes: string[] }; // variation des taux longs et de l'énergie, décisions de la BCE depuis le dernier bilan
  why?: string; // dernier bilan « pourquoi ça bouge »
  intra?: Record<string, number>[]; // cours relevés entre deux joueurs, depuis le dernier bilan
}

export interface LogEntry {
  m: number; // mois
  t: string;
  p?: string; // joueur concerné
  tone?: 'good' | 'bad' | 'info';
}

export type Pending =
  | { kind: 'roll' }
  | { kind: 'choose_deal' }
  | { kind: 'deal'; cardId: string; size: 'small' | 'big'; buyer: string; fromAuction?: boolean }
  | { kind: 'auction'; cardId: string; seller: string; bidders: string[]; bids: Record<string, number | null> }
  | { kind: 'market'; cardId: string; waiting: string[] }
  | { kind: 'choice'; cardId: string; source: 'vie' | 'cell' }
  | { kind: 'large_business'; cell: number; owner?: string; price?: number; alt?: string; closed?: boolean } // alt : petite affaire proposée en alternative ; closed : la case elle-même n'est pas à vendre
  | { kind: 'large_dream'; cell: number }
  | { kind: 'end' };

export interface Offer {
  id: string;
  type: 'loan';
  from: string;
  to: string;
  amount: number;
  annualRate: number;
  months: number;
}

export interface Snapshot {
  m: number;
  data: Record<string, { netWorth: number; passive: number; expenses: number; cash: number }>;
  prices?: Record<string, number>; // cours des titres à ce tour (absent dans les anciennes sauvegardes)
  pm?: Record<string, number>[]; // cours des mois intermédiaires du tour (un tour = 3 mois)
  ps?: Record<string, number>[]; // cours relevés entre deux joueurs pendant le tour, avant les trois mois
  eco?: { ecb: number; lt: number; infl: number; fear: number; oil: number }; // baromètre à la fin du tour
  re?: number; // indice immobilier
  ph?: EcoPhase; // phase économique
}

export interface Settings {
  maxMonths: number;
  turnSeconds: number;
  largeGoal: number;
  sprint?: number; // tours joués après la première sortie du Manège, quitte à prolonger la partie (0 = pas de sprint)
  largeCapital?: number; // capital levé en entrant sur le Grand Large, en mois de rente (50 par défaut)
}

export interface GameState {
  v: number;
  phase: 'lobby' | 'playing' | 'ended';
  hostId: string;
  seats?: Record<string, string>; // appareil arrivé en cours de partie → place de robot reprise
  settings: Settings;
  rng: number;
  players: Player[];
  order: string[];
  current: number; // index dans order
  month: number; // tours complets écoulés
  pending: Pending;
  lastRoll: number[];
  decks: Record<string, string[]>;
  economy: Economy;
  largeOwners: Record<number, string>; // case → propriétaire
  largeShares?: Record<number, number>; // case → part détenue par le propriétaire (1 si absente)
  dreamMarks: Record<string, string[]>; // projet → joueurs ayant « gêné »
  offers: Offer[];
  log: LogEntry[];
  history: Snapshot[];
  winner: string | null;
  winReason: string;
  deadline: number; // horodatage fixé par l'hôte (0 = aucun)
  endMonth?: number; // dernier tour de la partie, avancé quand un joueur sort du Manège (sprint final)
  stockLocks?: Record<string, string>; // titre → joueur seul autorisé à l'acheter jusqu'à son prochain tour
  paused?: boolean; // partie mise en pause par l'hôte
  seq: number; // numéro de version de l'état
  toast: { id: number; title: string; text: string; who?: string } | null;
  casino?: { rounds: number; wagered: number; returned: number; toInvestors: number; pots?: Record<Pot, number> }; // comptes du casino (dès le premier investisseur), jackpots partagés du Millionnaire
}

export type Action =
  | { type: 'join'; name: string; color: string; bot?: boolean }
  | { type: 'leave' }
  | { type: 'settings'; settings: Partial<Settings> }
  | { type: 'start' }
  | { type: 'dream'; dreamId: string }
  | { type: 'roll'; dice?: number }
  | { type: 'pick_deal'; size: 'small' | 'big' }
  | { type: 'buy'; apport?: ApportChoice; qty?: number; share?: number; alt?: boolean } // Grand Large : part visée (0,25 à 1) ou petite affaire
  | { type: 'pass' }
  | { type: 'bid'; amount: number | null }
  | { type: 'market_sell'; ids: string[] }
  | { type: 'choose'; option: number }
  | { type: 'trade'; symbol: string; qty: number } // qty > 0 achat, < 0 vente
  | { type: 'livret'; amount: number } // > 0 dépôt, < 0 retrait
  | { type: 'borrow'; amount: number }
  | { type: 'large_sell'; what: 'property' | 'company' | 'business' | 'small' | 'stake'; id: string } // Grand Large : revendre un bien (stake : id = propriétaire de la SCI)
  | { type: 'holding_mix'; salary: number; dividends: number } // rémunération tirée de la holding (en %)
  | { type: 'struct_cash'; from: 'holding' | 'sci'; amount: number } // > 0 : se verser ; < 0 : apporter en compte courant
  | { type: 'sci_config'; regime?: 'is'; payout?: number; forSale?: number }
  | { type: 'sci_repay'; propertyId: string } // solder le crédit d'un bien de la SCI
  | { type: 'sci_buy'; owner: string; share: number } // acheter des parts de la SCI d'un autre joueur
  | { type: 'repay'; debtId: string; amount: number }
  | { type: 'toggle_insurance' }
  | { type: 'toggle_gli'; propertyId: string }
  | { type: 'casino'; game: CasinoGame; bet?: number; on?: RouletteBet; move?: BjMove | MinesMove; buy?: boolean; mines?: number; tile?: number } // jouer au casino (libre) ; buy : achat du bonus de l'Avalanche Sucrée ; mines, tile : démineur
  | { type: 'renovate'; propertyId: string } // lancer les travaux de rénovation énergétique
  | { type: 'offer_loan'; to: string; amount: number; annualRate: number; months: number }
  | { type: 'answer_offer'; offerId: string; accept: boolean }
  | { type: 'end_turn' }
  | { type: 'timeout' }
  | { type: 'end_game' }
  | { type: 'admin'; op: 'pause' | 'resume' | 'turns' | 'timer' | 'skip' | 'bot'; n?: number; playerId?: string }
  | { type: 'set_connected'; playerId: string; connected: boolean };
