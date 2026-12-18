import { useEffect, useRef, useState } from 'preact/hooks';
import type { Action, GameState, Player } from '../engine/types';
import { computeSheet, fmt } from '../engine/finance';
import { professionById } from '../engine/data/professions';
import { JobLabel } from './Hud';
import { DREAMS } from '../engine/data/board';
import { playerById, ranking, turnLabel } from '../engine/game';
import type { ChatMsg } from '../net/session';
import { pct } from './hooks';

type Act = (a: Action) => Promise<void>;

export function Players({ s, me, act, onView }: { s: GameState; me: string; act: Act; onView: (id: string) => void }) {
  const cur = s.order[s.current];
  const meP = playerById(s, me);
  const offersForMe = s.offers.filter((o) => o.to === me);
  return (
    <div class="col">
      {offersForMe.map((o) => (
        <div class="card col">
          <b>🤝 {playerById(s, o.from)?.name} vous propose un prêt</b>
          <span class="small">{fmt(o.amount)} à {(o.annualRate * 100).toFixed(1).replace('.', ',')} % sur {o.months} mois.</span>
          <div class="row">
            <button class="primary sm" onClick={() => act({ type: 'answer_offer', offerId: o.id, accept: true })}>Accepter</button>
            <button class="sm" onClick={() => act({ type: 'answer_offer', offerId: o.id, accept: false })}>Refuser</button>
          </div>
        </div>
      ))}
      {s.order.map((id) => {
        const p = playerById(s, id)!;
        const sh = computeSheet(p, s);
        return (
          <div class={`player-card ${id === cur ? 'current' : ''}`}>
            <div class="row">
              <span class="dot" style={{ background: p.color }} />
              <b>{p.name}{p.id === me ? ' (vous)' : ''}</b>
              {p.isBot && <span class="pill">🤖 robot</span>}
              {!p.isBot && !p.connected && <span class="pill bad">déconnecté</span>}
              <span class="spacer" />
              <JobLabel p={p} class="tiny" />
            </div>
            {p.eliminated ? <span class="bad small">En faillite</span> : p.ring === 'large' ? (
              <span class="small">🌊 Grand Large · rente {fmt(p.largeIncome)}/mois · trésorerie {fmt(p.cash)}</span>
            ) : (
              <>
                <div class="meter"><div style={{ width: `${Math.min(100, sh.ratio * 100)}%` }} /></div>
                <span class="small">Liberté {pct(sh.ratio)} · trésorerie {fmt(p.cash)} · patrimoine {fmt(sh.netWorth)}</span>
              </>
            )}
            <div class="row">
              <button class="sm" onClick={() => onView(p.id)}>Voir sa fiche</button>
              {meP && p.id !== me && !p.eliminated && !meP.eliminated && <LoanForm to={p} max={meP.cash} act={act} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LoanForm({ to, max, act }: { to: Player; max: number; act: Act }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(5000);
  const [r, setR] = useState(5);
  const [months, setMonths] = useState(12);
  if (!open) return <button class="sm ghost" onClick={() => setOpen(true)}>Proposer un prêt</button>;
  return (
    <div class="row small" style={{ width: '100%' }}>
      <input class="w-num" type="number" step={500} value={amount} max={max} onInput={(e) => setAmount(+(e.target as HTMLInputElement).value)} title="Montant" />
      <input style={{ width: 64 }} type="number" step={0.5} value={r} onInput={(e) => setR(+(e.target as HTMLInputElement).value)} title="Taux annuel (%)" />%
      <input style={{ width: 64 }} type="number" value={months} onInput={(e) => setMonths(+(e.target as HTMLInputElement).value)} title="Durée (mois)" />mois
      <button class="sm primary" onClick={async () => { await act({ type: 'offer_loan', to: to.id, amount, annualRate: r / 100, months }); setOpen(false); }}>Envoyer</button>
    </div>
  );
}

export function Journal({ s }: { s: GameState }) {
  const items = s.log.slice().reverse();
  return (
    <div class="log">
      {items.map((l) => {
        const p = l.p ? playerById(s, l.p) : undefined;
        return (
          <div class={l.tone ?? ''} style={p ? { boxShadow: `inset 3px 0 0 ${p.color}` } : undefined}>
            <span class="tiny">{l.m > 0 ? turnLabel(l.m) : 'Salon'} · </span>{l.t}
          </div>
        );
      })}
    </div>
  );
}

export function Chat({ msgs, me, send }: { msgs: ChatMsg[]; me: string; send: (t: string) => void }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo(0, ref.current.scrollHeight); }, [msgs.length]);
  return (
    <div class="chat">
      <div class="chat-list" ref={ref}>
        {msgs.length === 0 && <p class="muted small">Pas encore de message. Négociez vos enchères et vos prêts ici !</p>}
        {msgs.map((m) => <div><b>{m.from === me ? 'Vous' : m.name}</b> : {m.text}</div>)}
      </div>
      <form class="row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { send(text); setText(''); } }}>
        <input style={{ flex: 1 }} value={text} maxLength={300} placeholder="Votre message…" onInput={(e) => setText((e.target as HTMLInputElement).value)} />
        <button class="primary">Envoyer</button>
      </form>
    </div>
  );
}

// ------------------------------------------------------------------ fin de partie

function LineChart({ s, field, title }: { s: GameState; field: 'netWorth' | 'passive'; title: string }) {
  const W = 560, H = 220, P = 78;
  const pts = s.history;
  if (pts.length < 2) return null;
  const vals = pts.flatMap((h) => s.players.map((p) => h.data[p.id]?.[field] ?? 0));
  const min = Math.min(0, ...vals), max = Math.max(1, ...vals);
  const x = (i: number) => P + (i / (pts.length - 1)) * (W - P - 10);
  const y = (v: number) => H - 24 - ((v - min) / (max - min)) * (H - 40);
  return (
    <div>
      <h3 style={{ marginBottom: 6 }}>{title}</h3>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label={title}>
        <line x1={P} x2={W - 10} y1={y(0)} y2={y(0)} stroke="var(--line)" />
        <text x={P - 6} y={y(max) + 4} text-anchor="end" font-size="11" fill="var(--ink-3)">{fmt(max)}</text>
        <text x={P - 6} y={y(min) + 4} text-anchor="end" font-size="11" fill="var(--ink-3)">{fmt(min)}</text>
        <text x={W - 10} y={H - 6} text-anchor="end" font-size="11" fill="var(--ink-3)">{turnLabel(pts[pts.length - 1].m)}</text>
        {s.players.map((p) => (
          <polyline fill="none" stroke={p.color} stroke-width="3" stroke-linejoin="round"
            points={pts.map((h, i) => `${x(i)},${y(h.data[p.id]?.[field] ?? 0)}`).join(' ')} />
        ))}
      </svg>
    </div>
  );
}

export function EndScreen({ s, onClose }: { s: GameState; onClose: () => void }) {
  const ranked = ranking(s);
  const w = s.winner ? playerById(s, s.winner) : null;
  return (
    <div class="modal-back">
      <div class="modal col">
        <h2>🏆 {w ? `${w.name} gagne !` : 'Fin de partie'}</h2>
        <p>{s.winReason}</p>
        <table class="sheet">
          <tbody>
            {ranked.map((p, i) => {
              const sh = computeSheet(p, s);
              return (
                <tr>
                  <td><span class="dot" style={{ background: p.color }} /> {i + 1}. <b>{p.name}</b> <span class="tiny">{professionById(p.professionId)?.name}</span></td>
                  <td class="num">{p.ring === 'large' ? `Grand Large, rente ${fmt(p.largeIncome)}` : p.eliminated ? 'Faillite' : `Liberté ${pct(sh.ratio)}`}</td>
                  <td class="num">{fmt(sh.netWorth)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <LineChart s={s} field="netWorth" title="Patrimoine net" />
        <LineChart s={s} field="passive" title="Revenu passif net mensuel" />
        <h3>Moments marquants</h3>
        {s.players.map((p) => (
          <p class="small"><span class="dot" style={{ background: p.color }} /> <b>{p.name}</b> : meilleure décision « {p.stats.bestDeal || 'aucune'} »{p.stats.bestDealValue ? ` (${fmt(p.stats.bestDealValue)})` : ''} ; pire coup dur « {p.stats.worstHit || 'aucun'} »{p.stats.worstHitValue ? ` (${fmt(p.stats.worstHitValue)})` : ''}.</p>
        ))}
        <div class="lesson">Et dans la vraie vie ? Essayez le simulateur « Ma vraie vie » pour voir combien de revenu passif il vous faudrait.</div>
        <div class="row"><button class="primary" onClick={onClose}>Fermer</button></div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ règles

export function Rules({ onClose }: { onClose: () => void }) {
  return (
    <div class="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="modal rules">
        <h2>Règles de L'Échappée</h2>
        <p>Chaque joueur commence avec un métier, un salaire, des dépenses et des dettes. Il tourne sur <b>le Manège</b> : il travaille pour payer ses factures. Pour s'en échapper, il faut acheter des <b>actifs</b> qui rapportent sans travailler.</p>
        <h3>Gagner</h3>
        <ul>
          <li>Sortir du Manège : votre <b>revenu passif net d'impôt</b> couvre vos <b>dépenses</b>. Vous rejoignez alors le Grand Large et levez auprès d'investisseurs un capital de plusieurs mois de rente (50 par défaut). Si vous retombez au Manège puis en ressortez, ils ne mettent plus que 12 mois de rente.</li>
          <li>Sur le Grand Large, gagnez en achetant votre <b>projet de vie</b>, ou en augmentant votre rente de l'objectif fixé (25 000 €/mois par défaut). Les mensualités des crédits pris sur le Grand Large sont déduites de cette progression.</li>
          <li><b>Sprint final</b> : dès que le premier joueur sort du Manège, il reste un nombre de tours fixe (12 par défaut), quitte à prolonger la partie au-delà de la durée prévue : le Grand Large a le temps de se jouer. Les autres ont jusque-là pour s'échapper à leur tour. Le jeu prévient 3 tours avant la fin, puis au dernier tour.</li>
          <li>Si le temps imparti s'écoule, ou si l'hôte termine la partie, le joueur le plus avancé gagne : d'abord le Grand Large, puis le meilleur ratio de liberté, puis le meilleur patrimoine net.</li>
        </ul>
        <h3>Un tour = un trimestre</h3>
        <ul>
          <li>Au début de votre tour, vous touchez 3 mois de flux : salaire + revenus passifs − dépenses. Vos crédits s'amortissent mois par mois.</li>
          <li>Lancez le dé et appliquez la case : 💡 Opportunité, 📈 Marché, 💸 Imprévu, 🎲 Vie, 👶 Bébé, 📉 Chômage, 🤝 Don, 🏦 Banque ou 🎓 Formation. La paie tombe à chaque tour : avancer vite ne rapporte rien, c'est la case visée qui compte.</li>
          <li><b>Don</b> : 10 % de vos revenus d'un mois. 66 % vous reviennent en fin d'année en réduction d'impôt, dans la limite de votre impôt sur le revenu. Pendant 3 tours, vous choisissez 1 ou 2 dés pour viser une case.</li>
          <li><b>Cartes bourse</b> : quand vous piochez une opportunité sur un titre, le cours monte ou baisse pour tout le monde (l'essentiel tout de suite, la suite dans les mois qui viennent, et les titres liés suivent un peu), mais vous êtes seul·e à pouvoir acheter ce titre jusqu'à votre prochain tour. Les autres peuvent seulement vendre. Une baisse frappe moins fort un titre déjà très bas.</li>
          <li>Ensuite, vous pouvez agir librement (bourse, livret A, emprunt, remboursement, assurances), puis vous finissez votre tour.</li>
          <li>Un minuteur fait passer automatiquement les décisions facultatives si un joueur s'absente.</li>
          <li>Un joueur qui arrive en cours de partie reprend la place d'un robot, avec sa fiche et ses biens.</li>
          <li><b>Carte d'Angers</b> : les biens et les commerces de quartier sont situés dans le centre d'Angers. Sur la maquette 3D, un bâtiment libre est blanc ; acheté, il prend la couleur de son propriétaire. Cliquez sur la carte (ou sur la vignette « Angers 3D » sur téléphone) pour voir qui possède quoi.</li>
          <li><b>Travaux de rénovation</b> : dans l'onglet de la carte, chaque logement que vous possédez a un bouton « Travaux ». Le devis (audit énergétique plus un prix au m² selon le DPE de départ) se paie d'avance, et le logement reste vide pendant le chantier (3 mois, 6 pour un immeuble, une maison ou des gîtes). À la fin, le DPE gagne une à quatre classes au hasard, le plus souvent deux ou trois : chaque classe gagnée ajoute 8 % à la valeur du bien et 6 % au loyer, et une passoire G redevient louable. Une fois sur trois, le devis dérape de 15 à 40 %. Plus rarement (6 %), l'artisan fait faillite : chantier annulé, la moitié seulement est remboursée. Un seul chantier par bien.</li>
          <li><b>Start-up d'un ami</b> : si votre pari réussit, la start-up grandit à chaque nouvelle année (valeur +20 à 40 %, dividendes +10 à 20 %), sauf une année difficile sur six. Tant que vous la détenez, la carte « Vente de la start-up » peut sortir dans les petites affaires : un groupe la rachète 5 fois sa valeur actuelle, moins la flat tax sur la plus-value. Vendre ou garder les dividendes, à vous de choisir.</li>
          <li><b>Casino d'Angers</b> : la petite affaire « Des parts dans le futur casino » (3 exemplaires) coûte 10 000 €. Un seul joueur peut investir : dès qu'il l'a fait, la carte ne sort plus, et l'onglet Casino s'ouvre pour tout le monde, à côté de la Bourse : machine à sous, black jack et roulette européenne, joués avec votre vraie trésorerie, à tout moment, de 10 € à 10 000 € par partie. Les chances sont celles d'un vrai casino, toujours en faveur de la maison (8 % à la machine à sous, 2,7 % à la roulette, environ 0,6 % au black jack en jouant parfaitement). L'investisseur touche aussitôt 10 % de chaque mise perdue, même par lui-même. Les robots jouent aussi de temps en temps.</li>
        </ul>
        <h3>Ce qui change de la vraie vie… et ce qui n'en change pas</h3>
        <ul>
          <li><b>Crédit réaliste</b> : crédit immobilier sur 20 ans au taux du marché, frais de notaire de 7,5 %. La banque refuse au-delà de 35 % d'endettement (45 % pour un bien locatif qui s'autofinance), en comptant 70 % des loyers. Prêt personnel : 8 % sur 3 ans, jusqu'à 35 % d'endettement.</li>
          <li><b>Impôts</b> : barème progressif et quotient familial, 17,2 % de prélèvements sociaux, flat tax de 30 % sur les dividendes, les plus-values, les bénéfices des entreprises et les intérêts des prêts entre joueurs (17,2 % dans le PEA), micro-foncier en location nue, meublé (LMNP) quasi non imposé, 36,2 % sur les plus-values immobilières.</li>
          <li><b>Conjoncture</b> : expansion, surchauffe, récession, reprise. Elle change les taux, la bourse, l'immobilier et la durée du chômage. Des indices annoncent la phase suivante, qui n'est pas toujours la même : une surchauffe peut finir en atterrissage en douceur, une reprise peut rechuter.</li>
          <li><b>Bourse</b> : les cours bougent entre chaque joueur et chaque mois. Ils suivent le marché, la conjoncture et quatre forces qui durent plusieurs mois : les <b>taux</b> (quand ils montent, la banque gagne ; obligations, SCPI, or et valeurs de croissance reculent), le <b>prix de l'énergie</b> (bon pour Énergéa, mauvais pour le luxe), l'<b>appétit pour le risque</b> (crypto, biotech, Novalis) et la <b>consommation mondiale</b> (luxe). Chaque phase a ses gagnants : luxe et banque en expansion, énergie et or en surchauffe, or et obligations en récession, banque et titres risqués à la reprise. La bourse <b>anticipe</b> : dès les indicateurs avancés, les cours commencent à intégrer la phase suivante. Après un krach ou en récession, les cours s'agitent davantage, puis se calment. Les bulles gonflent sur plusieurs mois et finissent par éclater. Le baromètre de l'onglet Bourse et le bilan de chaque tour (« Pourquoi ça bouge ») expliquent les mouvements.</li>
          <li><b>BCE</b> : elle se réunit tous les deux tours. Une décision attendue bouge peu les cours ; une <b>surprise</b> (une fois sur quatre) fait bondir ou reculer les taux longs, et avec eux le crédit immobilier, l'immobilier et la bourse.</li>
          <li><b>Valeurs refuges</b> : l'ETF Or et l'ETF Obligations d'État montent souvent quand les actions chutent (krachs, récessions). Les obligations versent un coupon qui suit les taux.</li>
          <li><b>Introduction en bourse</b> : la carte Novalis fait entrer une jeune pousse d'IA en bourse. Celui qui la pioche est seul·e à pouvoir souscrire jusqu'à son prochain tour. Ensuite, une chance sur deux : les premiers mois sont une envolée ou une chute, très agitées, puis le titre se stabilise au bout d'environ un an.</li>
          <li><b>Inflation</b> chaque année : les dépenses montent, les salaires suivent à 70 %, les loyers sont indexés (IRL).</li>
          <li><b>Gestion locative</b> : vacance, impayés (assurez-vous avec la GLI), travaux, interdiction des passoires thermiques (DPE G).</li>
          <li><b>Découvert</b> : si votre trésorerie passe sous zéro, la banque vous prête en crédit renouvelable à 19 %. Au-delà, c'est le surendettement : vente forcée des actifs et 2 tours passés. Si cela ne suffit pas, c'est la faillite.</li>
        </ul>
        <h3>Entre joueurs</h3>
        <ul>
          <li><b>Enchères</b> : si vous refusez une affaire immobilière ou une entreprise, les autres peuvent vous racheter le droit de l'acheter.</li>
          <li><b>Enchères sous pli fermé</b> : chacun fait son offre sans voir celle des autres. La meilleure l'emporte.</li>
          <li><b>Prêts entre joueurs</b> : proposez un prêt (montant, taux, durée) depuis l'onglet Joueurs ; les remboursements sont automatiques. Seuls les intérêts comptent comme revenu passif pour le prêteur. On peut aussi prêter à un joueur du Grand Large : il rembourse à chaque paie.</li>
          <li><b>Projets de vie</b> : poser votre pion sur le projet de vie d'un autre ajoute une fois son prix pour lui (une seule fois par joueur).</li>
        </ul>
        <h3>Le Grand Large</h3>
        <ul>
          <li>À chaque tour, vous touchez 3 mois de rente, plus les dividendes et intérêts nets de vos placements. Vous ne travaillez plus, mais il faut toujours vivre : votre <b>train de vie</b> (logement, vie courante, enfants, prévoyance, sans les crédits) est prélevé et suit l'inflation.</li>
          <li><b>Entreprises</b> : achetez-les pour augmenter votre rente. Certaines sont des paris (brevet, film, start-up : il faut faire 5 ou 6 au dé) : en cas d'échec, la mise est perdue.</li>
          <li><b>Choisir son achat</b> : sur chaque case entreprise, une <b>petite affaire</b> (20 000 à 60 000 €) est aussi proposée : vous prenez l'une ou l'autre. Vous pouvez aussi prendre une <b>participation</b> de 25 % ou 50 % dans une entreprise (sauf les paris), et la compléter en repassant dessus.</li>
          <li><b>Holding</b> (onglet 🏛️ Holding) : en arrivant sur le Grand Large, vos entreprises passent dans une holding créée pour vous. Leurs bénéfices y arrivent, et vous choisissez votre rémunération : <b>salaire</b> (12 % d'impôt, la banque prête plus), <b>dividendes</b> (7 %) et <b>réserve</b> laissée dans la holding (2 % d'impôt sur les sociétés) pour investir. La holding paie vos achats ; s'il lui manque de l'argent, vous complétez de votre poche en <b>compte courant d'associé</b>, que vous pourrez reprendre plus tard sans impôt.</li>
          <li><b>SCI</b> : vos biens immobiliers passent dans une SCI. À l'IR, les loyers sont imposés à 5 % ; à l'IS (choix définitif), à 3 %, mais ce que vous vous versez est taxé à 7 % et la plus-value à la revente l'est davantage. Vous choisissez la part des loyers versée, vous pouvez solder un crédit, et la SCI avance ses liquidités à la holding pour les achats.</li>
          <li><b>Parts de SCI entre joueurs</b> : ouvrez jusqu'à 49 % de votre SCI aux autres. Ils achètent 10 % ou 25 % au prix de sa valeur nette (5 % de droits en plus) : vous encaissez le prix, ils touchent leur part des loyers.</li>
          <li><b>Prêt professionnel</b> : la holding emprunte à 6 % sur 7 ans, tant que les mensualités restent sous 40 % de votre rente (plus si vous vous versez davantage de salaire). Elle les rembourse à chaque paie, et elles sont déduites de votre progression vers l'objectif.</li>
          <li><b>Revendre son patrimoine</b> (onglet Holding) : le prix suit la <b>conjoncture</b> (90 % de la valeur en expansion, 108 % en surchauffe, 63 % en récession, 81 % en reprise) ; vos biens immobiliers au prix du marché moins les frais, crédit soldé et plus-value imposée. La rente qu'ils rapportaient disparaît.</li>
          <li><b>OPA</b> : si vous tombez sur l'entreprise d'un adversaire, vous pouvez la lui racheter à 1,5 fois sa valeur. Il ne peut pas refuser : sa holding encaisse le prix et il perd la rente.</li>
          <li><b>Projet de vie</b> : il faut d'abord boucler un tour complet du Grand Large (études, permis, montage financier). Ensuite, tombez sur sa case avec assez d'argent (le vôtre et celui de vos sociétés, après impôt) pour l'acheter et gagner.</li>
          <li><b>Coups durs</b> : contrôle fiscal (8 mois de votre rente de départ), procès (12 mois) et divorce (20 mois, une seule fois par joueur). Si votre trésorerie ne suffit pas, vous êtes <b>à découvert</b> : vous avez jusqu'à la fin de votre tour pour revendre ou puiser dans vos sociétés. Sinon, le livret A et les titres partent d'abord, puis vos sociétés vous versent ce qu'elles ont, puis la vente forcée (immobilier à 80 %, entreprises à moitié prix), et si cela ne suffit toujours pas, vous <b>retournez au Manège</b> reprendre votre métier. Le train de vie et les crédits fonctionnent de la même façon. Le krach fait chuter la bourse de tout le monde.</li>
          <li><b>Mécénat</b> : donnez 10 % de votre rente mensuelle, puis choisissez 1, 2 ou 3 dés à chaque tour pour viser les bonnes cases.</li>
        </ul>
        <div class="row" style={{ marginTop: 14 }}><button class="primary" onClick={onClose}>Compris !</button></div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ simulateur « Ma vraie vie »

export function RealLife({ onClose }: { onClose: () => void }) {
  const [income, setIncome] = useState(2500);
  const [expenses, setExpenses] = useState(2000);
  const [savings, setSavings] = useState(10000);
  const [yieldPct, setYield] = useState(5);
  const monthly = Math.max(0, income - expenses);
  const r = yieldPct / 100 / 12;
  let capital = savings, months = 0;
  while (capital * r < expenses && months < 12 * 80) { capital = capital * (1 + r) + monthly; months++; }
  const reached = capital * r >= expenses;
  const target = (expenses * 12) / (yieldPct / 100);
  const N = (v: number, set: (n: number) => void, label: string, step = 100) => (
    <label class="field">{label}<input type="number" step={step} value={v} onInput={(e) => set(+(e.target as HTMLInputElement).value)} /></label>
  );
  return (
    <div class="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="modal col">
        <h2>Ma vraie vie</h2>
        <p class="muted small">Un calcul simplifié, sans inflation ni impôt, pour se donner un ordre de grandeur. Rien n'est enregistré ni envoyé.</p>
        <div class="grid2">
          {N(income, setIncome, 'Revenus nets mensuels (€)')}
          {N(expenses, setExpenses, 'Dépenses mensuelles (€)')}
          {N(savings, setSavings, 'Épargne déjà disponible (€)', 1000)}
          {N(yieldPct, setYield, 'Rendement net annuel de vos placements (%)', 0.5)}
        </div>
        <div class="facts">
          <div><span>Épargne mensuelle</span><b>{fmt(monthly)}</b></div>
          <div><span>Taux d'épargne</span><b>{income > 0 ? pct(monthly / income) : '—'}</b></div>
          <div><span>Capital qui couvre vos dépenses</span><b>{fmt(target)}</b></div>
          <div><span>Temps nécessaire</span><b>{reached ? `${Math.floor(months / 12)} ans ${months % 12} mois` : 'plus de 80 ans'}</b></div>
        </div>
        <div class="lesson">Les deux leviers les plus puissants : le taux d'épargne (réduire les dépenses agit deux fois, car il faut aussi moins de revenu passif) et le rendement des placements.</div>
        <div class="row"><button class="primary" onClick={onClose}>Fermer</button></div>
      </div>
    </div>
  );
}

export function DreamPicker({ s, me, act }: { s: GameState; me: string; act: Act }) {
  const p = playerById(s, me);
  return (
    <div class="options">
      {DREAMS.map((d) => {
        const takers = s.players.filter((x) => x.dreamId === d.id && x.id !== me);
        return (
          <button class={p?.dreamId === d.id ? 'primary' : ''} style={{ textAlign: 'left' }} onClick={() => act({ type: 'dream', dreamId: d.id })}>
            {d.icon} {d.name}<br /><span class="tiny" style={{ color: 'inherit' }}>{fmt(d.cost)}{takers.length ? ` · aussi choisi par ${takers.map((t) => t.name).join(', ')}` : ''}</span>
          </button>
        );
      })}
    </div>
  );
}
