// Cartes originales de « L'Échappée ». Montants en euros, ordres de grandeur réalistes
// (biens situés à Angers, frais de notaire de 7,5 %, crédit sur 20 ans).

import type { Regime } from '../types';

export interface PropertySpec {
  kind: string;
  price: number;
  rent: number;
  charges: number;
  regime: Regime;
  dpe: string;
  years?: number;
}

export interface DealCard {
  id: string;
  size: 'small' | 'big';
  type: 'property' | 'business' | 'stock' | 'scpi' | 'startup_sale' | 'casino';
  title: string;
  text: string;
  property?: PropertySpec;
  business?: { cost: number; cashflow: number };
  stock?: { symbol: string; mult?: number; ipo?: boolean };
  lesson?: string;
  copies?: number;
  place?: string; // lieu sur la carte d'Angers (voir ui/angers)
}

const P = (id: string, size: 'small' | 'big', title: string, text: string, property: PropertySpec, lesson?: string, copies = 1): DealCard =>
  ({ id, size, type: 'property', title, text, property, lesson, copies });
const BZ = (id: string, size: 'small' | 'big', title: string, text: string, cost: number, cashflow: number, lesson?: string, copies = 1): DealCard =>
  ({ id, size, type: 'business', title, text, business: { cost, cashflow }, lesson, copies });
const S = (id: string, title: string, text: string, stock: { symbol: string; mult?: number; ipo?: boolean }, lesson?: string, copies = 1): DealCard =>
  ({ id, size: 'small', type: 'stock', title, text, stock, lesson, copies });

