// Tutoriel en popup, proposé au début de chaque partie. On peut le passer à tout moment
// et le rouvrir depuis le menu ⋯.

import { useEffect, useState } from 'preact/hooks';
import { Glyph, type GlyphName } from './icons';

type Step = { glyph: GlyphName; title: string; body: preact.ComponentChildren };

const STEPS: Step[] = [
  {
    glyph: 'boussole',
    title: 'Bienvenue dans L\'Échappée',
    body: (
      <>
        <p>Vous commencez avec un métier, un salaire, des dépenses et des dettes. Vous tournez sur <b>le Manège</b> : vous travaillez pour payer vos factures.</p>
        <p>Votre but : vous en <b>échapper</b> en achetant des actifs qui rapportent sans travailler.</p>
      </>
    ),
  },
  {
    glyph: 'de',
    title: 'Un tour = un trimestre',
    body: (
      <>
        <p>Au début de votre tour, vous touchez <b>3 mois de flux</b> : salaire + revenus passifs − dépenses.</p>
        <p>Lancez le dé et appliquez la case : 💡 Opportunité, 📈 Marché, 💸 Imprévu, 🎲 Vie, 👶 Bébé, 📉 Chômage, 🤝 Don, 🏦 Banque, 🎓 Formation.</p>
        <p class="small muted">La paie tombe à chaque tour : avancer vite ne rapporte rien, c'est la case visée qui compte.</p>
      </>
    ),
  },
  {
    glyph: 'idee',
    title: 'Saisir les opportunités',
    body: (
      <>
        <p>Immobilier, entreprises, actions : chaque achat qui rapporte plus qu'il ne coûte augmente votre <b>revenu passif</b>.</p>
        <p>La banque prête au taux du marché, jusqu'à 35 % d'endettement (45 % pour un locatif qui s'autofinance). Les impôts sont ceux de la vraie vie.</p>
        <p class="small muted">Vous refusez une affaire ? Les autres joueurs peuvent vous racheter le droit de l'acheter aux enchères.</p>
      </>
    ),
  },
  {
    glyph: 'balance',
    title: 'Votre fiche',
    body: (
      <>
        <p>La jauge <b>« Ma liberté financière »</b> compare votre revenu passif net d'impôt à vos dépenses. À 100 %, vous êtes libre.</p>
        <p>Ouvrez <b>Ma fiche</b> pour voir le détail, et <b>Bourse</b> pour acheter ou vendre des titres, placer sur le livret A, emprunter ou rembourser.</p>
        <p class="small muted">Attention au découvert : sous zéro, la banque vous prête à 19 %.</p>
      </>
    ),
  },
  {
    glyph: 'vague',
    title: 'Sortir du Manège',
    body: (
      <>
        <p>Quand votre revenu passif couvre vos dépenses, vous rejoignez <b>le Grand Large</b> et des investisseurs vous apportent un capital.</p>
        <p>Là-bas, vous gagnez en achetant votre <b>projet de vie</b>, ou en augmentant votre rente de l'objectif fixé.</p>
        <p class="small muted">Dès qu'un joueur sort du Manège, le <b>sprint final</b> commence : les autres n'ont plus que quelques tours.</p>
      </>
    ),
  },
  {
    glyph: 'chrono',
    title: 'Finir son tour',
    body: (
      <>
        <p>Une fois la case jouée, vous pouvez encore agir librement, puis appuyez sur <b>Fin du tour ➜</b>.</p>
        <p>Si un minuteur est réglé, les décisions facultatives passent toutes seules à la fin du temps.</p>
        <p class="small muted">Les règles complètes et ce tutoriel restent accessibles à tout moment dans le menu ⋯.</p>
      </>
    ),
  },
];

const seenKey = (code: string) => `echappee-tuto-${code}`;

/** Vrai si le tutoriel a déjà été vu ou passé pour cette partie, sur cet appareil. */
export function tutorialSeen(code: string): boolean {
  try { return localStorage.getItem(seenKey(code)) === '1'; } catch { return false; }
}

function markSeen(code: string) {
  try { localStorage.setItem(seenKey(code), '1'); } catch { /* stockage indisponible : il reviendra au rechargement */ }
}

export function Tutorial({ code, onClose, onRules }: { code: string; onClose: () => void; onRules: () => void }) {
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;
  const close = () => { markSeen(code); onClose(); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((n) => Math.min(STEPS.length - 1, n + 1));
      else if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
      else if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div class="modal-back" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="modal col tuto" role="dialog" aria-modal="true" aria-labelledby="tuto-title">
        <div class="row tuto-head">
          <span class="tiny spacer">Tutoriel · {i + 1}/{STEPS.length}</span>
          <button class="sm ghost" onClick={close}>Passer le tutoriel</button>
        </div>
        <div class="tuto-glyph"><Glyph name={step.glyph} size={34} /></div>
        <h2 id="tuto-title">{step.title}</h2>
        <div class="tuto-body" key={i}>{step.body}</div>
        <div class="tuto-dots" aria-hidden="true">
          {STEPS.map((_, n) => <button class={n === i ? 'on' : ''} tabIndex={-1} onClick={() => setI(n)} />)}
        </div>
        <div class="row tuto-nav">
          <button class="ghost" disabled={i === 0} aria-label="Précédent" onClick={() => setI(i - 1)}>←<span class="hide-sm"> Précédent</span></button>
          <span class="spacer" />
          {last && <button onClick={() => { close(); onRules(); }}>Règles</button>}
          <button class="primary" autoFocus onClick={() => (last ? close() : setI(i + 1))}>{last ? 'C\'est parti !' : 'Suivant →'}</button>
        </div>
      </div>
    </div>
  );
}
