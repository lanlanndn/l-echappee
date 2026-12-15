// Courbes de la bourse depuis le début de la partie : vue d'ensemble (base 100) et une courbe par titre.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { EcoPhase, GameState } from '../engine/types';
import { INSTRUMENTS } from '../engine/data/instruments';
import { PHASES } from '../engine/economy';
import { turnLabel } from '../engine/game';

/** Couleur fixe de chaque titre (variables --s1 à --s7, validées en clair et en sombre). */
export const SERIES = Object.fromEntries(INSTRUMENTS.map((i, k) => [i.symbol, `var(--s${k + 1})`]));

export interface PricePoint { m: number; label: string; prices: Record<string, number>; ph?: EcoPhase }

/** Cours relevés à chaque tour (instantanés), plus le cours actuel s'il a bougé depuis. */
export function priceSeries(s: GameState): PricePoint[] {
  const pts: PricePoint[] = s.history
    .filter((h) => h.prices)
    .map((h) => ({ m: h.m, label: h.m === s.history[0]?.m ? `Début (${turnLabel(h.m)})` : turnLabel(h.m), prices: h.prices!, ph: h.ph }));
  const now = s.economy.prices;
  const last = pts[pts.length - 1];
  if (!last || INSTRUMENTS.some((i) => last.prices[i.symbol] !== now[i.symbol])) {
    pts.push({ m: s.month, label: `Maintenant (${turnLabel(s.month)})`, prices: { ...now }, ph: s.economy.phase });
  }
  return pts;
}