export const DEALS: DealCard[] = [
  // --- Petites affaires : immobilier ---
  P('s-studio-poitiers', 'small', 'Studio étudiant rue Bressigny', 'Studio meublé de 19 m² à deux pas de la Catho, loué toute l\'année.',
    { kind: 'studio', price: 48000, rent: 490, charges: 70, regime: 'lmnp', dpe: 'D' },
    'En meublé (LMNP), l\'amortissement du bien efface l\'impôt sur les loyers pendant des années.', 2),
  P('s-studio-stetienne', 'small', 'Studio à rafraîchir rue Saint-Aubin', 'Vendeur pressé, peinture et sols à refaire. Rendement brut de 13 %.',
    { kind: 'studio', price: 32000, rent: 410, charges: 60, regime: 'lmnp', dpe: 'E' }, 'Un bien à rénover offre un meilleur rendement, avec des travaux et plus de risque de vacance.', 2),
  P('s-t1-limoges', 'small', 'T1 passoire thermique rue Toussaint', 'Très bon prix… mais classé G au DPE.',
    { kind: 'studio', price: 28000, rent: 390, charges: 60, regime: 'nu', dpe: 'G' }, 'Depuis la loi Climat, un logement classé G ne peut plus être mis en location sans travaux.'),
  P('s-parking-lyon', 'small', 'Place de parking sous le Ralliement', 'Place en sous-sol, en plein cœur piéton.',
    { kind: 'parking', price: 16000, rent: 110, charges: 15, regime: 'nu', dpe: '—', years: 15 }, 'Peu de gestion, mais à crédit le flux est souvent négatif : il faut un gros apport.'),
  P('s-box-bordeaux', 'small', 'Box fermé quai des Carmes', 'Box de 15 m², loué à un artisan pour son stock.',
    { kind: 'parking', price: 21000, rent: 160, charges: 20, regime: 'nu', dpe: '—', years: 15 }),
  P('s-coloc-lille', 'small', 'Chambre en colocation rue Plantagenêt', 'Une chambre dans une colocation existante, en copropriété.',
    { kind: 'chambre', price: 39000, rent: 480, charges: 80, regime: 'lmnp', dpe: 'D' }, undefined, 2),
  P('s-studio-mulhouse', 'small', 'Studio occupé rue Saint-Julien', 'Vendu avec son locataire en place depuis 6 ans, très fiable.',
    { kind: 'studio', price: 41000, rent: 470, charges: 75, regime: 'nu', dpe: 'E' }),
  P('s-garage-nantes', 'small', 'Garage et cave rue Marceau', 'Lot de copropriété : garage et cave en sous-sol.',
    { kind: 'parking', price: 14000, rent: 100, charges: 12, regime: 'nu', dpe: '—', years: 15 }),
  P('s-studio-residence', 'small', 'Studio en résidence services, bd du Roi-René', 'Bail commercial avec un gestionnaire : loyer garanti, mais rendement faible.',
    { kind: 'studio', price: 58000, rent: 440, charges: 40, regime: 'lmnp', dpe: 'B' }, 'Rendement faible, mais pas de vacance ni de gestion.'),
  // --- Petites affaires : entreprises ---
  BZ('s-pizza', 'small', 'Distributeur de pizzas rue Chevreul', 'Un distributeur automatique devant une supérette du centre-ville.', 9000, 230),
  BZ('s-laverie-parts', 'small', 'Parts dans une laverie rue Saint-Martin', 'Un ami vend 20 % de sa laverie automatique.', 12000, 290),
  BZ('s-ecommerce', 'small', 'Site e-commerce de niche', 'Une boutique en ligne d\'accessoires de pêche, rentable mais fragile.', 4000, 140, 'Un petit revenu, à surveiller : ce type d\'activité peut décliner vite.'),
  BZ('s-blog', 'small', 'Blog de recettes monétisé', 'Rachat d\'un site de recettes avec 80 000 visites par mois.', 3000, 100),
  BZ('s-sono', 'small', 'Location de matériel de sono', 'Du matériel professionnel loué pour les mariages.', 6000, 200),
  BZ('s-solaire', 'small', 'Panneaux solaires sur un hangar', 'Vous financez une installation et revendez l\'électricité (contrat sur 20 ans).', 7500, 120, 'Faible rendement, mais très stable et sans effort.'),
  // --- Petites affaires : bourse ---
  S('s-biov-4', 'Biovance s\'effondre de 65 %', 'Résultats décevants, le titre s\'écroule.', { symbol: 'BIOV', mult: 0.35 },
    'Acheter quand tout le monde vend… à condition d\'accepter de tout perdre.', 2),
  S('s-biov-10', 'Biovance recule de 15 %', 'Le titre s\'essouffle avant un nouvel essai clinique.', { symbol: 'BIOV', mult: 0.85 }),
  S('s-biov-28', 'Biovance bondit de 120 %', 'Rumeur de rachat par un laboratoire américain.', { symbol: 'BIOV', mult: 2.2 }, 'Vendre sur la rumeur : c\'est le bon moment pour les détenteurs.'),
  S('s-energ-30', 'Énergéa perd 25 %', 'Le prix du gaz baisse, le marché sanctionne Énergéa.', { symbol: 'ENERG', mult: 0.75 }, 'Un dividende stable acheté moins cher, c\'est un meilleur rendement.', 2),
  S('s-energ-48', 'Énergéa gagne 20 %', 'Bons résultats : le titre s\'envole.', { symbol: 'ENERG', mult: 1.2 }),
  S('s-luxe-470', 'Maison Orsel recule de 20 %', 'La demande chinoise ralentit.', { symbol: 'LUXE', mult: 0.8 }),
  S('s-luxe-680', 'Maison Orsel monte de 15 %', 'Ventes record pour les fêtes.', { symbol: 'LUXE', mult: 1.15 }),
  S('s-banq-16', 'Crédit Rhodanien chute de 45 %', 'Inquiétudes sur les créances immobilières.', { symbol: 'BANQ', mult: 0.55 }),
  S('s-banq-36', 'Crédit Rhodanien gagne 20 %', 'Les marges des banques profitent de la hausse des taux.', { symbol: 'BANQ', mult: 1.2 }),
  S('s-monde-dip', 'L\'ETF Monde recule de 12 %', 'Un mois noir sur les marchés mondiaux.', { symbol: 'MONDE', mult: 0.88 },
    'Investir régulièrement, y compris quand ça baisse, lisse le prix d\'achat.', 2),
  S('s-crypto-crash', 'Le panier crypto perd 40 %', 'Une plateforme d\'échange fait faillite.', { symbol: 'CRYPTO', mult: 0.6 }),
  S('s-crypto-moon', 'Le panier crypto s\'envole de 80 %', 'Euphorie générale sur les réseaux sociaux.', { symbol: 'CRYPTO', mult: 1.8 }, 'Un actif sans revenu ne vaut que ce qu\'un autre acceptera de payer.'),
  S('s-nova-ipo', 'Introduction en bourse : Novalis', 'La jeune pousse d\'IA Novalis entre en bourse. Vous êtes seul·e à pouvoir souscrire avant son premier mois de cotation : une chance sur deux que le cours s\'envole, une sur deux qu\'il s\'effondre.',
    { symbol: 'NOVA', ipo: true }, 'Une introduction en bourse est un pari : le prix d\'entrée est fixé par les vendeurs, pas par le marché.'),
  { id: 's-startup-sale', size: 'small', type: 'startup_sale', title: 'Vente de la start-up de votre ami',
    text: 'Un grand groupe veut racheter la start-up dans laquelle vous avez investi : il offre 5 fois sa valeur actuelle. Vendez-vous vos parts ?',
    lesson: 'Revendre, c\'est encaisser tout de suite un gros capital, mais renoncer aux dividendes futurs. La plus-value est soumise à la flat tax de 30 %.', copies: 2 },
  { id: 's-casino', size: 'small', type: 'casino', title: 'Des parts dans le futur casino d\'Angers',
    text: 'Un groupe construit un casino au bord de la Maine et cherche des associés. Pour 10 000 €, vous touchez 10 % de chaque mise perdue par les joueurs : machine à sous, black jack et roulette.',
    lesson: 'Au casino, les règles donnent toujours un petit avantage à la maison : sur des milliers de parties, c\'est elle qui gagne. Mieux vaut être actionnaire que joueur.', copies: 3 },
  { id: 's-scpi', size: 'small', type: 'scpi', title: 'Collecte ouverte : SCPI Pierre Rendement',
    text: 'Achetez des parts à 200 € : bureaux, commerces et entrepôts loués partout en Europe. Distribution ≈ 5 %/an.',
    stock: { symbol: 'SCPI' }, lesson: 'Immobilier sans gestion, accessible avec peu d\'argent. Mais les frais d\'entrée (10 %) se paient à la revente.', copies: 2 },

  // --- Grosses affaires : immobilier ---
  P('b-immeuble-roubaix', 'big', 'Immeuble de 4 logements rue Saint-Évroult', 'Loué vide à des locataires en place. Toiture refaite.',
    { kind: 'immeuble', price: 240000, rent: 2990, charges: 550, regime: 'nu', dpe: 'D' }, 'En location nue, l\'impôt sur les loyers peut manger la moitié du cash-flow.'),
  P('b-t2-angers', 'big', 'T2 rue Saint-Laud', 'Centre-ville piéton : bel emplacement, bonne revente, faible rendement.',
    { kind: 't2', price: 95000, rent: 750, charges: 120, regime: 'lmnp', dpe: 'C' }, 'Un bien « patrimonial » : il s\'apprécie, mais rapporte peu chaque mois.', 2),
  P('b-t3-clermont', 'big', 'T3 familial bd du Maréchal-Foch', 'Proche du tram, loué à une famille.',
    { kind: 't3', price: 120000, rent: 980, charges: 160, regime: 'nu', dpe: 'D' }),
  P('b-maison-stquentin', 'big', 'Maison divisée en 2 logements dans la Doutre', 'Deux logements meublés indépendants.',
    { kind: 'maison2', price: 135000, rent: 1550, charges: 250, regime: 'lmnp', dpe: 'E' }, undefined, 2),
  P('b-immeuble-stetienne', 'big', 'Immeuble de 6 lots rue Hanneloup', 'Entièrement meublé, quartier de la Catho. Rendement brut de 14 %.',
    { kind: 'immeuble', price: 310000, rent: 4260, charges: 800, regime: 'lmnp', dpe: 'D' }, 'L\'effet de levier : avec 54 000 € d\'apport, vous contrôlez un bien de 310 000 €.'),
  P('b-immeuble-mulhouse', 'big', 'Immeuble de 8 lots rue Montauban', 'Gros rendement, mais classé F : à surveiller.',
    { kind: 'immeuble', price: 380000, rent: 5290, charges: 1000, regime: 'lmnp', dpe: 'F' }),
  P('b-murs-boulangerie', 'big', 'Murs d\'une boulangerie place Sainte-Croix', 'Bail commercial de 9 ans, le locataire paie la taxe foncière.',
    { kind: 'commerce', price: 180000, rent: 1670, charges: 150, regime: 'pro', dpe: '—' }, 'Bail commercial : peu de charges et un locataire qui reste longtemps.'),
  P('b-coloc-lille', 'big', 'Colocation de 5 chambres rue du Mail', 'Maison entière transformée en colocation haut de gamme.',
    { kind: 'immeuble', price: 260000, rent: 3160, charges: 450, regime: 'lmnp', dpe: 'C' }),
  P('b-immeuble-havre', 'big', 'Immeuble mixte rue Baudrière', '6 appartements et un commerce en rez-de-chaussée.',
    { kind: 'immeuble', price: 450000, rent: 5750, charges: 1100, regime: 'lmnp', dpe: 'D' }),
  P('b-gites', 'big', 'Trois gîtes au bord de la Loire', 'À vingt minutes d\'Angers. Location saisonnière, forte demande l\'été.',
    { kind: 'gite', price: 220000, rent: 2420, charges: 600, regime: 'lmnp', dpe: 'D' }),
  P('b-parking-silo', 'big', 'Parking de 40 places rue de la Roë', 'Parking aérien en centre-ville, abonnements mensuels.',
    { kind: 'parking', price: 400000, rent: 4370, charges: 500, regime: 'nu', dpe: '—', years: 15 }, 'Sur 15 ans, les mensualités sont lourdes : vérifiez le flux avant de signer.'),
  // --- Grosses affaires : entreprises ---
  BZ('b-boulangerie', 'big', 'Boulangerie-café rue Lenepveu', 'Apport personnel. Le prêt professionnel est déjà déduit du flux.', 45000, 1430, undefined, 2),
  BZ('b-laverie', 'big', 'Laverie en franchise rue d\'Alsace', 'Activité sans salarié, quelques heures par semaine.', 30000, 840),
  BZ('b-camping', 'big', 'Parts d\'un camping 3 étoiles', 'Associé minoritaire d\'un camping au bord du lac de Maine, à Angers.', 60000, 1820),
  BZ('b-agence', 'big', 'Agence immobilière place du Pilori', 'Le fondateur part à la retraite, l\'équipe reste.', 25000, 720),
  BZ('b-lavage', 'big', 'Station de lavage bd Bessonneau', 'Trois pistes haute pression, cartes de fidélité.', 38000, 1040),
  BZ('b-foodtruck', 'big', 'Food-truck de burgers', 'Emplacements réservés sur trois marchés angevins, dont la place Louis-Imbach.', 18000, 550, 'Rendement élevé, mais l\'activité dépend de la météo et de la santé du gérant.'),
  BZ('b-garage', 'big', 'Garage automobile rue de Quatrebarbes', 'Mécanique générale, deux salariés expérimentés.', 50000, 1620),
];

