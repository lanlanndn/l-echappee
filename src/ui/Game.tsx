import { useEffect, useState } from 'preact/hooks';
import type { Action, GameState } from '../engine/types';
import { savedRelay, relayToParam, inviteKeyFromUrl, type Session } from '../net/session';
import { RelaySettings } from './Relay';
import { playerById, seatOf, turnLabel, waitingFor, COLORS, lastMonth, casinoOpen } from '../engine/game';
import { PHASES } from '../engine/economy';
import { Board } from './Board';
import { ActionPanel } from './ActionPanel';
import { Sheet, Market } from './Sheet';
import { HoldingPanel } from './HoldingPanel';
import { CasinoPanel } from './CasinoPanel';
import { machineBusy } from './CasinoMachines';
import { Players, Journal, Chat, EndScreen, Rules, RealLife, DreamPicker } from './Panels';
import { useNow, useSession, rate } from './hooks';
import { Glyph, PHASE_GLYPH } from './icons';
import { AppearancePicker } from './theme';
import { AdminPanel } from './Admin';
import { Tutorial, tutorialSeen } from './Tutorial';
import { AngersCard, AngersPanel } from './AngersMap';
import { Summary, PlayersRail, JournalMini, MobileHud, BottomNav, Icon, type View } from './Hud';

