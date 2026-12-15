import { useEffect, useRef, useState } from 'preact/hooks';
import type { GameState, Player } from '../engine/types';
import { DEALS } from '../engine/data/cards';
import { LARGE, LARGE_SMALL } from '../engine/data/board';
import { playerById } from '../engine/game';
import { SLOTS, VIEW } from './angers/slots';

/** Biens situés à Angers, par lieu de la carte. */
const NAMES: Record<string, string[]> = {};
const named = (place: string | undefined, name: string) => {
  if (!place) return;
  (NAMES[place] ??= []).includes(name) || NAMES[place].push(name);
};
for (const d of DEALS) named(d.place, d.title);
for (const c of LARGE) if (c.kind === 'business') named(c.place, c.name);
for (const a of LARGE_SMALL) named(a.place, a.name);

export const MAP_TOTAL = Object.values(SLOTS).reduce((n, v) => n + v.length, 0);

const seqOf = (id: string) => Number(id.match(/(\d+)$/)?.[1] ?? 0);
const dealPlace = (id: string) => DEALS.find((d) => d.id === id)?.place;

/** Bien d'un joueur placé sur la carte. */
export interface MapAsset { place: string; name: string; seq: number }

/** Biens de chaque joueur situés à Angers. */
export function mapAssets(s: GameState, p: Player): MapAsset[] {
  const out: MapAsset[] = [];
  for (const q of p.properties) {
    const place = dealPlace(q.cardId);
    if (place) out.push({ place, name: q.name, seq: seqOf(q.id) });
  }
  for (const b of p.businesses) {
    const place = dealPlace(b.id.replace(/-\d+$/, ''));
    if (place) out.push({ place, name: b.name, seq: seqOf(b.id) });
  }
  for (const a of p.largeSmall ?? []) {
    const place = LARGE_SMALL.find((x) => x.id === a.id)?.place;
    if (place) out.push({ place, name: a.name, seq: seqOf(a.uid) });
  }
  for (const [i, owner] of Object.entries(s.largeOwners)) {
    const c = LARGE[+i];
    if (owner === p.id && c?.kind === 'business' && c.place) out.push({ place: c.place, name: c.name, seq: 0 });
  }
  return out;
}

/** Propriétaire de chaque bâtiment : lieu → identifiants des joueurs, dans l'ordre des achats. */
export function mapOwners(s: GameState): Record<string, string[]> {
  const all: { place: string; pid: string; seq: number }[] = [];
  for (const id of s.order) {
    const p = playerById(s, id);
    if (!p || p.eliminated) continue;
    for (const a of mapAssets(s, p)) all.push({ place: a.place, pid: p.id, seq: a.seq });
  }
  all.sort((a, b) => a.seq - b.seq);
  const out: Record<string, string[]> = {};
  for (const a of all) {
    const list = (out[a.place] ??= []);
    if (!list.includes(a.pid) && list.length < (SLOTS[a.place]?.length ?? 0)) list.push(a.pid);
  }
  return out;
}

/** Nombre de bâtiments colorés par joueur. */
export function mapCounts(owners: Record<string, string[]>): Record<string, number> {
  const n: Record<string, number> = {};
  for (const list of Object.values(owners)) for (const pid of list) n[pid] = (n[pid] ?? 0) + 1;
  return n;
}