/** Lieu de chaque bien sur la carte d'Angers (tools/angers/places.json). */
const PLACE_OF: Record<string, string> = {
  's-studio-poitiers': 'bressigny', 's-studio-stetienne': 'saint-aubin', 's-t1-limoges': 'toussaint', 's-parking-lyon': 'ralliement',
  's-box-bordeaux': 'carmes', 's-coloc-lille': 'plantagenet', 's-studio-mulhouse': 'saint-julien', 's-garage-nantes': 'marceau',
  's-studio-residence': 'roi-rene', 's-pizza': 'chevreul', 's-laverie-parts': 'saint-martin',
  'b-immeuble-roubaix': 'saint-evroult', 'b-t2-angers': 'saint-laud', 'b-t3-clermont': 'foch', 'b-maison-stquentin': 'doutre',
  'b-immeuble-stetienne': 'hanneloup', 'b-immeuble-mulhouse': 'montauban', 'b-murs-boulangerie': 'sainte-croix', 'b-coloc-lille': 'mail',
  'b-immeuble-havre': 'baudriere', 'b-parking-silo': 'roe', 'b-boulangerie': 'lenepveu', 'b-laverie': 'alsace', 'b-agence': 'pilori',
  'b-lavage': 'bessonneau', 'b-foodtruck': 'imbach', 'b-garage': 'quatrebarbes',
};
for (const d of DEALS) if (PLACE_OF[d.id]) d.place = PLACE_OF[d.id];

