// Machines à sous vidéo du casino : Dragon d'Or (Hold & Spin), Avalanche Sucrée (cascades) et Millionnaire d'Angers
// (jackpots progressifs partagés). Le moteur résout chaque lancer d'un coup ; ici, on le rejoue étape par étape.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { CasinoResult, GameState, Player } from '../engine/types';
import { fmt } from '../engine/finance';
import {
  DRAGON_SYMS, DRAGON_TABLE, DRAGON_ORBS, DRAGON_JACKPOT, DRAGON_GRAND, DRAGON_TRIGGER, DRAGON_RESPINS, dragonFrames, dragonLeft, waysCells, waysPay,
  BZ_SYMS, BZ_SCATTER, BZ_TABLE, BZ_SCATTER_PAY, BZ_FREE, BZ_RETRIGGER, BZ_BUY, BZ_CAP, BZ_BOMBS, bonanzaWins, isBomb, bombValue, scatters,
  MEGA_SYMS, MEGA_TABLE, POTS, POT_LABEL, POT_SEED, POT_ODDS, WHEEL, megaWheelChance, type Pot,
} from '../engine/machines';

const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M€` : n >= 10_000 ? `${Math.round(n / 1000)} k€` : n >= 1000 ? `${(n / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} k€` : `${Math.round(n)} €`);

/** Rejoue un coup étape par étape (durées en ms) ; à l'ouverture de l'onglet, le dernier coup s'affiche déjà fini. */
function usePlayback(n: number | undefined, durations: number[]) {
  const seen = useRef(n);
  const [step, setStep] = useState(Number.POSITIVE_INFINITY);
  useEffect(() => {
    if (n === undefined || n === seen.current) return;
    seen.current = n;
    setStep(0);
  }, [n]);
  useEffect(() => {
    if (step >= durations.length) return;
    const t = setTimeout(() => setStep(step + 1), durations[step] * (reduced() ? 0.35 : 1));
    return () => clearTimeout(t);
  }, [step, n]);
  return { step: Math.min(step, durations.length), playing: step < durations.length, skip: () => setStep(Number.POSITIVE_INFINITY) };
}

/** Compteur de gains, comme sur les écrans des vrais casinos : le gain s'affiche en grand, même quand il est inférieur à la mise. */
function WinMeter({ r, shown, playing }: { r: CasinoResult; shown: number; playing: boolean }) {
  const x = r.ret / r.bet;
  const tier = !playing && x >= 100 ? 'GAIN ÉPIQUE' : !playing && x >= 30 ? 'MÉGA GAIN' : !playing && x >= 10 ? 'GROS GAIN' : '';
  const net = r.ret - r.bet;
  return (
    <div class={`win-meter ${shown > 0 ? 'won' : ''} ${tier ? 'big' : ''}`} role="status">
      {tier && <span class="win-tier">{tier}</span>}
      <span class="win-label">Gain</span>
      <b class="win-amount">{fmt(shown)}</b>
      {!playing && <span class="tiny win-net">misé {fmt(r.bet)} · {net >= 0 ? `+${fmt(net)}` : `${fmt(net)}`} sur ce coup</span>}
    </div>
  );
}

function Controls({ playing, skip, children }: { playing: boolean; skip: () => void; children: preact.ComponentChildren }) {
  return <div class="row">{children}{playing && <button class="sm" onClick={skip}>Passer l'animation</button>}</div>;
}

export interface MachineProps { s: GameState; p: Player | undefined; bet: number; disabled: boolean; play: (buy?: boolean) => void; setPlaying: (b: boolean) => void }

/** Vrai pendant qu'une machine rejoue un coup : l'annonce d'un gros gain attend la fin de l'animation. */
export const machineBusy = { on: false };

function useReportPlaying(playing: boolean, setPlaying: (b: boolean) => void) {
  useEffect(() => { setPlaying(playing); machineBusy.on = playing; return () => { setPlaying(false); machineBusy.on = false; }; }, [playing]);
}

// ---------------------------------------------------------------- Dragon d'Or

const orbLabel = (v: number, bet: number) => DRAGON_JACKPOT[v] ?? short(v * bet);

export function Dragon({ p, bet, disabled, play, setPlaying }: MachineProps) {
  const last = p?.casinoLast?.game === 'dragon' ? p.casinoLast : undefined;
  const d = last?.dragon;
  const frames = d ? dragonFrames(d) : [];
  const lefts = d ? dragonLeft(d) : [];
  const durations = d ? [900, ...(d.hold ? [1600, ...d.hold.steps.map(() => 800), 900] : [])] : [];
  const { step, playing, skip } = usePlayback(last?.n, durations);
  useReportPlaying(playing, setPlaying);
  const spinning = playing && step === 0;
  const inHold = !!d?.hold && step >= 1;
  const fi = Math.max(0, Math.min(step - 1, frames.length - 1));
  const orbs = inHold ? frames[fi] : d?.orbs ?? [];
  const lb = last?.bet ?? bet;
  const hl = d && !inHold ? waysCells(d.grid, waysPay(d.grid, DRAGON_TABLE).wins) : new Set<number>();
  const fresh = new Set(inHold && step >= 2 && d!.hold!.steps[step - 2] ? d!.hold!.steps[step - 2].map(([i]) => i) : []);
  const shown = !last ? 0 : !playing ? last.ret : inHold ? lb * (d!.ways + orbs.reduce((a, v) => a + v, 0)) : step >= 1 ? lb * d!.ways : 0;
  const grid = d?.grid ?? [0, 3, 5, 1, 0, 4, 2, 0, 5, 4, 1, 3, 0, 5, 2];
  return (
    <div class="card col casino-game">
      <div class={`cabinet dragon ${spinning ? 'spinning' : ''} ${inHold ? 'hold' : ''}`}>
        <div class="cab-top">
          {inHold ? <span class="hold-count" aria-live="polite">Relances : {'●'.repeat(Math.min(lefts[fi] ?? 0, DRAGON_RESPINS))}{'○'.repeat(DRAGON_RESPINS - Math.min(lefts[fi] ?? 0, DRAGON_RESPINS))}</span>
            : <span>🐉 Dragon d'Or · 243 combinaisons</span>}
          <span class="cab-jp">GRAND {short(DRAGON_GRAND * lb)}</span>
        </div>
        <div class="vgrid g5x3" aria-label={spinning ? 'Les rouleaux tournent' : 'Grille du Dragon d\'Or'}>
          {grid.map((sym, i) => {
            const v = orbs[i] ?? 0;
            if (spinning) return <span class="vcell" style={{ animationDelay: `${(i % 5) * 60}ms` }}>{DRAGON_SYMS[(i * 7 + 3) % 6]}</span>;
            if (v > 0) return <span class={`vcell orb ${DRAGON_JACKPOT[v] ? 'jp' : ''} ${fresh.has(i) ? 'pop' : ''}`}><span class="orb-fire">🔥</span><b>{orbLabel(v, lb)}</b></span>;
            if (inHold) return <span class="vcell empty" />;
            return <span class={`vcell ${hl.has(i) ? 'hit' : ''}`}>{DRAGON_SYMS[sym] ?? '🐉'}</span>;
          })}
        </div>
        {inHold && step === 1 && <div class="cab-banner">🔥 HOLD & SPIN 🔥</div>}
        {d?.hold?.grand && !playing && <div class="cab-banner gold">GRAND JACKPOT</div>}
      </div>
      {last && !spinning && <WinMeter r={last} shown={shown} playing={playing} />}
      <Controls playing={playing} skip={skip}><button class="primary big" disabled={disabled || playing} onClick={() => play()}>Lancer · {fmt(bet)}</button></Controls>
      <details class="small">
        <summary>Règles et table des gains</summary>
        <p class="tiny">5 rouleaux de 3 symboles, 243 combinaisons : un symbole paie s'il apparaît sur au moins 3 rouleaux consécutifs en partant de la gauche, n'importe où sur chaque rouleau. Gain multiplié par le nombre de combinaisons.</p>
        <table class="paytable"><tbody>
          <tr><td /><td>×3</td><td>×4</td><td>×5</td></tr>
          {DRAGON_TABLE.map((t, i) => <tr><td>{DRAGON_SYMS[i]}</td>{t.map((m) => <td>{fmt(m * bet)}</td>)}</tr>)}
        </tbody></table>
        <p class="tiny"><b>Boules de feu 🔥</b> : chacune porte un montant (de {fmt(bet)} à {fmt(15 * bet)}) ou un jackpot : MINI {fmt(20 * bet)}, MINEUR {fmt(50 * bet)}, MAJEUR {fmt(200 * bet)}. <b>{DRAGON_TRIGGER} boules ou plus</b> lancent le <b>Hold & Spin</b> : les boules restent en place et vous avez {DRAGON_RESPINS} relances ; chaque nouvelle boule remet le compteur à {DRAGON_RESPINS}. À la fin, toutes les boules sont payées. Les 15 cases remplies : <b>GRAND jackpot</b> de {fmt(DRAGON_GRAND * bet)} en plus.</p>
        <p class="tiny">Valeurs des boules : {DRAGON_ORBS.map(([v]) => DRAGON_JACKPOT[v] ?? `×${v}`).join(', ')}. La machine redistribue 93,4 % des mises en moyenne (calcul exact) : environ un Hold & Spin tous les 144 lancers.</p>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------- Avalanche Sucrée

const bzChar = (ch: string) => (ch === 's' ? BZ_SCATTER : isBomb(ch) ? '' : BZ_SYMS[ch.charCodeAt(0) - 97] ?? '');

interface BzFrame { grid: string; ms: number; spin?: boolean; banner?: string; hl?: Set<string>; total: number; fs?: { i: number; n: number; mult: number } }

function bonanzaFrames(r: CasinoResult): BzFrame[] {
  const b = r.bonanza!;
  const out: BzFrame[] = [];
  let total = 0;
  const first = b.base?.steps[0] ?? b.free?.[0]?.steps[0] ?? '';
  out.push({ grid: first, ms: 800, spin: true, total });
  if (b.base) {
    for (const g of b.base.steps) {
      const w = bonanzaWins(g);
      if (w.win) { total += w.win; out.push({ grid: g, ms: 750, hl: w.syms, total }); } else out.push({ grid: g, ms: 450, total });
    }
    if (b.scatPay) { total += b.scatPay; const g = b.base.steps[b.base.steps.length - 1]; out.push({ grid: g, ms: 900, hl: new Set(['s']), total, banner: `${b.scat} sucettes !` }); }
  }
  if (b.free) {
    let n = BZ_FREE;
    out.push({ grid: out[out.length - 1].grid, ms: 1800, banner: b.bought ? `🍭 Bonus acheté : ${BZ_FREE} tours gratuits 🍭` : `🍭 ${BZ_FREE} TOURS GRATUITS 🍭`, total });
    let prevMult = 0;
    b.free.forEach((rd, i) => {
      out.push({ grid: rd.steps[0], ms: 450, spin: true, total, fs: { i: i + 1, n, mult: prevMult } });
      let raw = 0;
      for (const g of rd.steps) {
        const w = bonanzaWins(g);
        if (w.win) { raw += w.win; total += w.win; out.push({ grid: g, ms: 600, hl: w.syms, total, fs: { i: i + 1, n, mult: prevMult } }); } else out.push({ grid: g, ms: 350, total, fs: { i: i + 1, n, mult: prevMult } });
      }
      const last = rd.steps[rd.steps.length - 1];
      if (raw > 0 && rd.mult > 1) {
        total += raw * (rd.mult - 1);
        out.push({ grid: last, ms: 1100, hl: new Set([...last].filter(isBomb)), banner: `× ${rd.mult}`, total, fs: { i: i + 1, n, mult: rd.mult } });
      }
      prevMult = rd.mult;
      if (scatters(last) >= 3 && i + 1 < b.free!.length) { n = Math.min(b.free!.length, n + BZ_RETRIGGER); out.push({ grid: last, ms: 1200, hl: new Set(['s']), banner: `+${BZ_RETRIGGER} tours gratuits !`, total, fs: { i: i + 1, n, mult: prevMult } }); }
    });
  }
  out.push({ ...out[out.length - 1], spin: false, ms: 0, banner: b.capped ? `Gain maximal : ${BZ_CAP} fois la mise` : undefined, total: b.mult });
  return out;
}

export function Bonanza({ p, bet, disabled, play, setPlaying }: MachineProps) {
  const last = p?.casinoLast?.game === 'bonanza' ? p.casinoLast : undefined;
  const frames = last?.bonanza ? bonanzaFrames(last) : [];
  const durations = frames.slice(0, -1).map((f) => f.ms);
  const { step, playing, skip } = usePlayback(last?.n, durations);
  useReportPlaying(playing, setPlaying);
  const f = frames[Math.min(step, frames.length - 1)];
  const unit = last ? last.bet / (last.bonanza?.bought ? BZ_BUY : 1) : bet;
  const grid = f?.grid || 'abcdefghabcdefghabcdefghabcdef';
  const buyCost = bet * BZ_BUY;
  return (
    <div class="card col casino-game">
      <div class={`cabinet bonanza ${f?.spin ? 'spinning' : ''} ${f?.fs ? 'free' : ''}`}>
        <div class="cab-top">
          {f?.fs ? <span>Tour gratuit {f.fs.i} / {f.fs.n}{f.fs.mult > 0 ? ` · multiplicateur × ${f.fs.mult}` : ''}</span> : <span>🍭 Avalanche Sucrée · 8 identiques n'importe où</span>}
          <span class="cab-jp">jusqu'à {short(BZ_CAP * unit)}</span>
        </div>
        <div class="vgrid g6x5" aria-label={f?.spin ? 'Les bonbons tombent' : 'Grille de l\'Avalanche Sucrée'}>
          {[...grid].map((ch, i) => (
            <span class={`vcell ${f?.hl?.has(ch) ? 'hit' : ''} ${isBomb(ch) ? 'bomb' : ''} ${ch === 's' ? 'scatter' : ''}`} style={f?.spin ? { animationDelay: `${Math.floor(i / 5) * 50}ms` } : undefined}>
              {isBomb(ch) ? <b>×{bombValue(ch)}</b> : bzChar(ch)}
            </span>
          ))}
        </div>
        {f?.banner && <div class={`cab-banner ${f.banner.startsWith('×') ? 'gold' : ''}`}>{f.banner}</div>}
      </div>
      {last && f && !(f.spin && step === 0) && <WinMeter r={last} shown={playing ? f.total * unit : last.ret} playing={playing} />}
      <Controls playing={playing} skip={skip}>
        <button class="primary big" disabled={disabled || playing} onClick={() => play()}>Lancer · {fmt(bet)}</button>
        <button class="buy-bonus" disabled={disabled || playing || (p?.cash ?? 0) < buyCost} onClick={() => play(true)}>Acheter le bonus · {fmt(buyCost)}</button>
      </Controls>
      <details class="small">
        <summary>Règles et table des gains</summary>
        <p class="tiny">Grille de 6 × 5, sans lignes : <b>8 symboles identiques ou plus n'importe où</b> font gagner. Les symboles gagnants éclatent, les autres tombent et de nouveaux arrivent : les gains s'enchaînent en cascade.</p>
        <table class="paytable"><tbody>
          <tr><td /><td>8-9</td><td>10-11</td><td>12+</td></tr>
          {BZ_TABLE.map((t, i) => <tr><td>{BZ_SYMS[i]}</td>{t.map((m) => <td>{fmt(m * bet)}</td>)}</tr>)}
          <tr><td>{BZ_SCATTER}</td><td colSpan={3}>4 : {fmt(BZ_SCATTER_PAY[4] * bet)} · 5 : {fmt(BZ_SCATTER_PAY[5] * bet)} · 6 : {fmt(BZ_SCATTER_PAY[6] * bet)}</td></tr>
        </tbody></table>
        <p class="tiny"><b>4 sucettes {BZ_SCATTER} ou plus</b> : {BZ_FREE} tours gratuits. Pendant les tours gratuits tombent des <b>bombes multiplicatrices</b> (× {BZ_BOMBS[0][0]} à × {BZ_BOMBS[BZ_BOMBS.length - 1][0]}) : sur un tour gagnant, elles s'ajoutent au multiplicateur total, qui reste acquis jusqu'à la fin du bonus et multiplie chaque gain suivant. 3 sucettes pendant le bonus : {BZ_RETRIGGER} tours de plus.</p>
        <p class="tiny"><b>Achat du bonus</b> : {BZ_BUY} fois la mise pour lancer directement les tours gratuits. Gain maximal : {BZ_CAP} fois la mise. Redistribution mesurée sur des millions de lancers : environ 93,5 %, achat du bonus compris. Les tours gratuits tombent environ une fois tous les 300 lancers.</p>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------- Millionnaire d'Angers

export function potsOf(s: GameState): Record<Pot, number> { return s.casino?.pots ?? { ...POT_SEED }; }

export function JackpotBar({ s, compact }: { s: GameState; compact?: boolean }) {
  const pots = potsOf(s);
  return (
    <div class={`jackpot-bar ${compact ? 'compact' : ''}`} aria-label="Jackpots progressifs du Millionnaire d'Angers">
      {[...POTS].reverse().map((k) => <div class={`jp jp-${k}`}><span>{POT_LABEL[k]}</span><b>{fmt(pots[k])}</b></div>)}
    </div>
  );
}

const SEG = 360 / WHEEL.length;

function Wheel({ seg, turning }: { seg?: number; turning: boolean }) {
  const angle = seg === undefined ? 0 : 360 * 6 - (seg * SEG + SEG / 2);
  return (
    <div class="wheel-wrap">
      <span class="wheel-pointer" aria-hidden="true">▼</span>
      <svg viewBox="-100 -100 200 200" class="wheel" style={{ transform: `rotate(${turning || seg !== undefined ? angle : 0}deg)`, transition: turning ? 'transform 3s cubic-bezier(0.15, 0.6, 0.1, 1)' : 'none' }} role="img" aria-label="Roue des jackpots">
        {WHEEL.map((k, i) => {
          const a0 = ((i * SEG - 90 - SEG / 2) * Math.PI) / 180;
          const a1 = (((i + 1) * SEG - 90 - SEG / 2) * Math.PI) / 180;
          const mid = ((i * SEG - 90) * Math.PI) / 180;
          return (
            <g>
              <path d={`M0 0 L${96 * Math.cos(a0)} ${96 * Math.sin(a0)} A96 96 0 0 1 ${96 * Math.cos(a1)} ${96 * Math.sin(a1)} Z`} class={`wseg w-${k}`} />
              <text x={58 * Math.cos(mid)} y={58 * Math.sin(mid)} transform={`rotate(${i * SEG - 90} ${58 * Math.cos(mid)} ${58 * Math.sin(mid)})`} class="wtxt">{POT_LABEL[k]}</text>
            </g>
          );
        })}
        <circle r="16" class="whub" />
      </svg>
    </div>
  );
}

export function Mega({ s, p, bet, disabled, play, setPlaying }: MachineProps) {
  const last = p?.casinoLast?.game === 'mega' ? p.casinoLast : undefined;
  const m = last?.mega;
  const durations = m ? [900, ...(m.wheel ? [1400, 3300] : [])] : [];
  const { step, playing, skip } = usePlayback(last?.n, durations);
  useReportPlaying(playing, setPlaying);
  const spinning = playing && step === 0;
  const lb = last?.bet ?? bet;
  const grid = m?.grid ?? [0, 2, 4, 1, 0, 3, 5, 0, 2, 3, 1, 4, 0, 5, 1];
  const hl = m ? waysCells(m.grid, waysPay(m.grid, MEGA_TABLE).wins) : new Set<number>();
  const wheelOn = !!m?.wheel && step >= 1;
  const chance = megaWheelChance(bet);
  const shown = !last ? 0 : !playing ? last.ret : lb * m!.ways;
  return (
    <div class="card col casino-game">
      <JackpotBar s={s} />
      <div class={`cabinet mega ${spinning ? 'spinning' : ''}`}>
        <div class="cab-top"><span>🦁 Millionnaire d'Angers · 243 combinaisons</span><span class="cab-jp">roue : 1 chance sur {Math.round(1 / chance).toLocaleString('fr-FR')}</span></div>
        {wheelOn ? (
          <Wheel seg={step >= 2 ? m!.wheel!.seg : undefined} turning={step === 2} />
        ) : (
          <div class="vgrid g5x3" aria-label={spinning ? 'Les rouleaux tournent' : 'Grille du Millionnaire'}>
            {grid.map((sym, i) => <span class={`vcell ${!spinning && hl.has(i) ? 'hit' : ''}`} style={spinning ? { animationDelay: `${(i % 5) * 60}ms` } : undefined}>{spinning ? MEGA_SYMS[(i * 5 + 2) % 6] : MEGA_SYMS[sym]}</span>)}
          </div>
        )}
        {wheelOn && step === 1 && <div class="cab-banner gold">🎡 LA ROUE DES JACKPOTS ! 🎡</div>}
        {m?.wheel && !playing && <div class="cab-banner gold">Jackpot {POT_LABEL[m.wheel.pot]} : {fmt(m.won ?? 0)}</div>}
      </div>
      {last && !spinning && <WinMeter r={last} shown={shown} playing={playing} />}
      <Controls playing={playing} skip={skip}><button class="primary big" disabled={disabled || playing} onClick={() => play()}>Lancer · {fmt(bet)}</button></Controls>
      <p class="tiny">Plus la mise est forte, plus la roue des jackpots a de chances de partir : 1 % pour 1 000 € misés, 10 % pour 10 000 €. Les quatre jackpots sont <b>partagés par toute la table</b> et grossissent à chaque lancer de chacun.</p>
      <details class="small">
        <summary>Règles et table des gains</summary>
        <table class="paytable"><tbody>
          <tr><td /><td>×3</td><td>×4</td><td>×5</td></tr>
          {MEGA_TABLE.map((t, i) => <tr><td>{MEGA_SYMS[i]}</td>{t.map((x) => <td>{fmt(x * bet)}</td>)}</tr>)}
        </tbody></table>
        <p class="tiny">243 combinaisons, de gauche à droite. 4 % de chaque mise alimentent les jackpots (MINI et MINEUR 0,5 % chacun, MAJEUR 1 %, MÉGA 2 %). Une fois la roue lancée : MINI {Math.round(POT_ODDS.mini * 100)} %, MINEUR {Math.round(POT_ODDS.minor * 100)} %, MAJEUR {Math.round(POT_ODDS.major * 100)} %, MÉGA {Math.round(POT_ODDS.mega * 100)} %. Un jackpot gagné repart de {fmt(POT_SEED.mini)}, {fmt(POT_SEED.minor)}, {fmt(POT_SEED.major)} et {fmt(POT_SEED.mega)}. Redistribution : 92,5 % en moyenne, jackpots compris.</p>
      </details>
    </div>
  );
}
