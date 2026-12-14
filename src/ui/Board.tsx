import type { GameState } from '../engine/types';
import { MANEGE, MANEGE_INFO, LARGE, LARGE_EVENT_INFO, DREAMS } from '../engine/data/board';
import { PHASES } from '../engine/economy';
import { playerById, turnLabel } from '../engine/game';
import { fmt } from '../engine/finance';

const C = 500;

function sector(r1: number, r2: number, a0: number, a1: number) {
  const p = (r: number, a: number) => `${C + r * Math.cos(a)} ${C + r * Math.sin(a)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${p(r2, a0)} A ${r2} ${r2} 0 ${large} 1 ${p(r2, a1)} L ${p(r1, a1)} A ${r1} ${r1} 0 ${large} 0 ${p(r1, a0)} Z`;
}

const angle = (i: number, n: number) => -Math.PI / 2 + (i / n) * Math.PI * 2;
const short = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`);

export function Board({ s, me }: { s: GameState; me: string }) {
  const cur = s.order[s.current];
  const curP = playerById(s, cur);
  const eco = PHASES[s.economy.phase];
  const ringR = { large: [365, 480], manege: [215, 335] } as const;

  const pawns = s.players.filter((p) => !p.eliminated && s.phase !== 'lobby').map((p) => {
    const n = p.ring === 'large' ? LARGE.length : MANEGE.length;
    const [r1, r2] = ringR[p.ring];
    const sameCell = s.players.filter((q) => q.ring === p.ring && q.pos === p.pos && !q.eliminated);
    const k = sameCell.indexOf(p);
    const a = angle(p.pos + 0.5, n) + (k - (sameCell.length - 1) / 2) * 0.05;
    const r = (r1 + r2) / 2 - 30;
    return { p, x: C + r * Math.cos(a), y: C + r * Math.sin(a) };
  });

  return (
    <div class="board-wrap">
      <svg viewBox="0 0 1000 1000" role="img" aria-label="Plateau de jeu">
        <circle cx={C} cy={C} r={492} fill="var(--surface)" stroke="var(--line)" stroke-width="2" />
        {LARGE.map((cell, i) => {
          const a0 = angle(i, LARGE.length) + 0.006;
          const a1 = angle(i + 1, LARGE.length) - 0.006;
          const mid = (a0 + a1) / 2;
          const tx = C + 438 * Math.cos(mid);
          const ty = C + 438 * Math.sin(mid);
          const lx = C + 395 * Math.cos(mid);
          const ly = C + 395 * Math.sin(mid);
          let fill = '#3d8b5d', icon = '', title = '', sub = '';
          const owner = s.largeOwners[i];
          if (cell.kind === 'business') {
            icon = cell.icon; sub = short(cell.cost);
            title = `${cell.name} : ${fmt(cell.cost)}${cell.cashflow ? `, +${fmt(cell.cashflow)}/mois` : ''}${owner ? ` (appartient à ${playerById(s, owner)?.name})` : ''}`;
            fill = owner ? playerById(s, owner)?.color ?? fill : '#3d8b5d';
          } else if (cell.kind === 'dream') {
            const d = DREAMS.find((x) => x.id === cell.dreamId)!;
            icon = d.icon; sub = short(d.cost); fill = '#d1497b';
            const who = s.players.filter((p) => p.dreamId === d.id).map((p) => p.name).join(', ');
            title = `Projet de vie : ${d.name} (${fmt(d.cost)})${who ? `. Choisi par ${who}` : ''}`;
          } else {
            const info = LARGE_EVENT_INFO[cell.kind];
            icon = info.icon; fill = cell.kind === 'don' ? '#16a085' : '#6b5b4b';
            title = `${info.label} : ${info.help}`;
          }
          return (
            <g class="board-cell" key={'L' + i}>
              <title>{title}</title>
              <path d={sector(ringR.large[0], ringR.large[1], a0, a1)} fill={fill} opacity={owner ? 0.95 : 0.85} />
              <text x={tx} y={ty} text-anchor="middle" dominant-baseline="central" font-size="30">{icon}</text>
              {sub && <text x={lx} y={ly} text-anchor="middle" dominant-baseline="central" font-size="17" font-weight="700" fill="#fff">{sub}</text>}
            </g>
          );
        })}
        {MANEGE.map((cell, i) => {
          const info = MANEGE_INFO[cell];
          const a0 = angle(i, MANEGE.length) + 0.008;
          const a1 = angle(i + 1, MANEGE.length) - 0.008;
          const mid = (a0 + a1) / 2;
          const tx = C + 300 * Math.cos(mid);
          const ty = C + 300 * Math.sin(mid);
          const here = curP?.ring === 'manege' && curP.pos === i && s.phase === 'playing';
          return (
            <g class="board-cell" key={'M' + i}>
              <title>{`${info.label} : ${info.help}`}</title>
              <path d={sector(ringR.manege[0], ringR.manege[1], a0, a1)} fill={info.color} opacity={here ? 1 : 0.82}
                stroke={here ? 'var(--ink)' : 'none'} stroke-width="4" />
              <text x={tx} y={ty} text-anchor="middle" dominant-baseline="central" font-size="30">{info.icon}</text>
            </g>
          );
        })}
        <circle cx={C} cy={C} r={200} fill="var(--surface-2)" stroke="var(--line)" stroke-width="2" />
        <text x={C} y={C - 105} text-anchor="middle" font-family="var(--display)" font-weight="800" font-size="40" fill="var(--ink)">L'Échappée</text>
        <text x={C} y={C - 68} text-anchor="middle" font-size="21" fill="var(--ink-2)">{s.phase === 'lobby' ? 'En attente des joueurs' : turnLabel(s.month)}</text>
        <text x={C} y={C - 10} text-anchor="middle" font-size="44">{eco.icon}</text>
        <text x={C} y={C + 32} text-anchor="middle" font-size="24" font-weight="700" fill="var(--ink)">{eco.label}</text>
        <text x={C} y={C + 62} text-anchor="middle" font-size="19" fill="var(--ink-2)">Crédit immo : {(s.economy.mortgageRate * 100).toFixed(2).replace('.', ',')} %</text>
        <text x={C} y={C + 88} text-anchor="middle" font-size="19" fill="var(--ink-2)">Immobilier : {s.economy.reIndex >= 1 ? '+' : ''}{((s.economy.reIndex - 1) * 100).toFixed(1).replace('.', ',')} %</text>
        {s.lastRoll.length > 0 && (
          <g>
            {s.lastRoll.map((d, i) => {
              const x = C - (s.lastRoll.length * 50) / 2 + i * 50 + 3;
              return (
                <g key={i}>
                  <rect x={x} y={C + 110} width="44" height="44" rx="9" fill="var(--surface)" stroke="var(--ink)" stroke-width="3" />
                  <text x={x + 22} y={C + 133} text-anchor="middle" dominant-baseline="central" font-size="25" font-weight="800" fill="var(--ink)">{d}</text>
                </g>
              );
            })}
          </g>
        )}
        {pawns.map(({ p, x, y }) => (
          <g key={p.id} style={{ transition: 'transform 0.5s ease' }}>
            <title>{p.name}</title>
            <circle cx={x} cy={y} r={p.id === cur ? 21 : 17} fill={p.color} stroke={p.id === me ? 'var(--ink)' : '#fff'} stroke-width={p.id === me ? 5 : 3} />
            <text x={x} y={y + 1} text-anchor="middle" dominant-baseline="central" font-size="17" font-weight="800" fill="#fff">{p.name.slice(0, 1).toUpperCase() + (p.name.match(/\d+$/)?.[0] ?? '')}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
