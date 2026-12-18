import type { GameState, Player } from '../engine/types';
import { AngersThumb } from './AngersMap';
import { computeSheet, fmt } from '../engine/finance';
import { DREAMS } from '../engine/data/board';
import { professionById } from '../engine/data/professions';
import { playerById, turnLabel, largeProgress, casinoOpen } from '../engine/game';
import { pct } from './hooks';
import { Glyph } from './icons';

export type View = 'plateau' | 'fiche' | 'bourse' | 'casino' | 'holding' | 'joueurs' | 'journal' | 'chat' | 'carte';

const initial = (name: string) => name.slice(0, 1).toUpperCase() + (name.match(/\d+$/)?.[0] ?? '');

/** Emoji du chômage : la boîte de conserve de la soupe populaire. */
export const JOBLESS = '🥫';

/** Métier du joueur, ou « Chômeur·se » bien visible pendant qu'il touche l'ARE. */
export function JobLabel({ p, class: cls = '' }: { p: Player; class?: string }) {
  const prof = professionById(p.professionId);
  if (p.unemployedTurns > 0 && p.ring === 'manege') {
    return <span class={`${cls} jobless ellipsis`} title={`${prof?.name} au chômage : ARE pendant encore ${p.unemployedTurns} mois`}>{JOBLESS} Chômeur·se</span>;
  }
  return <span class={`${cls} ellipsis`}>{prof?.emoji} {prof?.name}</span>;
}

/** Pourcentage d'avancement d'un joueur : liberté sur le Manège, objectif de rente sur le Grand Large. */
export function progress(s: GameState, p: Player) {
  if (p.ring === 'large') return Math.max(0, largeProgress(p) / s.settings.largeGoal);
  return computeSheet(p, s).ratio;
}

/** Résumé de la situation du joueur (colonne de droite sur ordinateur). */
export function Summary({ s, p, onOpen }: { s: GameState; p: Player; onOpen: (v: View) => void }) {
  const sh = computeSheet(p, s);
  const dream = DREAMS.find((d) => d.id === p.dreamId);
  const large = p.ring === 'large';
  const ratio = progress(s, p);
  const maxBar = Math.max(sh.totalIncome, sh.totalExpenses, 1);
  return (
    <div class="col summary">
      <div class="card col tight paper freedom">
        <span class="label">{large ? 'Objectif Grand Large' : 'Ma liberté financière'}</span>
        <div class="gauge" role="img" aria-label={`${pct(Math.min(1, ratio))} atteint`}>
          <svg viewBox="0 0 220 120" aria-hidden="true">
            <path d="M 20 110 A 90 90 0 0 1 200 110" fill="none" stroke="var(--surface-2)" stroke-width="16" stroke-linecap="round" pathLength={100} />
            {ratio > 0.005 && <path d="M 20 110 A 90 90 0 0 1 200 110" fill="none" stroke="var(--good)" stroke-width="16" stroke-linecap="round" pathLength={100} stroke-dasharray={`${Math.min(100, ratio * 100)} 100`} />}
          </svg>
          <span class="big-num">{pct(Math.min(1, ratio))}</span>
        </div>
        {large ? (
          <p class="small muted">Rente <b class="num">{fmt(p.largeIncome)}</b> · objectif <b class="num">{fmt(p.largeStartIncome + s.settings.largeGoal)}</b> par mois · train de vie <b class="num">{fmt(p.largeLifestyle ?? 0)}</b></p>
        ) : (
          <p class="small muted">Revenu passif <b class="num">{fmt(sh.passiveNet)}</b> sur <b class="num">{fmt(sh.lifeExpenses)}</b> de dépenses</p>
        )}
        {dream && <p class="dream-line"><Glyph name="etoile" size={16} /><span>Projet de vie : <b>{dream.name}</b> · {fmt(dream.cost)}</span></p>}
      </div>

      <div class="kpis">
        <div><span>Trésorerie</span><b>{fmt(p.cash)}</b></div>
        {large ? (
          <div><span>Rente mensuelle</span><b class="good">{fmt(p.largeIncome)}</b></div>
        ) : (
          <div><span>Flux mensuel</span><b class={sh.cashflow >= 0 ? 'good' : 'bad'}>{sh.cashflow > 0 ? '+' : ''}{fmt(sh.cashflow)}</b></div>
        )}
        <div><span>Patrimoine net</span><b class={sh.netWorth < 0 ? 'bad' : ''}>{fmt(sh.netWorth)}</b></div>
        <div><span>Endettement</span><b class={sh.debtRatio > 0.35 ? 'bad' : ''}>{pct(sh.debtRatio)}</b></div>
      </div>

      {!large && (
        <div class="card col tight">
          <span class="label">Mon mois</span>
          <div class="bar-row"><span>Revenus</span><div><i style={{ width: `${(sh.totalIncome / maxBar) * 100}%`, background: 'var(--good)' }} /></div><b class="num">{fmt(sh.totalIncome)}</b></div>
          <div class="bar-row"><span>Dépenses</span><div><i style={{ width: `${(sh.totalExpenses / maxBar) * 100}%`, background: 'var(--warn)' }} /></div><b class="num">{fmt(sh.totalExpenses)}</b></div>
          <p class="small muted">{sh.assets.length ? `Actifs : ${sh.assets.map((a) => a.label).slice(0, 3).join(', ')}${sh.assets.length > 3 ? '…' : ''}` : 'Aucun actif pour l\'instant.'}</p>
        </div>
      )}

      <div class="row nowrap">
        <button class="dark grow" onClick={() => onOpen('fiche')}>Fiche détaillée</button>
        <button class="grow" onClick={() => onOpen('bourse')}>Bourse</button>
        {casinoOpen(s) && <button class="grow" onClick={() => onOpen('casino')}>🎰 Casino</button>}
        {large && <button class="grow" onClick={() => onOpen('holding')}>Holding</button>}
      </div>
    </div>
  );
}