/** Assombrit (f < 1) ou éclaircit (f > 1) une couleur #rrggbb. */
function shade(hex: string, f: number) {
  const m = hex.match(/^#([0-9a-f]{6})$/i);
  if (!m) return hex;
  const v = parseInt(m[1], 16);
  const ch = (c: number) => Math.max(0, Math.min(255, Math.round(f > 1 ? c + (255 - c) * (f - 1) : c * f)));
  return '#' + [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => ch(c).toString(16).padStart(2, '0')).join('');
}

const FREE = ['#e8e1d2', '#cfc6b4', '#ffffff'];
const BASE = `${import.meta.env.BASE_URL}angers-3d.svg`;

/** Maquette 3D du centre d'Angers : les bâtiments des biens prennent la couleur de leur propriétaire. */
export function AngersMap({ s, pins = true }: { s: GameState; pins?: boolean }) {
  const owners = mapOwners(s);
  const keys = Object.entries(owners).flatMap(([place, list]) => list.map((pid, i) => `${place}/${i}/${pid}`));
  const prev = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<string[]>([]);
  const sig = keys.join(',');
  useEffect(() => {
    const before = prev.current;
    prev.current = new Set(keys);
    if (!before) return;
    const added = keys.filter((k) => !before.has(k));
    if (!added.length) return;
    setFresh(added);
    const t = setTimeout(() => setFresh([]), 6000);
    return () => clearTimeout(t);
  }, [sig]);

  const slots = Object.entries(SLOTS).flatMap(([place, list]) => list.map((sl, i) => ({ place, i, sl, pid: owners[place]?.[i] })));
  slots.sort((a, b) => a.sl.depth - b.sl.depth);
  return (
    <div class="angers-map" style={{ aspectRatio: `${VIEW.w} / ${VIEW.h}` }}>
      <img src={BASE} alt="" draggable={false} />
      <svg viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} role="img" aria-label="Maquette 3D du centre d'Angers avec les biens des joueurs">
        {slots.map(({ place, i, sl, pid }) => {
          const p = pid ? playerById(s, pid) : undefined;
          const fill = p ? [shade(p.color, 0.78), shade(p.color, 0.58), shade(p.color, 1.08)] : FREE;
          const stroke = p ? shade(p.color, 0.42) : '#8a8170';
          const label = (NAMES[place] ?? []).join(' / ');
          return (
            <g key={`${place}/${i}`}>
              <title>{label}{p ? ` : ${p.name}` : ' : à vendre'}</title>
              {sl.parts.map(([k, d]) => <path d={d} fill={fill[k]} stroke={stroke} stroke-width={0.8} stroke-linejoin="round" />)}
            </g>
          );
        })}
        {pins && slots.filter((x) => x.pid).map(({ place, i, sl, pid }) => {
          const p = playerById(s, pid!)!;
          const [x, y] = sl.pin;
          const isNew = fresh.includes(`${place}/${i}/${pid}`);
          return (
            <g key={`pin-${place}/${i}`} class="angers-pin">
              <line x1={x} y1={y} x2={x} y2={y - 46} stroke="#3b342a" stroke-width={2.5} />
              {isNew && <circle class="angers-pulse" cx={x} cy={y - 58} r={13} fill="none" stroke={p.color} stroke-width={5} />}
              <circle cx={x} cy={y - 58} r={13} fill={p.color} stroke="#fbf7ee" stroke-width={4} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Barre de répartition des bâtiments entre les joueurs. */
export function MapShare({ s, owners }: { s: GameState; owners: Record<string, string[]> }) {
  const n = mapCounts(owners);
  return (
    <div class="map-share" aria-hidden="true">
      {s.order.filter((id) => n[id]).map((id) => <span style={{ flex: n[id], background: playerById(s, id)!.color }} />)}
      <span class="free" style={{ flex: MAP_TOTAL - Object.values(n).reduce((a, b) => a + b, 0) }} />
    </div>
  );
}

/** Carte du panneau de gauche (ordinateur). */
export function AngersCard({ s, onOpen }: { s: GameState; onOpen: () => void }) {
  const owners = mapOwners(s);
  const taken = Object.values(mapCounts(owners)).reduce((a, b) => a + b, 0);
  return (
    <button class="angers-card" onClick={onOpen} aria-label="Agrandir la carte d'Angers">
      <AngersMap s={s} />
      <span class="angers-pill">Angers</span>
      <span class="angers-foot">
        <span class="row nowrap"><b class="grow">PARC IMMOBILIER</b><span><b>{taken}</b> / {MAP_TOTAL} biens</span></span>
        <MapShare s={s} owners={owners} />
      </span>
    </button>
  );
}

/** Vignette « Angers 3D » à côté des joueurs (téléphone). */
export function AngersThumb({ s, onOpen }: { s: GameState; onOpen: () => void }) {
  return (
    <button class="angers-thumb" onClick={onOpen} aria-label="Ouvrir la maquette 3D d'Angers">
      <AngersMap s={s} pins={false} />
      <span>Angers 3D</span>
    </button>
  );
}

/** Vue complète : carte et biens de chaque joueur. */
export function AngersPanel({ s }: { s: GameState }) {
  const owners = mapOwners(s);
  const n = mapCounts(owners);
  const taken = Object.values(n).reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...Object.values(n), MAP_TOTAL - taken);
  return (
    <div class="col angers-panel">
      <p class="small muted">Centre-ville · {taken} biens achetés sur {MAP_TOTAL}. Chaque bien acheté prend la couleur de son propriétaire.</p>
      <div class="angers-big"><AngersMap s={s} /></div>
      <div class="col">
        {s.order.map((id) => {
          const p = playerById(s, id)!;
          const list = mapAssets(s, p);
          return (
            <div class="angers-row">
              <span class="avatar sm" style={{ background: p.color }}>{p.name.slice(0, 1).toUpperCase() + (p.name.match(/\d+$/)?.[0] ?? '')}</span>
              <b class="angers-name ellipsis">{p.name}</b>
              <span class="angers-bar"><span style={{ width: `${((n[id] ?? 0) / max) * 100}%`, background: p.color }} /></span>
              <b class="angers-n">{n[id] ?? 0}</b>
              {list.length > 0 && <span class="angers-list small muted">{[...new Set(list.map((a) => a.name))].join(' · ')}</span>}
            </div>
          );
        })}
        <div class="angers-row">
          <span class="avatar sm free" aria-hidden="true" />
          <b class="angers-name">Libres</b>
          <span class="angers-bar"><span style={{ width: `${((MAP_TOTAL - taken) / max) * 100}%`, background: '#cfc6b4' }} /></span>
          <b class="angers-n">{MAP_TOTAL - taken}</b>
        </div>
      </div>
    </div>
  );
}