export const dealById = (id: string) => DEALS.find((d) => d.id === id)!;

// --- Marché ---
export type MarketEffect =
  | { type: 'sell_property'; kinds: string[]; factor: number }
  | { type: 'sell_business'; maxInvested?: number; factor: number }
  | { type: 'stock'; symbol: string; mult: number }
  | { type: 'all_stocks'; mult: number; crypto: number }
  | { type: 'dividend'; symbol: string; mult: number }
  | { type: 'rate'; delta: number }
  | { type: 'factor'; moves: Record<string, number>; rate?: number; oil?: number; fear?: number }
  | { type: 'dpe_law'; cost: number }
  | { type: 'impayes' }
  | { type: 'irl'; pct: number }
  | { type: 'taxe_fonciere' }
  | { type: 'degat_eaux'; cost: number; kinds: string[] }
  | { type: 'vacance'; kinds: string[] };

export interface MarketCard { id: string; title: string; text: string; effect: MarketEffect; lesson?: string }

export const MARKET: MarketCard[] = [
  { id: 'm-studios-125', title: 'Un investisseur rachète des petites surfaces', text: 'Offre à 125 % de la valeur estimée pour tout studio ou chambre.', effect: { type: 'sell_property', kinds: ['studio', 'chambre'], factor: 1.25 } },
  { id: 'm-studios-140', title: 'Pénurie de logements étudiants', text: 'Une foncière paie 140 % de la valeur estimée des studios.', effect: { type: 'sell_property', kinds: ['studio', 'chambre'], factor: 1.4 } },
  { id: 'm-immeubles-130', title: 'Un promoteur cherche des immeubles', text: 'Offre à 130 % de la valeur estimée pour les immeubles, colocations et maisons divisées.', effect: { type: 'sell_property', kinds: ['immeuble', 'maison2'], factor: 1.3 } },
  { id: 'm-commerce-135', title: 'Un fonds rachète des murs commerciaux', text: '135 % de la valeur estimée pour les murs de commerce.', effect: { type: 'sell_property', kinds: ['commerce'], factor: 1.35 } },
  { id: 'm-parking-150', title: 'Projet de mobilité urbaine', text: 'La métropole rachète parkings et box à 150 % de leur valeur estimée.', effect: { type: 'sell_property', kinds: ['parking'], factor: 1.5 } },
  { id: 'm-familles-120', title: 'Des familles cherchent à acheter', text: '120 % de la valeur estimée pour les T2 et T3.', effect: { type: 'sell_property', kinds: ['t2', 't3'], factor: 1.2 } },
  { id: 'm-gites-130', title: 'Un groupe touristique rachète des gîtes', text: '130 % de la valeur estimée.', effect: { type: 'sell_property', kinds: ['gite'], factor: 1.3 } },
  { id: 'm-petites-ent', title: 'Un repreneur pour les petites entreprises', text: 'Il rachète toute petite entreprise (investissement ≤ 15 000 €) à 3 fois sa mise.', effect: { type: 'sell_business', maxInvested: 15000, factor: 3 } },
  { id: 'm-fonds-ent', title: 'Un fonds d\'investissement fait ses emplettes', text: 'Toutes les entreprises peuvent être revendues à 2,5 fois la mise.', effect: { type: 'sell_business', factor: 2.5 } },
  { id: 'm-biov-ok', title: 'Biovance : essai clinique réussi !', text: 'Le cours est multiplié par 2,5.', effect: { type: 'stock', symbol: 'BIOV', mult: 2.5 } },
  { id: 'm-biov-ko', title: 'Biovance : échec de la phase 3', text: 'Le cours perd 70 %.', effect: { type: 'stock', symbol: 'BIOV', mult: 0.3 }, lesson: 'Ne jamais mettre tous ses œufs dans le même panier.' },
  { id: 'm-energ-div', title: 'Énergéa relève son dividende de 30 %', text: 'Les actionnaires touchent plus chaque mois.', effect: { type: 'dividend', symbol: 'ENERG', mult: 1.3 } },
  { id: 'm-luxe-opa', title: 'Rumeur d\'OPA sur Maison Orsel', text: 'Le cours bondit de 30 %.', effect: { type: 'stock', symbol: 'LUXE', mult: 1.3 } },
  { id: 'm-banq-scandale', title: 'Scandale au Crédit Rhodanien', text: 'Le cours chute de 40 % et le dividende est réduit de moitié.', effect: { type: 'stock', symbol: 'BANQ', mult: 0.6 } },
  { id: 'm-krach', title: 'Krach éclair', text: 'Toutes les actions perdent 20 %, les cryptos 40 %. L\'or et les obligations d\'État servent de refuge.', effect: { type: 'all_stocks', mult: 0.8, crypto: 0.6 }, lesson: 'Les krachs passent ; vendre dans la panique fige la perte.' },
  { id: 'm-euphorie', title: 'Euphorie boursière', text: 'Toutes les actions gagnent 15 %, les cryptos 50 %. Les valeurs refuges sont délaissées.', effect: { type: 'all_stocks', mult: 1.15, crypto: 1.5 } },
  { id: 'm-bce-baisse', title: 'La BCE baisse ses taux', text: 'Le crédit immobilier baisse de 0,4 point. En bourse, les obligations, la SCPI et les valeurs de croissance montent, les banques reculent.', effect: { type: 'rate', delta: -0.004 }, lesson: 'Des taux bas augmentent votre capacité d\'emprunt : c\'est le moment de renégocier.' },
  { id: 'm-bce-hausse', title: 'La BCE remonte ses taux', text: 'Le crédit immobilier augmente de 0,4 point. En bourse, les banques montent ; obligations, SCPI et valeurs de croissance reculent.', effect: { type: 'rate', delta: 0.004 }, lesson: 'Quand les taux montent, le prix des obligations déjà émises baisse : leur coupon devient moins intéressant que celui des nouvelles.' },
  { id: 'm-dpe', title: 'Loi Climat : interdiction des passoires', text: 'Les logements classés G doivent être rénovés (7 000 € par bien, payés automatiquement si possible), sinon ils ne peuvent plus être loués.', effect: { type: 'dpe_law', cost: 7000 } },
  { id: 'm-impayes', title: 'Vague d\'impayés', text: 'Chaque propriétaire sans garantie loyers impayés perd un mois de loyer sur son bien le plus important.', effect: { type: 'impayes' }, lesson: 'La GLI coûte environ 3 % des loyers, mais protège des impayés.' },
  { id: 'm-irl', title: 'Indexation des loyers (IRL)', text: 'Tous les loyers augmentent de 3,5 % (le vôtre aussi si vous êtes locataire).', effect: { type: 'irl', pct: 0.035 } },
  { id: 'm-taxe-fonciere', title: 'Hausse de la taxe foncière', text: 'Chaque propriétaire bailleur paie un mois de charges supplémentaire par bien.', effect: { type: 'taxe_fonciere' } },
  { id: 'm-degat', title: 'Dégât des eaux dans les parties communes', text: 'Chaque propriétaire d\'immeuble paie 2 500 € de franchise par immeuble.', effect: { type: 'degat_eaux', cost: 2500, kinds: ['immeuble', 'maison2'] } },
  { id: 'm-vacance', title: 'Rentrée universitaire décalée', text: 'Les studios et chambres restent vides un mois (la GLI ne couvre pas la vacance).', effect: { type: 'vacance', kinds: ['studio', 'chambre'] } },
  { id: 'm-crypto-reg', title: 'Régulation sévère des cryptos', text: 'Le panier crypto perd 50 %.', effect: { type: 'stock', symbol: 'CRYPTO', mult: 0.5 } },
  { id: 'm-petrole-choc', title: 'Choc pétrolier', text: 'Tensions au Moyen-Orient, le baril s\'envole : Énergéa +15 %, Maison Orsel −5 %, l\'or monte.', effect: { type: 'factor', moves: { ENERG: 1.15, LUXE: 0.95, MONDE: 0.98, OR: 1.04 }, oil: 0.25 }, lesson: 'Une hausse de l\'énergie enrichit les producteurs mais pèse sur tous ceux qui en consomment.' },
  { id: 'm-petrole-chute', title: 'Le pétrole s\'effondre', text: 'L\'OPEP ouvre les vannes : Énergéa −15 %, Maison Orsel +4 %.', effect: { type: 'factor', moves: { ENERG: 0.85, LUXE: 1.04, MONDE: 1.01 }, oil: -0.25 } },
  { id: 'm-crise-banc', title: 'Crise bancaire en Europe', text: 'Une grande banque vacille : Crédit Rhodanien −25 %, ETF Monde −6 %, l\'or +7 %, les obligations d\'État montent.', effect: { type: 'factor', moves: { BANQ: 0.75, MONDE: 0.94, LUXE: 0.96, SCPI: 0.97, OR: 1.07, OBLIG: 1.02 }, fear: 0.5 }, lesson: 'L\'or et les obligations d\'État jouent les amortisseurs quand le système financier tremble.' },
  { id: 'm-fuite-qualite', title: 'Fuite vers la qualité', text: 'Les investisseurs se réfugient dans l\'or (+8 %) et les emprunts d\'État ; cryptos et valeurs spéculatives reculent.', effect: { type: 'factor', moves: { OR: 1.08, OBLIG: 1.03, CRYPTO: 0.85, BIOV: 0.9, NOVA: 0.9, MONDE: 0.97 }, fear: 0.3 } },
  { id: 'm-chine', title: 'La Chine relance sa consommation', text: 'Plan de relance géant : Maison Orsel +15 %, ETF Monde +3 %, Énergéa +4 %.', effect: { type: 'factor', moves: { LUXE: 1.15, MONDE: 1.03, ENERG: 1.04 } } },
  { id: 'm-ia-fievre', title: 'Fièvre de l\'intelligence artificielle', text: 'Tout ce qui touche à l\'innovation s\'envole : Novalis +35 % (si elle est cotée), Biovance +8 %, cryptos +12 %.', effect: { type: 'factor', moves: { NOVA: 1.35, BIOV: 1.08, CRYPTO: 1.12, MONDE: 1.03 } } },
  { id: 'm-inflation', title: 'Inflation plus forte que prévu', text: 'Les marchés parient sur des taux plus hauts : taux longs +0,3 point, crédit immobilier aussi. Obligations et valeurs de croissance reculent, banques et or montent.', effect: { type: 'factor', moves: { OR: 1.04 }, rate: 0.003 } },
  { id: 'm-desinflation', title: 'L\'inflation reflue enfin', text: 'Les taux longs baissent de 0,3 point, le crédit immobilier aussi. Obligations, SCPI et valeurs de croissance montent.', effect: { type: 'factor', moves: { OR: 0.98 }, rate: -0.003 } },
];

