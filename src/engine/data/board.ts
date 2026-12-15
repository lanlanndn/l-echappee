// Plateaux. Le Manège : 24 cases, 1 tour = 1 trimestre (3 mois de paie en début de tour).
// Le Grand Large : 28 cases d'entreprises, de projets de vie et d'aléas de la fortune.

export type ManegeCell =
  | 'deal' | 'market' | 'imprevu' | 'vie' | 'bebe' | 'chomage' | 'don' | 'banque' | 'formation';

export const MANEGE: ManegeCell[] = [
  'deal', 'imprevu', 'deal', 'market', 'vie', 'deal', 'don', 'deal',
  'imprevu', 'banque', 'deal', 'market', 'chomage', 'deal', 'vie', 'deal',
  'imprevu', 'formation', 'deal', 'market', 'bebe', 'deal', 'imprevu', 'deal',
];

export const MANEGE_INFO: Record<ManegeCell, { label: string; icon: string; color: string; help: string }> = {
  deal: { label: 'Opportunité', icon: '💡', color: '#3E8E5E', help: 'Piochez une petite ou une grosse affaire, puis achetez-la ou mettez-la aux enchères.' },
  market: { label: 'Marché', icon: '📈', color: '#3B6EA8', help: 'Un événement de marché : des acheteurs se présentent, les cours bougent, les lois changent.' },
  imprevu: { label: 'Imprévu', icon: '💸', color: '#C4573E', help: 'Une dépense obligatoire. La prévoyance réduit les frais de santé.' },
  vie: { label: 'Vie', icon: '🎲', color: '#C98A1E', help: 'Un événement de vie, souvent avec un choix à faire.' },
  bebe: { label: 'Bébé', icon: '👶', color: '#C98A1E', help: 'Un enfant de plus (3 au maximum) : dépenses en hausse, impôt en baisse (quotient familial).' },
  chomage: { label: 'Chômage', icon: '📉', color: '#6B6F76', help: 'Perte d\'emploi : vous touchez l\'ARE (≈ 72 % du net) pendant 6 mois, 9 en récession.' },
  don: { label: 'Don', icon: '🤝', color: '#6F5B8C', help: 'Donnez 10 % de vos revenus : 66 % vous reviennent en réduction d\'impôt (dans la limite de votre impôt), et pendant 3 tours vous choisissez 1 ou 2 dés pour viser une case.' },
  banque: { label: 'Banque', icon: '🏦', color: '#6F5B8C', help: 'Rendez-vous avec votre conseiller : renégociez vos crédits si les taux ont baissé.' },
  formation: { label: 'Formation', icon: '🎓', color: '#6F5B8C', help: 'Investissez en vous-même : +7 % de salaire, le CPF paie une partie.' },
};

export interface LargeBusiness { kind: 'business'; name: string; cost: number; cashflow: number; dice?: number[]; cashWin?: number; icon: string; place?: string }
export interface LargeDreamCell { kind: 'dream'; dreamId: string }
export interface LargeEvent { kind: 'don' | 'controle' | 'proces' | 'divorce' | 'krach' }
export type LargeCell = LargeBusiness | LargeDreamCell | LargeEvent;

export interface Dream { id: string; name: string; cost: number; icon: string }

export const DREAMS: Dream[] = [
  { id: 'voilier', name: 'Tour du monde en voilier', cost: 150000, icon: '⛵' },
  { id: 'cirque', name: 'Ouvrir une école de cirque', cost: 120000, icon: '🎪' },
  { id: 'chateau', name: 'Restaurer un château en Anjou', cost: 400000, icon: '🏰' },
  { id: 'ong', name: 'Fonder une ONG pour l\'eau potable', cost: 200000, icon: '💧' },
  { id: 'vignoble', name: 'Un vignoble en bord de Loire', cost: 300000, icon: '🍇' },
  { id: 'refuge', name: 'Un refuge pour animaux', cost: 100000, icon: '🐾' },
  { id: 'jeu', name: 'Un studio de jeu vidéo indépendant', cost: 180000, icon: '🎮' },
  { id: 'chalet', name: 'Un chalet en montagne pour toute la famille', cost: 250000, icon: '🏔️' },
];

const B = (name: string, cost: number, cashflow: number, icon: string, extra: Partial<LargeBusiness> = {}): LargeBusiness =>
  ({ kind: 'business', name, cost, cashflow, icon, ...extra });
const D = (dreamId: string): LargeDreamCell => ({ kind: 'dream', dreamId });

