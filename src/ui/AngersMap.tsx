import { useEffect, useRef, useState } from 'preact/hooks';
import type { Action, GameState, Player, Property } from '../engine/types';
import { fmt, propertyValue } from '../engine/finance';
import { WORKS, canRenovate, worksQuote } from '../engine/renovation';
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

type Act = (a: Action) => Promise<void>;

/** Étiquette DPE aux couleurs officielles. */
function Dpe({ v }: { v: string }) {
  return <span class={`dpe dpe-${/^[A-G]$/.test(v) ? v : 'na'}`} title={`Diagnostic de performance énergétique : ${v}`}>{v}</span>;
}

const pct = (x: number) => `${Math.round(x * 100)} %`;

/** Fiche « Travaux » : coût, durée, gains possibles et risques, puis confirmation. */
function WorksCard({ s, p, pr, act, onClose }: { s: GameState; p: Player; pr: Property; act: Act; onClose: () => void }) {
  const q = worksQuote(pr);
  const value = propertyValue(pr, s.economy.reIndex);
  const cash = p.ring === 'large' ? p.cash + (p.holdingCo?.cash ?? 0) + (p.sci?.cash ?? 0) : p.cash;
  const short = q.cost > cash;
  const best = Math.max(...q.odds.map((o) => o.p));
  return (
    <div class="works card col">
      <div class="row nowrap"><b class="grow">🏗️ Rénovation énergétique</b><button class="sm ghost" onClick={onClose} aria-label="Fermer">✕</button></div>
      <p class="small">Isolation des murs et de la toiture, fenêtres double vitrage, ventilation et chauffage. Environ {q.surface} m² à {fmt(q.rate)}/m², plus l'audit énergétique.</p>
      <div class="works-figs">
        <div><span>Devis, payé d'avance</span><b>{fmt(q.cost)}</b></div>
        <div><span>Chantier</span><b>{q.months} mois</b></div>
        <div><span>Valeur actuelle</span><b>{fmt(value)}</b></div>
        <div><span>Loyer actuel</span><b>{fmt(pr.rent)}</b></div>
      </div>
      <b class="small">Le DPE passe de {pr.dpe} à…</b>
      <div class="works-odds">
        {q.odds.map((o) => (
          <div class={`works-odd${o.p === best ? ' likely' : ''}`}>
            <Dpe v={o.dpe} />
            <span class="works-bar"><span style={{ width: `${(o.p / best) * 100}%` }} /></span>
            <b>{pct(o.p)}</b>
            <span class="small muted">+{pct(o.valuePct)} de valeur (≈ {fmt(value * o.valuePct)}), loyer {fmt(o.rent)}</span>
          </div>
        ))}
      </div>
      <p class="small"><b class="good">Gains.</b> Plus le DPE monte, plus le bien prend de valeur (+{pct(WORKS.valuePerClass)} par classe gagnée) et plus le loyer augmente (+{pct(WORKS.rentPerClass)} par classe). {pr.banned ? 'Le logement redevient louable.' : pr.dpe === 'G' ? 'Le logement échappe à l\'interdiction de louer les passoires.' : ''} À la revente, les travaux se déduisent de la plus-value.</p>
      <p class="small"><b class="bad">Risques.</b>{p.ring === 'manege' ? ` Pas de loyer pendant les ${q.months} mois de chantier (${fmt(pr.rent * q.months)} de manque à gagner).` : ' Les locataires restent pendant le chantier.'} Une fois sur trois, le devis dérape de {pct(WORKS.overrunMin)} à {pct(WORKS.overrunMax)} (jusqu'à {fmt(q.overrunMax)} de plus, prélevés à la fin du chantier). Plus rarement ({pct(WORKS.bankrupt)}), l'artisan fait faillite : chantier annulé, seulement {fmt(q.refund)} remboursés et le DPE ne bouge pas.</p>
      <p class="small muted">Un seul chantier par bien, même s'il est annulé.</p>
      <div class="row">
        <button class="primary" disabled={short} onClick={() => { act({ type: 'renovate', propertyId: pr.id }); onClose(); }}>Lancer les travaux ({fmt(q.cost)})</button>
        {short && <span class="small bad">Il manque {fmt(q.cost - Math.max(0, cash))}.</span>}
      </div>
    </div>
  );
}

/** Biens immobiliers d'un joueur, avec le bouton « Travaux » pour les siens. */
function PropertyList({ s, p, mine, act }: { s: GameState; p: Player; mine: boolean; act?: Act }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!p.properties.length && !p.casino) return null;
  return (
    <ul class="prop-list">
      {p.properties.map((pr) => {
        const status = pr.works ? `🏗️ Travaux : encore ${pr.works.left} mois` : pr.banned ? '⛔ Interdit à la location' : pr.renovated ? '✓ Déjà rénové' : '';
        return (
          <li key={pr.id}>
            <div class="prop-row">
              <Dpe v={pr.dpe} />
              <span class="grow ellipsis" title={pr.name}>{pr.name}</span>
              <span class="small muted prop-fig">{fmt(propertyValue(pr, s.economy.reIndex))} · {fmt(pr.rent)}/mois</span>
              {mine && act && canRenovate(pr) && s.phase === 'playing' && !p.eliminated
                && <button class="sm" aria-expanded={open === pr.id} onClick={() => setOpen(open === pr.id ? null : pr.id)}>Travaux</button>}
            </div>
            {status && <span class="small muted prop-status">{status}</span>}
            {open === pr.id && <WorksCard s={s} p={p} pr={pr} act={act!} onClose={() => setOpen(null)} />}
          </li>
        );
      })}
      {p.casino && (
        <li key="casino">
          <div class="prop-row">
            <span aria-hidden="true">🎰</span>
            <span class="grow ellipsis" title="Parts du casino d'Angers">Casino d'Angers (parts)</span>
            <span class="small muted prop-fig" title={`Rapporté depuis l'achat des parts (${fmt(p.casino.paid)} investis)`}>{fmt(p.casino.earned)} rapportés</span>
          </div>
        </li>
      )}
    </ul>
  );
}

/** Vue complète : carte et biens de chaque joueur. */
export function AngersPanel({ s, me, act }: { s: GameState; me?: string; act?: Act }) {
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
              {(p.properties.length > 0 || p.casino) && <div class="angers-list"><PropertyList s={s} p={p} mine={p.id === me} act={act} /></div>}
              {(() => {
                const others = [...new Set(list.filter((a) => !p.properties.some((pr) => pr.name === a.name)).map((a) => a.name))];
                return others.length > 0 && <span class="angers-list small muted">🏪 {others.join(' · ')}</span>;
              })()}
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