export const marketById = (id: string) => MARKET.find((m) => m.id === id)!;

// --- Imprévus ---
export interface ImprevuCard {
  id: string;
  title: string;
  text: string;
  cost?: number;
  salaryPct?: number;
  perChild?: number;
  health?: boolean; // la prévoyance rembourse 80 %
  extraCost?: number; // dépense mensuelle permanente
  ifRevolving?: boolean; // ne coûte que si le joueur a un découvert ou un crédit renouvelable
  lesson?: string;
}

export const IMPREVUS: ImprevuCard[] = [
  { id: 'i-tel', title: 'Téléphone cassé', text: 'Écran explosé, il faut le remplacer.', cost: 450 },
  { id: 'i-voiture', title: 'Panne de voiture', text: 'Embrayage à changer.', cost: 780 },
  { id: 'i-dentiste', title: 'Couronne dentaire', text: 'Le reste à charge pique.', cost: 900, health: true },
  { id: 'i-lunettes', title: 'Nouvelles lunettes', text: 'Votre vue a baissé.', cost: 420, health: true },
  { id: 'i-vacances', title: 'Vacances d\'été', text: 'Deux semaines au bord de la mer.', salaryPct: 0.5, lesson: 'Les loisirs comptent, mais prévoyez-les dans votre budget.' },
  { id: 'i-mariage', title: 'Mariage d\'un ami', text: 'Cadeau, tenue et enterrement de vie de célibataire.', cost: 450 },
  { id: 'i-lave-linge', title: 'Lave-linge en panne', text: 'Réparation impossible.', cost: 520 },
  { id: 'i-amende', title: 'Excès de vitesse', text: 'Flashé à 92 au lieu de 80.', cost: 135 },
  { id: 'i-rentree', title: 'Rentrée scolaire', text: 'Fournitures, cartable, vêtements.', perChild: 180 },
  { id: 'i-anniv', title: 'Anniversaires des enfants', text: 'Cadeaux et goûters.', perChild: 120 },
  { id: 'i-hospi', title: 'Hospitalisation', text: 'Dépassements d\'honoraires et chambre individuelle.', cost: 1600, health: true, lesson: 'Une bonne prévoyance évite qu\'un pépin de santé devienne un problème financier.' },
  { id: 'i-ct', title: 'Contrôle technique et pneus', text: 'Contre-visite obligatoire.', cost: 480 },
  { id: 'i-noel', title: 'Noël', text: 'Cadeaux, repas, déplacements.', salaryPct: 0.25 },
  { id: 'i-weekend', title: 'Week-end improvisé', text: 'Vos amis vous embarquent à Barcelone.', cost: 350 },
  { id: 'i-sport', title: 'Abonnement en salle de sport', text: 'Vous vous inscrivez… pour 35 €/mois, sans fin.', extraCost: 35, lesson: 'Les petites dépenses récurrentes pèsent lourd sur le long terme.' },
  { id: 'i-streaming', title: 'Encore un abonnement de streaming', text: 'Une série incontournable : +18 €/mois.', extraCost: 18 },
  { id: 'i-kine', title: 'Accident de ski', text: 'Séances de kiné et attelle.', cost: 650, health: true },
  { id: 'i-fuite', title: 'Fuite d\'eau chez vous', text: 'Franchise de l\'assurance habitation.', cost: 300 },
  { id: 'i-pc', title: 'Ordinateur en panne', text: 'Indispensable pour les papiers administratifs.', cost: 800 },
  { id: 'i-creche', title: 'Frais de garde', text: 'Nounou pendant les vacances scolaires.', perChild: 300 },
  { id: 'i-tv', title: 'Une TV géante en soldes', text: 'Vous craquez.', cost: 699 },
  { id: 'i-charges', title: 'Régularisation de charges', text: 'Votre propriétaire ou votre syndic réclame un complément.', cost: 380 },
  { id: 'i-veto', title: 'Le chat est malade', text: 'Facture du vétérinaire.', cost: 340 },
  { id: 'i-agios', title: 'Agios et frais bancaires', text: 'Votre découvert et votre crédit renouvelable coûtent des frais.', cost: 90, ifRevolving: true },
  { id: 'i-velo', title: 'Vélo volé', text: 'Il faut en racheter un pour aller au travail.', cost: 420 },
];