export function Game({ session, onLeave }: { session: Session; onLeave: () => void }) {
  useSession(session);
  if (import.meta.env.DEV) (window as unknown as { __session: Session }).__session = session;
  const s = session.state;
  const me = s ? seatOf(s, session.pid) : session.pid;
  const [view, setViewRaw] = useState<View>('plateau');
  const [viewing, setViewing] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<GameState['toast']>(null);
  const [modal, setModal] = useState<'rules' | 'life' | 'admin' | 'tuto' | null>(null);
  const [menu, setMenu] = useState(false);
  const [dockMin, setDockMin] = useState(false);
  const [endClosed, setEndClosed] = useState(false);
  const [unread, setUnread] = useState(0);
  const [seenChat, setSeenChat] = useState(0);

  const setView = (v: View) => {
    if (v !== 'fiche') setViewing(null);
    setViewRaw(v);
    setMenu(false);
    window.scrollTo(0, 0);
  };
  const viewPlayer = (id: string) => { setViewing(id === me ? null : id); setViewRaw('fiche'); };

  useEffect(() => {
    if (!s?.toast) return;
    const tt = s.toast;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const show = () => { setToast(tt); timers.push(setTimeout(() => setToast(null), 5500)); };
    // Gain du joueur au casino : attendre la fin de l'animation de la machine, pour ne pas gâcher la surprise.
    const wait = () => { if (machineBusy.on) timers.push(setTimeout(wait, 250)); else show(); };
    if (tt.who === me) timers.push(setTimeout(wait, 200)); else show();
    return () => timers.forEach(clearTimeout);
  }, [s?.toast?.id]);

  // Tutoriel proposé au début de chaque partie (une fois par partie et par appareil), passable à tout moment.
  useEffect(() => {
    if (s?.phase === 'playing' && !tutorialSeen(session.code)) setModal((m) => m ?? 'tuto');
  }, [s?.phase, session.code]);

  useEffect(() => {
    if (view === 'chat') { setSeenChat(session.chat.length); setUnread(0); }
    else setUnread(Math.max(0, session.chat.length - seenChat));
  }, [session.chat.length, view]);

  // Sur smartphone, le tiroir d'action s'ouvre quand c'est à moi d'agir et se réduit sinon.
  const iWait = !!s && s.phase === 'playing' && !s.paused && waitingFor(s).includes(me);
  useEffect(() => { setDockMin(!iWait); }, [iWait, s?.pending.kind]);

  // « Votre tour » : petit bandeau discret en haut de l'écran, sans bouton ni clic, qui s'efface tout seul.
  const myTurn = !!s && s.phase === 'playing' && !s.paused && s.order[s.current] === me && s.pending.kind === 'roll';
  const turnKey = s ? `${s.month}-${s.current}` : '';
  const [turnBanner, setTurnBanner] = useState(false);
  useEffect(() => {
    if (!myTurn) { setTurnBanner(false); return; }
    setTurnBanner(true);
    navigator.vibrate?.([120, 80, 120]);
    const t = setTimeout(() => setTurnBanner(false), 3500);
    return () => clearTimeout(t);
  }, [myTurn, turnKey]);
  // Onglet du navigateur en arrière-plan : le titre clignote jusqu'au retour du joueur.
  useEffect(() => {
    if (!iWait) return;
    const base = document.title;
    let on = false;
    const id = setInterval(() => { if (document.hidden) { on = !on; document.title = on ? '🔔 Votre tour !' : base; } else document.title = base; }, 1000);
    return () => { clearInterval(id); document.title = base; };
  }, [iWait]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(false); if (view !== 'plateau') setView('plateau'); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view]);

  const act = async (a: Action) => {
    const e = await session.send(a);
    if (e) { setErr(e); setTimeout(() => setErr(null), 4500); }
  };

  const relay = savedRelay();
  const key = session.inviteKey ?? inviteKeyFromUrl();
  const link = `${location.origin}${location.pathname}?salle=${session.code}${relay ? '&relais=' + relayToParam(relay) : ''}${key ? '#k=' + key : ''}`;
  const copy = () => navigator.clipboard?.writeText(link).then(() => { setErr(null); setMenu(false); setToast({ id: -1, title: 'Lien copié', text: link }); setTimeout(() => setToast(null), 2500); });
  const endGame = () => { setMenu(false); if (confirm('Terminer la partie maintenant ? Le joueur le plus avancé gagne, et chacun voit le tableau des scores.')) { setModal(null); setEndClosed(false); act({ type: 'end_game' }); } };
  const leave = () => { setMenu(false); if (session.state?.phase === 'ended' || confirm(session.isHost ? 'Quitter ? La partie sera sauvegardée sur cet appareil, mais les autres ne pourront plus jouer tant que vous ne revenez pas.' : 'Quitter la partie ?')) onLeave(); };

  if (!s) {
    return (
      <div class="home">
        <div class="card col">
          <h2>Salle {session.code}</h2>
          <p class="muted">{session.statusText}</p>
          {session.status === 'error' && <button onClick={onLeave}>Retour à l'accueil</button>}
          {session.status !== 'error' && !session.linkFailed && <p class="tiny">Si la salle reste introuvable, vérifiez le code et que l'hôte a bien la page ouverte.</p>}
          <div><button class="ghost" onClick={onLeave}>Annuler</button></div>
        </div>
        {session.linkFailed && <RelaySettings open onSaved={() => location.reload()} />}
      </div>
    );
  }

  const meP = playerById(s, me);
  const viewP = playerById(s, viewing ?? me) ?? meP;
  const eco = PHASES[s.economy.phase];
  const inGame = s.phase !== 'lobby';
  const online = session.status === 'online';
  const offers = s.offers.filter((o) => o.to === me).length;
  const titles: Record<View, string> = {
    plateau: 'Plateau', fiche: viewing && viewing !== me ? `Fiche de ${viewP?.name}` : 'Ma fiche',
    bourse: 'Bourse', casino: 'Casino d\'Angers', holding: 'Holding et SCI', joueurs: 'Joueurs', journal: 'Journal', chat: 'Chat', carte: 'Angers : les biens et les travaux',
  };

  return (
    <div class={`app v-${view} ${inGame ? 'in-game' : ''}`}>
      <header class="topbar">
        <span class="brand"><Glyph name="boussole" size={26} class="brand-mark" /> <span class="hide-sm">L'Échappée</span></span>
        {inGame && <span class="turn"><b>{turnLabel(s.month)}</b> <span class={s.endMonth !== undefined || lastMonth(s) - s.month <= 2 ? 'bad' : 'muted'} title={s.endMonth !== undefined ? 'Sprint final : un joueur est sorti du Manège' : undefined}>· {s.month}/{lastMonth(s)}{s.endMonth !== undefined ? ' 🏁' : ''}</span></span>}
        {inGame && <span class="pill eco hide-mobile" title={eco.text}><Glyph name={PHASE_GLYPH[s.economy.phase]} size={16} /> {eco.label} · crédit {rate(s.economy.mortgageRate)}{s.economy.hint ? ' · indicateurs' : ''}</span>}
        <Timer s={s} />
        {inGame && s.paused && s.phase === 'playing' && (session.isHost
          ? <button class="pill paused" onClick={() => setModal('admin')} title="Gérer la partie">⏸️ En pause</button>
          : <span class="pill paused">⏸️ En pause</span>)}
        <span class="spacer" />
        {!online && <span class="pill bad" title={session.statusText}>🟠 <span class="hide-sm">{session.statusText}</span></span>}
        {online && session.via === 'relais' && <span class="pill" title="La liaison directe n'a pas abouti : les messages passent, chiffrés, par un serveur relais public. Un peu plus lent, mais ça marche.">🔁 <span class="hide-sm">Par le relais</span></span>}
        <button class="hide-mobile invite" onClick={copy} title="Copier le lien d'invitation"><Glyph name="lien" size={16} /> Inviter · <b>{session.code}</b></button>
        <div class="menu-wrap">
          <button class="icon-btn" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
          </button>
          {menu && (
            <>
              <div class="menu-back" onClick={() => setMenu(false)} />
              <div class="menu" role="menu">
                {inGame && <div class="menu-info only-mobile"><b>{eco.label}</b> · crédit immo {rate(s.economy.mortgageRate)}</div>}
                <button role="menuitem" onClick={copy}>Copier le lien d'invitation ({session.code})</button>
                {inGame && <button role="menuitem" onClick={() => setView('journal')}>Journal de la partie</button>}
                {inGame && <button role="menuitem" onClick={() => { setMenu(false); setModal('tuto'); }}>Tutoriel</button>}
                <button role="menuitem" onClick={() => { setMenu(false); setModal('rules'); }}>Règles du jeu</button>
                <button role="menuitem" onClick={() => { setMenu(false); setModal('life'); }}>Simulateur « Ma vraie vie »</button>
                <div class="menu-info">{online ? '🟢' : '🟠'} {session.isHost ? 'Vous êtes l\'hôte : gardez cet onglet ouvert' : session.statusText}{session.isHost && session.relayedGuests ? ` · ${session.relayedGuests} joueur${session.relayedGuests > 1 ? 's' : ''} par le relais` : ''}</div>
                <AppearancePicker />
                {s.phase === 'ended' && endClosed && <button role="menuitem" onClick={() => { setMenu(false); setEndClosed(false); }}>Tableau des scores</button>}
                {session.isHost && s.phase === 'playing' && <button role="menuitem" onClick={() => { setMenu(false); setModal('admin'); }}>Gérer la partie{s.paused ? ' (en pause)' : ''}</button>}
                {session.isHost && s.phase === 'playing' && <button role="menuitem" class="danger" onClick={endGame}>Terminer la partie</button>}
                <button role="menuitem" class="danger" onClick={leave}>{s.phase === 'ended' ? 'Retour à l\'accueil' : 'Quitter la partie'}</button>
              </div>
            </>
          )}
        </div>
      </header>

      {!inGame ? (
        <Lobby s={s} session={session} act={act} link={link} copy={copy} />
      ) : (
        <>
          <div class="layout">
            <aside class="rail">
              <PlayersRail s={s} me={me} onView={viewPlayer} />
              <JournalMini s={s} onAll={() => setView('journal')} />
              <button class="chat-btn" onClick={() => setView('chat')}><Icon name="chat" size={18} /> Chat{unread > 0 && <span class="badge">{unread}</span>}</button>
              <AngersCard s={s} onOpen={() => setView('carte')} />
            </aside>

            <main class="stage">
              {s.economy.hint && <div class="card small hint"><b>Indicateurs avancés :</b> {s.economy.hint}</div>}
              <Board s={s} me={me} />
              {s.phase === 'playing' && (
                <div class={`dock paper ${dockMin ? 'min' : ''}`}>
                  <button class="dock-handle only-mobile" onClick={() => setDockMin(!dockMin)} aria-label={dockMin ? 'Agrandir le panneau d\'action' : 'Réduire le panneau d\'action'}><span /></button>
                  {s.paused ? (
                    <div class="col paused-panel">
                      <b>⏸️ Partie en pause</b>
                      <p class="small muted">{session.isHost ? 'Personne ne peut jouer tant que vous ne relancez pas la partie.' : `${playerById(s, s.hostId)?.name ?? 'L\'hôte'} a mis la partie en pause. Le chat reste ouvert.`}</p>
                      {session.isHost && <div class="row"><button class="primary" onClick={() => act({ type: 'admin', op: 'resume' })}>Reprendre la partie</button><button onClick={() => setModal('admin')}>Gérer la partie</button></div>}
                    </div>
                  ) : <ActionPanel s={s} me={me} act={act} />}
                </div>
              )}
              <MobileHud s={s} p={meP} onOpen={setView} />
              <div class="only-mobile"><JournalMini s={s} onAll={() => setView('journal')} /></div>
            </main>

            <aside class="side">
              {meP ? <Summary s={s} p={meP} onOpen={setView} /> : <p class="muted">Vous regardez la partie en spectateur.</p>}
            </aside>
          </div>

          {view !== 'plateau' && (
            <>
              <div class="drawer-back hide-mobile" onClick={() => setView('plateau')} />
              <section class="drawer" aria-label={titles[view]}>
                <div class="drawer-head">
                  {view === 'fiche' && viewing && viewing !== me && <button class="sm ghost" onClick={() => setViewing(null)}>← Ma fiche</button>}
                  <h2 class="spacer">{titles[view]}</h2>
                  <button class="icon-btn hide-mobile" aria-label="Fermer" onClick={() => setView('plateau')}>✕</button>
                </div>
                <div class="drawer-body">
                  {view === 'fiche' && viewP && <Sheet s={s} p={viewP} editable={viewP.id === me && !viewP.eliminated && s.phase === 'playing'} act={act} />}
                  {view === 'fiche' && !viewP && <p class="muted">Vous regardez la partie en spectateur.</p>}
                  {view === 'bourse' && <Market s={s} p={meP} act={act} />}
                  {view === 'casino' && <CasinoPanel s={s} p={meP} act={act} />}
                  {view === 'holding' && <HoldingPanel s={s} p={meP} act={act} />}
                  {view === 'joueurs' && <Players s={s} me={me} act={act} onView={viewPlayer} />}
                  {view === 'journal' && <Journal s={s} />}
                  {view === 'carte' && <AngersPanel s={s} me={me} act={act} />}
                  {view === 'chat' && <Chat msgs={session.chat} me={me} send={(t) => session.sendChat(t)} />}
                </div>
              </section>
              {iWait && !turnBanner && <button class="turn-pill" onClick={() => setView('plateau')}>À vous de jouer →</button>}
            </>
          )}

          <BottomNav view={view} setView={setView} badges={{ chat: unread, joueurs: offers }} holding={meP?.ring === 'large'} casino={casinoOpen(s)} />
        </>
      )}

      {turnBanner && s.phase === 'playing' && (
        <div class="your-turn" role="status" aria-live="polite">🎲 <b>Votre tour</b> · lancez les dés</div>
      )}
      {toast && <div class="toast"><b>{toast.title}</b>{toast.text}</div>}
      {err && <div class="errbar" role="alert">{err}</div>}
      {modal === 'rules' && <Rules onClose={() => setModal(null)} />}
      {modal === 'tuto' && <Tutorial code={session.code} onClose={() => setModal(null)} onRules={() => setModal('rules')} />}
      {modal === 'life' && <RealLife onClose={() => setModal(null)} />}
      {modal === 'admin' && session.isHost && s.phase === 'playing' && <AdminPanel s={s} act={act} onEnd={endGame} onClose={() => setModal(null)} />}
      {s.phase === 'ended' && !endClosed && <EndScreen s={s} onClose={() => setEndClosed(true)} />}
    </div>
  );
}

function Timer({ s }: { s: GameState }) {
  const now = useNow(500);
  if (!s.deadline || s.phase !== 'playing') return null;
  const left = Math.max(0, Math.ceil((s.deadline - now) / 1000));
  return <span class={`pill timer ${left <= 10 ? 'low' : ''}`}><Glyph name="chrono" size={15} /> {left} s</span>;
}

const DURATIONS = [
  { label: 'Courte (≈ 30 min)', months: 28 },
  { label: 'Normale (≈ 45 min)', months: 40 },
  { label: 'Longue (≈ 1 h 15)', months: 60 },
];

function Lobby({ s, session, act, link, copy }: { s: GameState; session: Session; act: (a: Action) => Promise<void>; link: string; copy: () => void }) {
  const host = session.isHost;
  return (
    <div class="home col" style={{ gap: 16 }}>
      <div class="card col">
        <h2>Salle d'attente</h2>
        <p>Partagez ce code ou ce lien à vos amis : <b style={{ fontSize: '1.4rem', letterSpacing: '0.15em' }}>{session.code}</b></p>
        <div class="row"><input readOnly value={link} style={{ flex: 1 }} onFocus={(e) => (e.target as HTMLInputElement).select()} /><button onClick={copy}>Copier le lien</button></div>
        <div class="col" style={{ marginTop: 8 }}>
          {s.players.map((p) => (
            <div class="row">
              <span class="dot" style={{ background: p.color }} />
              <b>{p.name}</b>
              {p.id === s.hostId && <span class="pill">hôte</span>}
              {p.isBot && <span class="pill">🤖 robot</span>}
              {p.id === session.pid && <span class="tiny">(vous)</span>}
            </div>
          ))}
          {s.players.length < 4 && <span class="tiny">{4 - s.players.length} place{4 - s.players.length > 1 ? 's' : ''} libre{4 - s.players.length > 1 ? 's' : ''}</span>}
        </div>
        {host && (
          <div class="row">
            <button disabled={s.players.length >= 4} onClick={() => act({ type: 'join', name: '', color: COLORS[0], bot: true })}>+ Ajouter un robot</button>
          </div>
        )}
      </div>

      <div class="card col">
        <h3>Votre projet de vie</h3>
        <p class="small muted">C'est votre rêve sur le Grand Large : l'acheter fait gagner la partie. Attention : chaque adversaire qui passe dessus ajoute une fois son prix (une seule fois par adversaire).</p>
        <DreamPicker s={s} me={session.pid} act={act} />
      </div>

      <div class="card col">
        <h3>Réglages</h3>
        <div class="row">
          <label class="field">Durée
            <select disabled={!host} value={s.settings.maxMonths} onChange={(e) => act({ type: 'settings', settings: { maxMonths: +(e.target as HTMLSelectElement).value } })}>
              {DURATIONS.map((d) => <option value={d.months}>{d.label} : {d.months} trimestres</option>)}
              {!DURATIONS.some((d) => d.months === s.settings.maxMonths) && <option value={s.settings.maxMonths}>{s.settings.maxMonths} trimestres</option>}
            </select>
          </label>
          <label class="field">Temps par décision
            <select disabled={!host} value={s.settings.turnSeconds} onChange={(e) => act({ type: 'settings', settings: { turnSeconds: +(e.target as HTMLSelectElement).value } })}>
              {[0, 45, 60, 90, 120].map((t) => <option value={t}>{t ? `${t} secondes` : 'Illimité'}</option>)}
            </select>
          </label>
          <label class="field">Objectif sur le Grand Large
            <select disabled={!host} value={s.settings.largeGoal} onChange={(e) => act({ type: 'settings', settings: { largeGoal: +(e.target as HTMLSelectElement).value } })}>
              {[10000, 20000, 25000, 30000, 50000].map((g) => <option value={g}>+{g.toLocaleString('fr-FR')} €/mois{g === 25000 ? ' (conseillé)' : ''}</option>)}
            </select>
          </label>
          <label class="field">Sprint final
            <select disabled={!host} value={s.settings.sprint ?? 0} onChange={(e) => act({ type: 'settings', settings: { sprint: +(e.target as HTMLSelectElement).value } })}>
              {[0, 6, 8, 12, 16, 20].map((n) => <option value={n}>{n ? `${n} tours après la 1re sortie du Manège` : 'Aucun'}</option>)}
            </select>
          </label>
          <label class="field">Capital levé en sortant du Manège
            <select disabled={!host} value={s.settings.largeCapital ?? 50} onChange={(e) => act({ type: 'settings', settings: { largeCapital: +(e.target as HTMLSelectElement).value } })}>
              {[24, 36, 50, 75, 100].map((n) => <option value={n}>{n} mois de rente{n === 50 ? ' (conseillé)' : ''}</option>)}
            </select>
          </label>
        </div>
        {host ? (
          <div class="row">
            <button class="primary big" disabled={s.players.length < 2} onClick={() => act({ type: 'start' })}>Lancer la partie</button>
            {s.players.length < 2 && <span class="tiny">Il faut au moins 2 joueurs : invitez un ami ou ajoutez un robot.</span>}
          </div>
        ) : <p class="muted small">L'hôte lancera la partie quand tout le monde sera là.</p>}
      </div>
    </div>
  );
}
