// Métiers de départ. Salaires nets mensuels avant impôt sur le revenu, ordres de grandeur
// français (médianes indicatives). Les dettes sont exprimées en capital restant dû + mensualité.

export interface Profession {
  id: string;
  name: string;
  emoji: string;
  salary: number;
  housing: { type: 'loyer'; rent: number } | { type: 'credit'; payment: number; balance: number; value: number };
  student?: { payment: number; balance: number };
  car?: { payment: number; balance: number };
  conso?: { payment: number; balance: number };
  lifeCost: number;
  childCost: number;
  savings: number;
  blurb: string;
}

export const PROFESSIONS: Profession[] = [
  { id: 'aide-soignant', name: 'Aide-soignant·e', emoji: '🩺', salary: 1950, housing: { type: 'loyer', rent: 620 },
    car: { payment: 160, balance: 5800 }, conso: { payment: 60, balance: 1500 }, lifeCost: 640, childCost: 320, savings: 6000,
    blurb: 'Petit salaire, mais petites dépenses : chaque euro de rente compte double.' },
  { id: 'boulanger', name: 'Boulanger·e', emoji: '🥖', salary: 2100, housing: { type: 'loyer', rent: 650 },
    car: { payment: 180, balance: 6500 }, lifeCost: 700, childCost: 330, savings: 7000,
    blurb: 'Levé tôt, peu de dettes. Un bon point de départ.' },
  { id: 'agriculteur', name: 'Agriculteur·rice', emoji: '🚜', salary: 2000, housing: { type: 'credit', payment: 450, balance: 80000, value: 150000 },
    car: { payment: 200, balance: 7000 }, lifeCost: 620, childCost: 330, savings: 14000,
    blurb: 'Propriétaire de sa maison, de l\'épargne de côté, un revenu modeste.' },
  { id: 'professeur', name: 'Professeur·e des écoles', emoji: '📚', salary: 2300, housing: { type: 'credit', payment: 580, balance: 115000, value: 185000 },
    car: { payment: 130, balance: 4500 }, lifeCost: 700, childCost: 350, savings: 10000,
    blurb: 'Emploi stable : la banque vous aime, mais votre capacité d\'emprunt est déjà entamée.' },
  { id: 'infirmier', name: 'Infirmier·ère', emoji: '💉', salary: 2400, housing: { type: 'loyer', rent: 720 },
    car: { payment: 220, balance: 8000 }, conso: { payment: 90, balance: 2500 }, lifeCost: 780, childCost: 360, savings: 8000,
    blurb: 'Locataire, quelques crédits à la consommation qui grignotent la paie.' },
  { id: 'technicien', name: 'Technicien·ne de maintenance', emoji: '🔧', salary: 2500, housing: { type: 'loyer', rent: 700 },
    car: { payment: 250, balance: 9000 }, lifeCost: 820, childCost: 360, savings: 9000,
    blurb: 'Revenu correct, dépenses maîtrisées.' },
  { id: 'artisan', name: 'Artisan·e électricien·ne', emoji: '⚡', salary: 2900, housing: { type: 'credit', payment: 700, balance: 140000, value: 220000 },
    car: { payment: 250, balance: 10000 }, lifeCost: 900, childCost: 390, savings: 12000,
    blurb: 'Indépendant : bon revenu, utilitaire à crédit et maison à payer.' },
  { id: 'commercial', name: 'Commercial·e', emoji: '💼', salary: 3000, housing: { type: 'loyer', rent: 850 },
    car: { payment: 350, balance: 14000 }, conso: { payment: 150, balance: 4000 }, lifeCost: 1000, childCost: 400, savings: 6000,
    blurb: 'Gagne bien, dépense beaucoup : le piège du train de vie.' },
  { id: 'developpeur', name: 'Développeur·se', emoji: '💻', salary: 3500, housing: { type: 'loyer', rent: 1000 },
    conso: { payment: 120, balance: 3000 }, lifeCost: 1150, childCost: 430, savings: 18000,
    blurb: 'Pas de voiture, une belle épargne : prêt à investir.' },
  { id: 'ingenieur', name: 'Ingénieur·e', emoji: '📐', salary: 3800, housing: { type: 'loyer', rent: 1050 },
    student: { payment: 250, balance: 18000 }, car: { payment: 300, balance: 12000 }, lifeCost: 1200, childCost: 450, savings: 16000,
    blurb: 'Bon salaire, mais un prêt étudiant à solder.' },
  { id: 'pharmacien', name: 'Pharmacien·ne', emoji: '💊', salary: 4200, housing: { type: 'credit', payment: 1050, balance: 210000, value: 310000 },
    student: { payment: 150, balance: 11000 }, car: { payment: 250, balance: 10000 }, lifeCost: 1350, childCost: 480, savings: 12000,
    blurb: 'Revenu confortable, grosse maison à crédit.' },
  { id: 'avocat', name: 'Avocat·e', emoji: '⚖️', salary: 4800, housing: { type: 'loyer', rent: 1500 },
    student: { payment: 300, balance: 20000 }, car: { payment: 400, balance: 18000 }, lifeCost: 1650, childCost: 520, savings: 8000,
    blurb: 'Loyer de centre-ville et voiture de standing : il faut tenir le rang.' },
  { id: 'medecin', name: 'Médecin généraliste', emoji: '🩻', salary: 6500, housing: { type: 'credit', payment: 1500, balance: 300000, value: 430000 },
    student: { payment: 300, balance: 22000 }, car: { payment: 450, balance: 20000 }, lifeCost: 2100, childCost: 600, savings: 10000,
    blurb: 'Très bon revenu, très endetté, impôts élevés. Le salaire ne suffit pas à se libérer.' },
  { id: 'pilote', name: 'Pilote de ligne', emoji: '✈️', salary: 8000, housing: { type: 'credit', payment: 1900, balance: 380000, value: 540000 },
    car: { payment: 500, balance: 24000 }, lifeCost: 2600, childCost: 650, savings: 20000,
    blurb: 'Le plus gros salaire… et le plus gros train de vie.' },
];

export const professionById = (id: string) => PROFESSIONS.find((p) => p.id === id)!;