export const imprevuById = (id: string) => IMPREVUS.find((m) => m.id === id)!;

// --- Événements de vie et cases à choix ---
export type Effect =
  | { cash: number }
  | { cashSalaryMonths: number }
  | { salaryPct: number }
  | { extraCost: number }
  | { housingRent: number }
  | { debt: { label: string; kind: 'auto' | 'conso' | 'revolving'; balance: number; payment: number; rate: number } }
  | { unemployed: number }
  | { skip: number }
  | { gamble: { chance: number; win: Effect[]; text: string } }
  | { etf: number }
  | { drawDeal: 'small' | 'big' }
  | { donate: true }
  | { renegotiate: true }
  | { formation: true }
  | { largeDonate: true }
  | { business: { name: string; invested: number; cashflow: number; startup?: boolean } };

export interface ChoiceOption { label: string; detail?: string; effects: Effect[] }
export interface ChoiceCard { id: string; title: string; text: string; options: ChoiceOption[]; botPick?: number; lesson?: string }

export const VIE: ChoiceCard[] = [
  { id: 'v-heritage', title: 'Héritage', text: 'Une grand-tante vous lègue une partie de ses économies.', options: [{ label: 'Recevoir 9 000 €', effects: [{ cash: 9000 }] }] },
  { id: 'v-loa', title: 'Une voiture neuve en LOA ?', text: 'Votre concessionnaire reprend votre voiture 3 000 € et propose une neuve à 290 €/mois sur 4 ans.',
    options: [{ label: 'Signer', detail: '+3 000 € maintenant, 290 €/mois pendant 4 ans', effects: [{ cash: 3000 }, { debt: { label: 'LOA voiture neuve', kind: 'auto', balance: 12500, payment: 290, rate: 0.06 } }] },
      { label: 'Garder ma voiture', effects: [] }], botPick: 1, lesson: 'Une voiture neuve est un passif : elle sort de l\'argent de votre poche chaque mois.' },
  { id: 'v-augmentation', title: 'Augmentation annuelle', text: 'Votre travail est reconnu.', options: [{ label: '+3 % de salaire', effects: [{ salaryPct: 0.03 }] }] },
  { id: 'v-rupture', title: 'Rupture conventionnelle', text: 'Votre employeur propose de partir avec 4 mois de salaire, puis vous toucherez l\'ARE pendant 6 mois.',
    options: [{ label: 'Accepter', detail: '+4 mois de salaire, chômage 6 mois', effects: [{ cashSalaryMonths: 4 }, { unemployed: 6 }] },
      { label: 'Refuser', effects: [] }], botPick: 1 },
  { id: 'v-startup', title: 'La start-up d\'un ami', text: 'Il vous propose d\'entrer au capital pour 5 000 €. Une chance sur trois de devenir une belle entreprise.',
    options: [{ label: 'Investir 5 000 €', effects: [{ cash: -5000 }, { gamble: { chance: 1 / 3, text: 'La start-up décolle : vous touchez 450 €/mois de dividendes, et elle grandira chaque année !', win: [{ business: { name: 'Start-up de votre ami', invested: 5000, cashflow: 450, startup: true } }] } }] },
      { label: 'Décliner', effects: [] }], botPick: 1, lesson: 'Dans le capital-risque, la plupart des paris échouent : n\'investissez que ce que vous pouvez perdre.' },
  { id: 'v-mutation', title: 'Mutation à Paris', text: 'Un poste à Paris : +15 % de salaire, mais un loyer plus cher de 450 €/mois.',
    options: [{ label: 'Accepter la mutation', effects: [{ salaryPct: 0.15 }, { housingRent: 450 }] }, { label: 'Rester', effects: [] }], botPick: 1 },
  { id: 'v-mariage', title: 'Vous vous mariez !', text: 'Quelle fête voulez-vous ?',
    options: [{ label: 'Grand mariage', detail: '9 000 €', effects: [{ cash: -9000 }] }, { label: 'Fête simple entre proches', detail: '2 500 €', effects: [{ cash: -2500 }] }], botPick: 1 },
  { id: 'v-revolving', title: 'Crédit renouvelable « offert »', text: 'Votre enseigne préférée vous propose 3 000 € tout de suite, remboursables à 19 % par an.',
    options: [{ label: 'Accepter', effects: [{ cash: 3000 }, { debt: { label: 'Crédit renouvelable', kind: 'revolving', balance: 3000, payment: 90, rate: 0.19 } }] }, { label: 'Refuser', effects: [] }],
    botPick: 1, lesson: 'Le crédit renouvelable est l\'une des dettes les plus chères qui soient.' },
  { id: 'v-promotion', title: 'Promotion', text: 'Un poste de responsable : +10 % de salaire, mais plus de frais (repas, tenue, trajets) : +120 €/mois.',
    options: [{ label: 'Accepter', effects: [{ salaryPct: 0.1 }, { extraCost: 120 }] }, { label: 'Refuser', effects: [] }], botPick: 0 },
  { id: 'v-loto', title: 'Petit gain au loto', text: 'Cinq bons numéros !', options: [{ label: 'Encaisser 2 500 €', effects: [{ cash: 2500 }] }] },
  { id: 'v-impots', title: 'Trop-perçu d\'impôt', text: 'Le prélèvement à la source était trop élevé.', options: [{ label: 'Recevoir 600 €', effects: [{ cash: 600 }] }] },
  { id: 'v-ppv', title: 'Prime de partage de la valeur', text: '1 200 € de prime : la toucher, ou la placer sur le plan d\'épargne salariale avec un abondement de 15 % ?',
    options: [{ label: 'Toucher 1 200 €', effects: [{ cash: 1200 }] }, { label: 'Placer (1 380 € en ETF Monde)', effects: [{ etf: 1380 }] }], botPick: 1,
    lesson: 'L\'abondement de l\'employeur, c\'est un rendement immédiat de 15 %.' },
  { id: 'v-chaudiere', title: 'Chaudière en panne', text: 'Remplacement par une pompe à chaleur : 4 500 €, dont 2 500 € d\'aides publiques.',
    options: [{ label: 'Payer 2 000 €', effects: [{ cash: -2000 }] }] },
  { id: 'v-voisin', title: 'Votre voisin vend son bien', text: 'Il préfère vendre sans agence à quelqu\'un qu\'il connaît.',
    options: [{ label: 'Voir l\'affaire', effects: [{ drawDeal: 'big' }] }, { label: 'Pas intéressé', effects: [] }], botPick: 0 },
  { id: 'v-formation-employeur', title: 'Formation proposée par l\'employeur', text: '+5 % de salaire, mais vous passez votre prochain tour en formation.',
    options: [{ label: 'Accepter', effects: [{ salaryPct: 0.05 }, { skip: 1 }] }, { label: 'Refuser', effects: [] }], botPick: 0 },
];