export const LARGE: LargeCell[] = [
  B('Chaîne de boulangeries bio', 100000, 5000, '🥐'), D('voilier'),
  B('Parc photovoltaïque', 250000, 11000, '☀️'), { kind: 'don' },
  B('Résidence étudiante rue Delaage', 175000, 8500, '🏢', { place: 'delaage' }), D('cirque'),
  B('Réseau de laveries', 75000, 3500, '🧺'), { kind: 'controle' },
  B('Brevet médical (dé : 5 ou 6)', 50000, 6000, '🧬', { dice: [5, 6] }), D('chateau'),
  B('Studio d\'animation rue de l\'Aubrière', 120000, 6000, '🎞️', { place: 'aubriere' }), B('Hôtel de charme face au château', 300000, 13000, '🏨', { place: 'kennedy' }),
  { kind: 'proces' }, D('ong'),
  B('Franchise de salles de sport', 150000, 7000, '🏋️'), B('Film indépendant (dé : 6)', 40000, 5000, '🎬', { dice: [6] }),
  D('vignoble'), { kind: 'krach' },
  B('Domaine viticole en fermage', 200000, 8000, '🍷'), B('Clinique vétérinaire rue Grandet', 125000, 6500, '🐕', { place: 'grandet' }),
  D('refuge'), { kind: 'divorce' },
  B('Start-up d\'IA (dé : 5 ou 6, revente)', 75000, 0, '🤖', { dice: [5, 6], cashWin: 500000 }), B('Galerie commerciale des Halles', 400000, 18000, '🛍️', { place: 'halles' }),
  D('jeu'), B('Marina', 220000, 9500, '⚓'),
  B('Usine de recyclage', 350000, 15000, '♻️'), D('chalet'),
];

/** Petites affaires du Grand Large : piochées à chaque case entreprise, comme alternative plus abordable. */
export interface SmallAffair { id: string; name: string; cost: number; cashflow: number; icon: string; place?: string }

export const LARGE_SMALL: SmallAffair[] = [
  { id: 'foodtruck', name: 'Food-truck place de la République', cost: 20000, cashflow: 900, icon: '🚚', place: 'republique' },
  { id: 'distrib', name: 'Distributeurs automatiques', cost: 25000, cashflow: 1100, icon: '🥤' },
  { id: 'appli', name: 'Application mobile rentable', cost: 28000, cashflow: 1300, icon: '📱' },
  { id: 'scpi', name: 'Parts de SCPI de bureaux', cost: 30000, cashflow: 1200, icon: '🏬' },
  { id: 'gite', name: 'Gîte rural en Anjou', cost: 35000, cashflow: 1600, icon: '🏡' },
  { id: 'parking', name: 'Parking souterrain de 10 places, square Jean-Monnet', cost: 40000, cashflow: 1800, icon: '🅿️', place: 'jean-monnet' },
  { id: 'local', name: 'Local commercial loué rue des Poëliers', cost: 45000, cashflow: 2000, icon: '🏪', place: 'poeliers' },
  { id: 'soutien', name: 'Soutien scolaire en franchise, rue David-d\'Angers', cost: 50000, cashflow: 2300, icon: '📚', place: 'david-d-angers' },
  { id: 'creche', name: 'Micro-crèche rue Saint-Maurille', cost: 55000, cashflow: 2500, icon: '🧸', place: 'saint-maurille' },
  { id: 'bornes', name: 'Bornes de recharge électrique', cost: 60000, cashflow: 2700, icon: '🔌' },
];

export const LARGE_EVENT_INFO: Record<LargeEvent['kind'], { label: string; icon: string; help: string }> = {
  don: { label: 'Mécénat', icon: '🤝', help: 'Donnez 10 % de votre rente mensuelle : vous choisirez ensuite 1, 2 ou 3 dés à chaque tour.' },
  controle: { label: 'Contrôle fiscal', icon: '🧾', help: 'Redressement et pénalités : 8 mois de votre rente de départ. Il vous reste jusqu\'à la fin du tour pour vendre de quoi payer ; sinon, vente forcée, et si cela ne suffit pas, retour au Manège.' },
  proces: { label: 'Procès', icon: '⚖️', help: 'Un litige commercial tourne mal : 12 mois de votre rente de départ en dommages et intérêts. Il vous reste jusqu\'à la fin du tour pour vendre de quoi payer ; sinon, vente forcée, puis retour au Manège.' },
  divorce: { label: 'Divorce', icon: '💔', help: 'Prestation compensatoire : 20 mois de votre rente de départ. Il vous reste jusqu\'à la fin du tour pour vendre de quoi payer ; sinon, vente forcée, puis retour au Manège.' },
  krach: { label: 'Krach', icon: '📉', help: 'Krach boursier pour tout le monde : les actions perdent 20 %, les cryptos 40 %.' },
};