/** Liste compacte des joueurs, triée dans l'ordre du tour. */
export function PlayersRail({ s, me, onView }: { s: GameState; me: string; onView: (id: string) => void }) {
  const cur = s.order[s.current];
  return (
    <div class="card col tight">
      <span class="label">Joueurs</span>
      {s.order.map((id) => {
        const p = playerById(s, id)!;
        const r = progress(s, p);
        return (
          <button class={`rail-player ${id === cur ? 'current' : ''}`} onClick={() => onView(id)} title={`Voir la fiche de ${p.name}`}>
            <span class="row nowrap">
              <span class="avatar" style={{ background: p.color }}>{initial(p.name)}</span>
              <span class="spacer rail-id">
                <span class="ellipsis">{p.name}{p.id === me ? ' (vous)' : ''}</span>
                <JobLabel p={p} class="rail-job" />
              </span>
              <span class="tiny">{p.eliminated ? 'faillite' : p.ring === 'large' ? '🌊' : ''} {pct(Math.min(1, r))}</span>
            </span>
            <span class="meter thin"><span style={{ width: `${Math.min(100, r * 100)}%` }} /></span>
          </button>
        );
      })}
      <span class="tiny">% = liberté financière (ou objectif sur le Grand Large)</span>
    </div>
  );
}

/** Les trois derniers événements du journal. */
export function JournalMini({ s, onAll }: { s: GameState; onAll: () => void }) {
  const items = s.log.slice(-3).reverse();
  return (
    <div class="card col tight">
      <div class="row nowrap"><span class="label spacer">Journal</span><button class="link" onClick={onAll}>Tout voir</button></div>
      {items.map((l) => {
        const p = l.p ? playerById(s, l.p) : undefined;
        return <div class={`mini-log ${l.tone ?? ''}`} style={p ? { borderLeftColor: p.color } : undefined}><span class="tiny">{l.m > 0 ? turnLabel(l.m) : 'Salon'} · </span>{l.t}</div>;
      })}
    </div>
  );
}

/** Bandeau compact sous le plateau, sur smartphone. */
export function MobileHud({ s, p, onOpen }: { s: GameState; p: Player | undefined; onOpen: (v: View) => void }) {
  const sh = p ? computeSheet(p, s) : null;
  return (
    <div class="col only-mobile">
      {p && sh && (
        <button class="kpis three" onClick={() => onOpen('fiche')} aria-label="Ouvrir ma fiche">
          <div><span>Trésorerie</span><b>{fmt(p.cash)}</b></div>
          {p.ring === 'large'
            ? <div><span>Rente</span><b class="good">{fmt(p.largeIncome)}</b></div>
            : <div><span>Flux / mois</span><b class={sh.cashflow >= 0 ? 'good' : 'bad'}>{sh.cashflow > 0 ? '+' : ''}{fmt(sh.cashflow)}</b></div>}
          <div><span>{p.ring === 'large' ? 'Objectif' : 'Liberté'}</span><b>{pct(Math.min(1, progress(s, p)))}</b></div>
        </button>
      )}
      <div class="chips-row">
      <div class="chips">
        {s.order.map((id) => {
          const q = playerById(s, id)!;
          return (
            <button class={`chip ${id === s.order[s.current] ? 'current' : ''}`} onClick={() => onOpen('joueurs')}>
              <span class="avatar sm" style={{ background: q.color }}>{initial(q.name)}</span>{q.unemployedTurns > 0 && q.ring === 'manege' && <span title="Au chômage">{JOBLESS}</span>}{pct(Math.min(1, progress(s, q)))}
            </button>
          );
        })}
      </div>
      <AngersThumb s={s} onOpen={() => onOpen('carte')} />
      </div>
    </div>
  );
}

const ICONS: Record<string, string> = {
  plateau: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8',
  fiche: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3',
  bourse: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  casino: 'M4 4h16v16H4zM8.5 7.5h.01M15.5 7.5h.01M12 12h.01M8.5 16.5h.01M15.5 16.5h.01',
  holding: 'M12 3v5M5 13V9h14v4M3 13h4v5H3zM10 13h4v5h-4zM17 13h4v5h-4z',
  joueurs: 'M9 11a3 3 0 1 0 0-6a3 3 0 1 0 0 6M3 20c0-3 3-5 6-5s6 2 6 5M17 11a2.5 2.5 0 1 0 0-5M18 15c2 .5 3 2 3 5',
  chat: 'M4 5h16v11H9l-5 4z',
};

export const Icon = ({ name, size = 22 }: { name: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>
);

/** Barre d'onglets en bas de l'écran, sur smartphone. */
export function BottomNav({ view, setView, badges, holding, casino }: { view: View; setView: (v: View) => void; badges: Partial<Record<View, number>>; holding?: boolean; casino?: boolean }) {
  const tabs: [View, string][] = [['plateau', 'Plateau'], ['fiche', 'Ma fiche'], ['bourse', 'Bourse'], ...(casino ? [['casino', 'Casino'] as [View, string]] : []), ...(holding ? [['holding', 'Holding'] as [View, string]] : []), ['joueurs', 'Joueurs'], ['chat', 'Chat']];
  return (
    <nav class="bottomnav only-mobile" aria-label="Navigation">
      {tabs.map(([k, l]) => (
        <button class={view === k || (k === 'plateau' && view === 'journal') ? 'on' : ''} aria-current={view === k ? 'page' : undefined} onClick={() => setView(k)}>
          <Icon name={k} />
          {l}
          {!!badges[k] && <span class="badge">{badges[k]}</span>}
        </button>
      ))}
    </nav>
  );
}