// Cartes « cases » (choix déclenchés par la case elle-même)
export const CELL_CHOICES: Record<string, ChoiceCard> = {
  'c-don': { id: 'c-don', title: 'Don à une association', text: 'Donnez 10 % de vos revenus d\'un mois. 66 % vous reviendront en fin d\'année en réduction d\'impôt, dans la limite de votre impôt sur le revenu. Pendant 3 tours, vous choisirez de lancer 1 ou 2 dés pour viser la case qui vous intéresse.',
    options: [{ label: 'Faire un don', effects: [{ donate: true }] }, { label: 'Pas ce mois-ci', effects: [] }], botPick: 1 },
  'c-banque': { id: 'c-banque', title: 'Rendez-vous à la banque', text: 'Si le taux du marché est inférieur d\'au moins 0,7 point à celui de vos crédits immobiliers, vous pouvez les renégocier (frais : 1 % du capital restant).',
    options: [{ label: 'Renégocier mes crédits', effects: [{ renegotiate: true }] }, { label: 'Tout va bien', effects: [] }], botPick: 0,
    lesson: 'Renégocier un crédit quand les taux baissent réduit vos mensualités sans rien changer d\'autre.' },
  'c-formation': { id: 'c-formation', title: 'Formation qualifiante', text: 'Une formation coûte environ un mois de salaire ; le CPF en prend 1 500 € à sa charge. Gain : +7 % de salaire pour toujours.',
    options: [{ label: 'Me former', effects: [{ formation: true }] }, { label: 'Pas maintenant', effects: [] }], botPick: 0,
    lesson: 'Le premier investissement, c\'est vous-même : vos compétences augmentent votre revenu actif.' },
  'c-large-don': { id: 'c-large-don', title: 'Mécénat', text: 'Donnez 10 % de votre rente mensuelle. Ensuite, vous choisirez de lancer 1, 2 ou 3 dés à chaque tour.',
    options: [{ label: 'Donner', effects: [{ largeDonate: true }] }, { label: 'Non merci', effects: [] }], botPick: 0 },
};

export const choiceById = (id: string): ChoiceCard => CELL_CHOICES[id] ?? VIE.find((v) => v.id === id)!;