const euro = (v: number) => `${v.toLocaleString('fr-FR', { maximumFractionDigits: v < 100 ? 2 : 0 })} €`;
const signed = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))} %`;

/** Bandes de fond : une par période de conjoncture. */
function PhaseBands({ pts, x, top, bottom }: { pts: PricePoint[]; x: (i: number) => number; top: number; bottom: number }) {
  const bands: { from: number; to: number; ph: EcoPhase }[] = [];
  pts.forEach((p, i) => {
    if (!p.ph) return;
    const b = bands[bands.length - 1];
    if (b && b.ph === p.ph && b.to === i - 1) b.to = i;
    else bands.push({ from: i, to: i, ph: p.ph });
  });
  const half = pts.length > 1 ? (x(1) - x(0)) / 2 : 0;
  return (
    <g aria-hidden="true">
      {bands.map((b) => (b.ph === 'recession' || b.ph === 'surchauffe') && (
        <rect x={Math.max(x(0), x(b.from) - half)} width={Math.min(x(pts.length - 1), x(b.to) + half) - Math.max(x(0), x(b.from) - half)}
          y={top} height={bottom - top} class={`band-${b.ph}`} />
      ))}
    </g>
  );
}

/** Repère vertical + infobulle, positionnés depuis la souris ou le doigt. */
function useHover(n: number, x0: number, x1: number, W: number) {
  const [i, setI] = useState<number | null>(null);
  const move = (e: PointerEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setI(n < 2 ? 0 : Math.max(0, Math.min(n - 1, Math.round(((px - x0) / (x1 - x0)) * (n - 1)))));
  };
  return { i, on: { onPointerMove: move, onPointerDown: move, onPointerLeave: () => setI(null) } };
}

/** Largeur réelle du conteneur, pour garder des libellés lisibles sur téléphone. */
function useWidth(initial: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => { const cw = Math.round(e.contentRect.width); if (cw > 0) setW(cw); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, w };
}

// ---------------------------------------------------------------- vue d'ensemble

export function MarketOverview({ s }: { s: GameState }) {
  const pts = priceSeries(s);
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const { ref, w } = useWidth(720);
  const W = Math.max(260, w), H = W < 520 ? 220 : 280, L = 40, R = 10, T = 12, B = 26;
  const shown = INSTRUMENTS.filter((i) => !hidden[i.symbol]);
  const base = pts[0].prices;
  const idx = (k: number, sym: string) => (pts[k].prices[sym] / base[sym]) * 100;
  const vals = pts.flatMap((_, k) => shown.map((i) => idx(k, i.symbol)));
  let min = Math.min(100, ...vals), max = Math.max(100, ...vals);
  const pad = (max - min) * 0.08 || 10;
  min = Math.max(0, min - pad); max += pad;
  const x = (k: number) => L + (pts.length < 2 ? (W - L - R) / 2 : (k / (pts.length - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const ticks = niceTicks(min, max, 4);
  const { i: hov, on } = useHover(pts.length, x(0), x(pts.length - 1), W);
  const tipLeft = hov !== null && x(hov) > W * 0.6;

  return (
    <div class="card chart-card">
      <div class="row">
        <h3 class="spacer">Tous les titres depuis le début</h3>
        <span class="tiny">Base 100 au premier tour</span>
      </div>
      <div class="legend" role="group" aria-label="Afficher ou masquer un titre">
        {INSTRUMENTS.map((inst) => {
          const perf = pts[pts.length - 1].prices[inst.symbol] / base[inst.symbol] - 1;
          return (
            <button class={`legend-item ${hidden[inst.symbol] ? 'off' : ''}`} aria-pressed={!hidden[inst.symbol]}
              onClick={() => setHidden({ ...hidden, [inst.symbol]: !hidden[inst.symbol] })}>
              <span class="key-swatch" style={{ background: SERIES[inst.symbol] }} />
              {inst.name.replace(/ \(.*\)$/, '')} <span class={perf >= 0 ? 'good' : 'bad'}>{signed(perf)}</span>
            </button>
          );
        })}
      </div>
      <div class="chart-wrap" ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} class="chart" role="img" aria-label="Évolution de tous les titres, en base 100 au début de la partie" {...on}>
          <PhaseBands pts={pts} x={x} top={T} bottom={H - B} />
          {ticks.map((t) => (
            <g>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} class={t === 100 ? 'axis-base' : 'grid'} />
              <text x={L - 6} y={y(t) + 4} text-anchor="end" class="axis-label">{t}</text>
            </g>
          ))}
          <text x={L} y={H - 8} class="axis-label">{pts[0].label.replace(/^Début \((.*)\)$/, '$1')}</text>
          {pts.length > 1 && <text x={W - R} y={H - 8} text-anchor="end" class="axis-label">{turnLabel(pts[pts.length - 1].m)}</text>}
          {shown.map((inst) => pts.length > 1
            ? <polyline class="series" style={{ stroke: SERIES[inst.symbol] }} points={pts.map((_, k) => `${x(k)},${y(idx(k, inst.symbol))}`).join(' ')} />
            : <circle cx={x(0)} cy={y(100)} r={4} style={{ fill: SERIES[inst.symbol] }} />)}
          {hov !== null && (
            <g>
              <line x1={x(hov)} x2={x(hov)} y1={T} y2={H - B} class="crosshair" />
              {shown.map((inst) => <circle cx={x(hov)} cy={y(idx(hov, inst.symbol))} r={4.5} class="hover-dot" style={{ fill: SERIES[inst.symbol] }} />)}
            </g>
          )}
        </svg>
        {hov !== null && (
          <div class="chart-tip" style={{ left: `${(x(hov) / W) * 100}%`, transform: tipLeft ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)' }}>
            <b>{pts[hov].label}</b>
            {pts[hov].ph && <div class="tiny">{PHASES[pts[hov].ph!].label}</div>}
            {shown.slice().sort((a, b) => idx(hov, b.symbol) - idx(hov, a.symbol)).map((inst) => (
              <div class="tip-row">
                <span class="key-swatch" style={{ background: SERIES[inst.symbol] }} />
                <span class="spacer">{inst.name.replace(/ \(.*\)$/, '')}</span>
                <span class="num">{euro(pts[hov].prices[inst.symbol])}</span>
                <span class={`num ${idx(hov, inst.symbol) >= 100 ? 'good' : 'bad'}`}>{signed(idx(hov, inst.symbol) / 100 - 1)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <p class="tiny"><span class="band-key band-recession" /> Récession <span class="band-key band-surchauffe" /> Surchauffe · Survolez ou touchez la courbe pour lire les cours. Cliquez sur un titre pour le masquer.</p>
    </div>
  );
}

// ---------------------------------------------------------------- courbe d'un titre

export function StockChart({ s, symbol, avgPrice }: { s: GameState; symbol: string; avgPrice?: number }) {
  const pts = priceSeries(s);
  const { ref, w } = useWidth(320);
  const W = Math.max(200, w), H = 110, L = 4, R = 4, T = 14, B = 14;
  const vals = pts.map((p) => p.prices[symbol]);
  if (avgPrice) vals.push(avgPrice);
  let min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.12 || max * 0.05 || 1;
  min -= pad; max += pad;
  const x = (k: number) => L + (pts.length < 2 ? (W - L - R) / 2 : (k / (pts.length - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const line = pts.map((p, k) => `${x(k)},${y(p.prices[symbol])}`).join(' ');
  const { i: hov, on } = useHover(pts.length, x(0), x(pts.length - 1), W);
  const hi = vals.indexOf(Math.max(...pts.map((p) => p.prices[symbol])));
  const lo = vals.indexOf(Math.min(...pts.map((p) => p.prices[symbol])));
  const color = SERIES[symbol];
  const name = INSTRUMENTS.find((i) => i.symbol === symbol)!.name;
  const tipLeft = hov !== null && x(hov) > W * 0.55;

  return (
    <div class="chart-wrap" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} class="chart spark" role="img" aria-label={`Cours de ${name} depuis le début : de ${euro(vals[0])} à ${euro(pts[pts.length - 1].prices[symbol])}`} {...on}>
        <PhaseBands pts={pts} x={x} top={T - 6} bottom={H - B + 6} />
        {avgPrice !== undefined && (
          <g>
            <line x1={L} x2={W - R} y1={y(avgPrice)} y2={y(avgPrice)} class="avg-line" />
            <text x={L + 2} y={y(avgPrice) - 4} class="axis-label">Votre prix moyen {euro(avgPrice)}</text>
          </g>
        )}
        {pts.length > 1 && (
          <>
            <polygon class="area" style={{ fill: color }} points={`${x(0)},${H - B + 6} ${line} ${x(pts.length - 1)},${H - B + 6}`} />
            <polyline class="series" style={{ stroke: color }} points={line} />
            <text x={x(hi)} y={y(vals[hi]) - 5} text-anchor={hi < pts.length / 2 ? 'start' : 'end'} class="axis-label">{euro(vals[hi])}</text>
            {lo !== hi && <text x={x(lo)} y={y(vals[lo]) + 13} text-anchor={lo < pts.length / 2 ? 'start' : 'end'} class="axis-label">{euro(vals[lo])}</text>}
          </>
        )}
        <circle cx={x(pts.length - 1)} cy={y(pts[pts.length - 1].prices[symbol])} r={4} class="hover-dot" style={{ fill: color }} />
        {hov !== null && (
          <g>
            <line x1={x(hov)} x2={x(hov)} y1={T - 6} y2={H - B + 6} class="crosshair" />
            <circle cx={x(hov)} cy={y(pts[hov].prices[symbol])} r={4.5} class="hover-dot" style={{ fill: color }} />
          </g>
        )}
      </svg>
      {hov !== null && (
        <div class="chart-tip" style={{ left: `${(x(hov) / W) * 100}%`, transform: tipLeft ? 'translateX(calc(-100% - 10px))' : 'translateX(10px)' }}>
          <b>{pts[hov].label}</b>
          <div class="num">{euro(pts[hov].prices[symbol])} <span class={pts[hov].prices[symbol] >= vals[0] ? 'good' : 'bad'}>{signed(pts[hov].prices[symbol] / vals[0] - 1)} depuis le début</span></div>
        </div>
      )}
    </div>
  );
}

/** Graduations « rondes » pour l'axe vertical. */
function niceTicks(min: number, max: number, n: number): number[] {
  const raw = (max - min) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw) ?? raw;
  const out: number[] = [];
  for (let t = Math.ceil(min / step) * step; t <= max; t += step) out.push(Math.round(t * 100) / 100);
  return out;
}
