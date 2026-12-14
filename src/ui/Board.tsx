import type { GameState } from '../engine/types';
import { MANEGE, MANEGE_INFO, LARGE, LARGE_EVENT_INFO, DREAMS } from '../engine/data/board';
import { PHASES } from '../engine/economy';
import { playerById, turnLabel } from '../engine/game';
import { fmt } from '../engine/finance';
import { SvgGlyph, CELL_GLYPH, EVENT_GLYPH, PHASE_GLYPH, LARGE_COLORS } from './icons';

const C = 500;
/** Encre du plateau : il reste crème en mode sombre, comme un vrai plateau posé sur le tapis. */
const INK = '#221F1A';
const INK_2 = '#6A6255';

function sector(r1: number, r2: number, a0: number, a1: number) {
  const p = (r: number, a: number) => `${C + r * Math.cos(a)} ${C + r * Math.sin(a)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${p(r2, a0)} A ${r2} ${r2} 0 ${large} 1 ${p(r2, a1)} L ${p(r1, a1)} A ${r1} ${r1} 0 ${large} 0 ${p(r1, a0)} Z`;
}

const angle = (i: number, n: number) => -Math.PI / 2 + (i / n) * Math.PI * 2;
const at = (r: number, a: number) => ({ x: C + r * Math.cos(a), y: C + r * Math.sin(a) });
const short = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`);
const initial = (name: string) => name.slice(0, 1).toUpperCase() + (name.match(/\d+$/)?.[0] ?? '');

/** Points d'une face de dé (grille 3 × 3). */
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

export function Board({ s, me }: { s: GameState; me: string }) {
  const cur = s.order[s.current];
  const curP = playerById(s, cur);
  const eco = PHASES[s.economy.phase];
  const ringR = { large: [362, 478], manege: [212, 336] } as const;

  const pawns = s.players.filter((p) => !p.eliminated && s.phase !== 'lobby').map((p) => {
    const n = p.ring === 'large' ? LARGE.length : MANEGE.length;
    const sameCell = s.players.filter((q) => q.ring === p.ring && q.pos === p.pos && !q.eliminated);
    const k = sameCell.indexOf(p);
    const a = angle(p.pos + 0.5, n) + (k - (sameCell.length - 1) / 2) * 0.07;
    const r = p.ring === 'large' ? 388 : 244;
    return { p, ...at(r, a) };
  });

  return (
    <div class="board-wrap">
      <svg viewBox="0 0 1000 1000" role="img" aria-label="Plateau de jeu">
        <circle cx={C} cy={C} r={496} fill="var(--board)" />
        <circle cx={C} cy={C} r={493} fill="none" stroke="var(--board-edge)" stroke-width="3" />

        {LARGE.map((cell, i) => {
          const a0 = angle(i, LARGE.length) + 0.007;
          const a1 = angle(i + 1, LARGE.length) - 0.007;
          const mid = (a0 + a1) / 2;
          const owner = s.largeOwners[i];
          const ownerP = owner ? playerById(s, owner) : undefined;
          const here = curP?.ring === 'large' && curP.pos === i && s.phase === 'playing';
          let fill: string = LARGE_COLORS.business, title = '', label = '';
          let glyph: Parameters<typeof SvgGlyph>[0]['name'] | null = null;
          if (cell.kind === 'business') {
            label = short(cell.cost);
            title = `${cell.name} : ${fmt(cell.cost)}${cell.cashflow ? `, +${fmt(cell.cashflow)}/mois` : ''}${ownerP ? ` (appartient à ${ownerP.name})` : ''}`;
            if (ownerP) fill = ownerP.color;
          } else if (cell.kind === 'dream') {
            const d = DREAMS.find((x) => x.id === cell.dreamId)!;
            fill = LARGE_COLORS.dream; glyph = 'etoile'; label = short(d.cost);
            const who = s.players.filter((p) => p.dreamId === d.id).map((p) => p.name).join(', ');
            title = `Projet de vie : ${d.name} (${fmt(d.cost)})${who ? `. Choisi par ${who}` : ''}`;
          } else {
            const info = LARGE_EVENT_INFO[cell.kind];
            fill = cell.kind === 'don' ? LARGE_COLORS.don : LARGE_COLORS.event; glyph = EVENT_GLYPH[cell.kind];
            title = `${info.label} : ${info.help}`;
          }
          const g = at(glyph && label ? 444 : 422, mid);
          const l = at(glyph ? 400 : 422, mid);
          return (
            <g class="board-cell" key={'L' + i}>
              <title>{title}</title>
              <path d={sector(ringR.large[0], ringR.large[1], a0, a1)} fill={fill} stroke={here ? 'var(--board)' : 'none'} stroke-width="6" />
              {glyph && <SvgGlyph name={glyph} x={g.x} y={g.y} size={30} />}
              {label && <text x={l.x} y={l.y} text-anchor="middle" dominant-baseline="central" font-size="21" font-weight="700" fill="#fff">{label}</text>}
            </g>
          );
        })}

        {MANEGE.map((cell, i) => {
          const info = MANEGE_INFO[cell];
          const a0 = angle(i, MANEGE.length) + 0.008;
          const a1 = angle(i + 1, MANEGE.length) - 0.008;
          const g = at(296, (a0 + a1) / 2);
          const here = curP?.ring === 'manege' && curP.pos === i && s.phase === 'playing';
          return (
            <g class="board-cell" key={'M' + i}>
              <title>{`${info.label} : ${info.help}`}</title>
              <path d={sector(ringR.manege[0], ringR.manege[1], a0, a1)} fill={info.color} stroke={here ? 'var(--board)' : 'none'} stroke-width="7" />
              {here && <path d={sector(ringR.manege[0] + 8, ringR.manege[1] - 8, a0 + 0.012, a1 - 0.012)} fill="none" stroke="#fff" stroke-width="3" opacity="0.85" />}
              <SvgGlyph name={CELL_GLYPH[cell]} x={g.x} y={g.y} size={34} />
            </g>
          );
        })}

        <circle cx={C} cy={C} r={198} fill="var(--board)" />
        <circle cx={C} cy={C} r={198} fill="none" stroke="var(--board-edge)" stroke-width="2" />
        <text x={C} y={C - 122} text-anchor="middle" font-size="17" font-weight="700" letter-spacing="3" fill={INK_2}>LE MANÈGE</text>
        <text x={C} y={C - 90} text-anchor="middle" font-size="22" fill={INK_2}>{s.phase === 'lobby' ? 'En attente des joueurs' : turnLabel(s.month)}</text>
        <SvgGlyph name={PHASE_GLYPH[s.economy.phase]} x={C} y={C - 38} size={50} color="#C98A1E" width={2} />
        <text x={C} y={C + 18} text-anchor="middle" font-family="var(--display)" font-size="34" font-weight="800" fill={INK}>{eco.label}</text>
        <text x={C} y={C + 52} text-anchor="middle" font-size="19" fill={INK_2}>Crédit immo {(s.economy.mortgageRate * 100).toFixed(2).replace('.', ',')} % · Immo {s.economy.reIndex >= 1 ? '+' : ''}{((s.economy.reIndex - 1) * 100).toFixed(1).replace('.', ',')} %</text>
        {s.lastRoll.length > 0 && (
          <g>
            {s.lastRoll.map((d, i) => {
              const size = 58, gap = 14;
              const x = C - (s.lastRoll.length * (size + gap) - gap) / 2 + i * (size + gap);
              const y = C + 80;
              return (
                <g key={i}>
                  <rect x={x} y={y + 4} width={size} height={size} rx="13" fill="var(--board-edge)" />
                  <rect x={x} y={y} width={size} height={size} rx="13" fill="#fff" stroke="var(--board-edge)" stroke-width="1.5" />
                  {(PIPS[d] ?? []).map(([cx, cy]) => <circle cx={x + 15 + cx * 14} cy={y + 15 + cy * 14} r="5.2" fill={INK} />)}
                </g>
              );
            })}
          </g>
        )}

        {pawns.map(({ p, x, y }) => {
          const r = p.id === cur ? 25 : 21;
          return (
            <g key={p.id} class="pawn">
              <title>{p.name}</title>
              <circle cx={x} cy={y + 4} r={r} fill="rgba(0,0,0,0.28)" />
              <circle cx={x} cy={y} r={r} fill={p.color} stroke={p.id === me ? INK : '#fff'} stroke-width={p.id === me ? 5 : 3.5} />
              <circle cx={x} cy={y} r={r - 6} fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="2" />
              <text x={x} y={y + 1} text-anchor="middle" dominant-baseline="central" font-size={p.id === cur ? 18 : 16} font-weight="800" fill="#fff">{initial(p.name)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
