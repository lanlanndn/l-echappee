// Panneau « Gérer la partie », réservé à l'hôte : pause, durée, minuteur, décisions bloquées, joueurs absents.

import type { Action, GameState } from '../engine/types';
import { lastMonth, playerById, turnLabel, waitingFor } from '../engine/game';

type Act = (a: Action) => Promise<void>;

export function AdminPanel({ s, act, onEnd, onClose }: { s: GameState; act: Act; onEnd: () => void; onClose: () => void }) {
  const end = lastMonth(s);
  const left = end - s.month;
  const waiting = waitingFor(s).map((id) => playerById(s, id)!).filter(Boolean);
  const admin = (op: Extract<Action, { type: 'admin' }>['op'], extra: { n?: number; playerId?: string } = {}) => act({ type: 'admin', op, ...extra });

  return (
    <div class="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="modal col admin" role="dialog" aria-label="Gérer la partie">
        <div class="row"><h2 class="spacer">Gérer la partie</h2><button class="icon-btn" aria-label="Fermer" onClick={onClose}>✕</button></div>

        <section class="admin-block">
          <div>
            <b>{s.paused ? '⏸️ Partie en pause' : '▶️ Partie en cours'}</b>
            <p class="small muted">{s.paused
              ? 'Personne ne peut jouer, le minuteur et les robots sont arrêtés. Le chat reste ouvert.'
              : 'La pause arrête le minuteur et les robots, et bloque toutes les actions.'}</p>
          </div>
          <button class={s.paused ? 'primary' : ''} onClick={() => admin(s.paused ? 'resume' : 'pause')}>{s.paused ? 'Reprendre' : 'Mettre en pause'}</button>
        </section>

        <section class="admin-block">
          <div>
            <b>Durée</b>
            <p class="small muted">Tour {s.month} sur {end} ({turnLabel(s.month)}). {left > 0 ? `Encore ${left} tour${left > 1 ? 's' : ''} après celui-ci.` : 'C\'est le dernier tour.'}{s.endMonth !== undefined ? ' Sprint final en cours.' : ''}</p>
          </div>
          <div class="row">
            <button class="sm" disabled={left < 4} onClick={() => admin('turns', { n: -4 })}>−4</button>
            <button class="sm" disabled={left < 1} onClick={() => admin('turns', { n: -1 })}>−1</button>
            <button class="sm" onClick={() => admin('turns', { n: 1 })}>+1</button>
            <button class="sm" onClick={() => admin('turns', { n: 4 })}>+4</button>
          </div>
        </section>

        <section class="admin-block">
          <div>
            <b>Temps par décision</b>
            <p class="small muted">S'applique dès la décision en cours.</p>
          </div>
          <select value={s.settings.turnSeconds} onChange={(e) => admin('timer', { n: +(e.target as HTMLSelectElement).value })}>
            {[0, 30, 45, 60, 90, 120, 180, 300].map((t) => <option value={t}>{t ? `${t} secondes` : 'Illimité'}</option>)}
            {![0, 30, 45, 60, 90, 120, 180, 300].includes(s.settings.turnSeconds) && <option value={s.settings.turnSeconds}>{s.settings.turnSeconds} secondes</option>}
          </select>
        </section>

        <section class="admin-block">
          <div>
            <b>Décision en attente</b>
            <p class="small muted">{waiting.length ? `On attend ${waiting.map((p) => p.name).join(', ')}. Vous pouvez la faire jouer automatiquement, comme à la fin du minuteur.` : 'Personne.'}</p>
          </div>
          <button disabled={!waiting.length || s.paused} onClick={() => admin('skip')}>Jouer à sa place</button>
        </section>

        <section class="col">
          <b>Joueurs</b>
          <p class="small muted">Un joueur parti peut être confié à un robot. Il reprend la main tout seul dès qu'il revient dans la partie.</p>
          {s.players.map((p) => (
            <div class="admin-player">
              <span class="dot" style={{ background: p.color }} />
              <span class="spacer"><b>{p.name}</b> <span class="tiny">
                {p.eliminated ? 'en faillite' : p.hostBot ? '🤖 confié à un robot' : p.isBot ? '🤖 robot' : p.connected ? '🟢 connecté' : '🟠 absent'}
                {p.id === s.hostId ? ' · hôte' : ''}
              </span></span>
              {!p.eliminated && (p.hostBot || !p.isBot) && (
                <button class="sm" onClick={() => admin('bot', { playerId: p.id })}>{p.hostBot ? 'Rendre la main' : 'Confier à un robot'}</button>
              )}
            </div>
          ))}
        </section>

        <section class="admin-block">
          <div>
            <b>Terminer maintenant</b>
            <p class="small muted">Le joueur le plus avancé gagne et chacun voit le tableau des scores.</p>
          </div>
          <button class="danger" onClick={onEnd}>Terminer la partie</button>
        </section>
      </div>
    </div>
  );
}
