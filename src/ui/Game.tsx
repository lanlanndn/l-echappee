import { useEffect, useState } from 'preact/hooks';
import type { Action, GameState } from '../engine/types';
import type { Session } from '../net/session';
import { playerById, turnLabel, COLORS } from '../engine/game';
import { PHASES } from '../engine/economy';
import { Board } from './Board';
import { ActionPanel } from './ActionPanel';
import { Sheet, Market } from './Sheet';
import { Players, Journal, Chat, EndScreen, Rules, RealLife, DreamPicker } from './Panels';
import { useNow, useSession } from './hooks';

type Tab = 'fiche' | 'bourse' | 'joueurs' | 'journal' | 'chat';

export function Game({ session, onLeave }: { session: Session; onLeave: () => void }) {
  useSession(session);
  if (import.meta.env.DEV) (window as unknown as { __session: Session }).__session = session;
  const s = session.state;
  const me = session.pid;
  const [tab, setTab] = useState<Tab>('fiche');
  const [viewing, setViewing] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<GameState['toast']>(null);
  const [modal, setModal] = useState<'rules' | 'life' | null>(null);
  const [endClosed, setEndClosed] = useState(false);
  const [unread, setUnread] = useState(0);
  const [seenChat, setSeenChat] = useState(0);

  useEffect(() => {
    if (!s?.toast) return;
    setToast(s.toast);
    const t = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(t);
  }, [s?.toast?.id]);

  useEffect(() => {
    if (tab === 'chat') { setSeenChat(session.chat.length); setUnread(0); }
    else setUnread(Math.max(0, session.chat.length - seenChat));
  }, [session.chat.length, tab]);

  const act = async (a: Action) => {
    const e = await session.send(a);
    if (e) { setErr(e); setTimeout(() => setErr(null), 4500); }
  };

  const link = `${location.origin}${location.pathname}?salle=${session.code}`;
  const copy = () => navigator.clipboard?.writeText(link).then(() => { setErr(null); setToast({ id: -1, title: 'Lien copié', text: link }); setTimeout(() => setToast(null), 2500); });

  if (!s) {
    return (
      <div class="home">
        <div class="card col">
          <h2>Salle {session.code}</h2>
          <p class="muted">{session.statusText}</p>
          {session.status === 'error' && <button onClick={onLeave}>Retour à l'accueil</button>}
          {session.status !== 'error' && <p class="tiny">Si la salle reste introuvable, vérifiez le code et que l'hôte a bien la page ouverte.</p>}
          <div><button class="ghost" onClick={onLeave}>Annuler</button></div>
        </div>
      </div>
    );
  }

  const meP = playerById(s, me);
  const viewP = playerById(s, viewing ?? me) ?? meP;
  const eco = PHASES[s.economy.phase];

  return (
    <div class="app">
      <header class="topbar">
        <span class="brand">🧭 L'Échappée</span>
        <button class="pill" onClick={copy} title="Copier le lien d'invitation">Salle <b>{session.code}</b> · 🔗 inviter</button>
        {s.phase !== 'lobby' && <span class="pill">{turnLabel(s.month)} / {s.settings.maxMonths} trimestres</span>}
        {s.phase !== 'lobby' && <span class="pill" title={eco.text}>{eco.icon} {eco.label}{s.economy.hint ? ' · 📰' : ''}</span>}
        <Timer s={s} />
        <span class="spacer" />
        <span class={`pill ${session.status === 'online' ? '' : 'bad'}`}>{session.status === 'online' ? '🟢' : '🟠'} {session.isHost ? 'Hôte' : session.statusText}</span>
        <button class="ghost sm" onClick={() => setModal('rules')}>Règles</button>
        <button class="ghost sm" onClick={() => setModal('life')}>Ma vraie vie</button>
        <button class="ghost sm" onClick={() => { if (confirm(session.isHost ? 'Quitter ? La partie sera sauvegardée sur cet appareil, mais les autres ne pourront plus jouer tant que vous ne revenez pas.' : 'Quitter la partie ?')) onLeave(); }}>Quitter</button>
      </header>

      {s.phase === 'lobby' ? (
        <Lobby s={s} session={session} act={act} link={link} copy={copy} />
      ) : (
        <div class="main">
          <div class="left">
            {s.economy.hint && <div class="card small">📰 <b>Indicateurs avancés :</b> {s.economy.hint}</div>}
            {s.phase === 'playing' && <ActionPanel s={s} me={me} act={act} />}
            <Board s={s} me={me} />
          </div>
          <div class="right">
            <div class="tabs">
              {([['fiche', viewing && viewing !== me ? `Fiche de ${viewP?.name}` : 'Ma fiche'], ['bourse', 'Bourse'], ['joueurs', 'Joueurs'], ['journal', 'Journal'], ['chat', `Chat${unread ? ` (${unread})` : ''}`]] as [Tab, string][]).map(([k, l]) => (
                <button class={`sm ${tab === k ? 'on' : ''}`} onClick={() => { setTab(k); if (k === 'fiche' && tab === 'fiche') setViewing(null); }}>{l}</button>
              ))}
            </div>
            <div class="panel">
              {tab === 'fiche' && viewP && (
                <>
                  {viewing && viewing !== me && <button class="sm ghost" onClick={() => setViewing(null)}>← Revenir à ma fiche</button>}
                  <Sheet s={s} p={viewP} editable={viewP.id === me && !viewP.eliminated && s.phase === 'playing'} act={act} />
                </>
              )}
              {tab === 'fiche' && !viewP && <p class="muted">Vous regardez la partie en spectateur.</p>}
              {tab === 'bourse' && <Market s={s} p={meP} act={act} />}
              {tab === 'joueurs' && <Players s={s} me={me} act={act} onView={(id) => { setViewing(id); setTab('fiche'); }} />}
              {tab === 'journal' && <Journal s={s} />}
              {tab === 'chat' && <Chat msgs={session.chat} me={me} send={(t) => session.sendChat(t)} />}
            </div>
          </div>
        </div>
      )}

      {toast && <div class="toast"><b>{toast.title}</b>{toast.text}</div>}
      {err && <div class="errbar" role="alert">{err}</div>}
      {modal === 'rules' && <Rules onClose={() => setModal(null)} />}
      {modal === 'life' && <RealLife onClose={() => setModal(null)} />}
      {s.phase === 'ended' && !endClosed && <EndScreen s={s} onClose={() => setEndClosed(true)} />}
    </div>
  );
}

function Timer({ s }: { s: GameState }) {
  const now = useNow(500);
  if (!s.deadline || s.phase !== 'playing') return null;
  const left = Math.max(0, Math.ceil((s.deadline - now) / 1000));
  return <span class={`pill timer ${left <= 10 ? 'low' : ''}`}>⏱ {left} s</span>;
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
        <p class="small muted">C'est votre rêve sur le Grand Large : l'acheter fait gagner la partie. Attention, si un adversaire passe dessus, son prix double pour vous.</p>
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
              {[10000, 20000, 30000, 50000].map((g) => <option value={g}>+{g.toLocaleString('fr-FR')} €/mois</option>)}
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
