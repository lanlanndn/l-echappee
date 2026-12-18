// Machines à sous du casino : Dragon d'Or (40 lignes, Hold & Spin), Avalanche Sucrée (cascades), Millionnaire d'Angers
// (rouleaux de hauteur variable, jeu des pièces et jackpots progressifs partagés) et le démineur.
// Le moteur résout chaque lancer d'un coup ; ici, on le rejoue étape par étape.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { Action, CasinoResult, GameState, Player } from '../engine/types';
import { fmt } from '../engine/finance';
import { MINES_CELLS, MINES_MIN, MINES_MAX, MINES_RTP, MINES_CAP, minesMult } from '../engine/casino';
import {
  DRAGON_SYMS, DRAGON_TABLE, DRAGON_JACKPOT, DRAGON_GRAND, DRAGON_TRIGGER, DRAGON_RESPINS, DRAGON_LINES, DRAGON_CELLS, DRAGON_DRAGON,
  dragonFrames, dragonLeft, dragonLines, lineCells, holdTotal,
  BZ_SYMS, BZ_SCATTER, BZ_TABLE, BZ_SCATTER_PAY, BZ_FREE, BZ_RETRIGGER, BZ_BUY, BZ_CAP, BZ_BOMBS, bonanzaWins, isBomb, bombValue, scatters,
  MEGA_SYMS, MEGA_TABLE, MEGA_MAX_WAYS, MW_MAX, POTS, POT_LABEL, POT_SEED, POT_ODDS, COINS, megaBonusChance, megaCells, megaPay, megaWays, coinWinner, type Pot,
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

const ORB_CLASS: Record<string, string> = { BRONZE: 'bronze', ARGENT: 'silver', OR: 'gold' };
const orbLabel = (v: number, bet: number) => DRAGON_JACKPOT[v] ?? short(v * bet);
const DRAGON_DEMO = [0, 3, 5, 1, 0, 4, 2, 6, 0, 5, 4, 1, 3, 0, 5, 2, 6, 1, 0, 4];

export function Dragon({ p, bet, disabled, play, setPlaying }: MachineProps) {
  const last = p?.casinoLast?.game === 'dragon' ? p.casinoLast : undefined;
  const d = last?.dragon?.grid.length === DRAGON_CELLS ? last.dragon : undefined; // les coups de l'ancienne machine (5 × 3) ne s'affichent pas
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
  const lines = d ? dragonLines(d.grid) : undefined;
  const hl = lines && !inHold ? lineCells(lines.wins) : new Set<number>();
  const fresh = new Set(inHold && step >= 2 && d!.hold!.steps[step - 2] ? d!.hold!.steps[step - 2].map(([i]) => i) : []);
  const shown = !d || !last ? 0 : !playing ? last.ret : inHold ? lb * (d.ways + holdTotal(orbs).total) : step >= 1 ? lb * d.ways : 0;
  const grid = d?.grid ?? DRAGON_DEMO;
  return (
    <div class="card col casino-game">
      <div class={`cabinet dragon ${spinning ? 'spinning' : ''} ${inHold ? 'hold' : ''}`}>
        <div class="cab-top">
          {inHold ? <span class="hold-count" aria-live="polite">Relances : {'●'.repeat(Math.min(lefts[fi] ?? 0, DRAGON_RESPINS))}{'○'.repeat(DRAGON_RESPINS - Math.min(lefts[fi] ?? 0, DRAGON_RESPINS))}</span>
            : <span>🐉 Dragon d'Or · {DRAGON_LINES.length} lignes{lines && !playing && lines.wins.length ? ` · ${lines.wins.length} ligne${lines.wins.length > 1 ? 's' : ''} gagnante${lines.wins.length > 1 ? 's' : ''}` : ''}</span>}
          <span class="cab-jp">GRAND {short(DRAGON_GRAND * lb)}</span>
        </div>
        <div class="vgrid g5x4" aria-label={spinning ? 'Les rouleaux tournent' : 'Grille du Dragon d\'Or'}>
          {grid.map((sym, i) => {
            const v = orbs[i] ?? 0;
            if (spinning) return <span class="vcell" style={{ animationDelay: `${Math.floor(i / 4) * 60}ms` }}>{DRAGON_SYMS[(i * 3 + 1) % DRAGON_SYMS.length]}</span>;
            if (v === DRAGON_DRAGON) return <span class={`vcell doubler ${fresh.has(i) ? 'pop' : ''}`}><span>🐉</span><b>×2 colonne</b></span>;
            if (v > 0) { const jp = DRAGON_JACKPOT[v]; return <span class={`vcell orb ${jp ? `jp ${ORB_CLASS[jp]}` : ''} ${fresh.has(i) ? 'pop' : ''}`}><span class="orb-fire">🔥</span><b>{orbLabel(v, lb)}</b></span>; }
            if (inHold) return <span class="vcell empty" />;
            return <span class={`vcell ${hl.has(i) ? 'hit' : ''}`}>{DRAGON_SYMS[sym] ?? '🐉'}</span>;
          })}
        </div>
        {inHold && step === 1 && <div class="cab-banner">🔥 HOLD & SPIN 🔥</div>}
        {d?.hold?.grand && !playing && <div class="cab-banner gold">GRAND JACKPOT</div>}
      </div>
      {last && d && !spinning && <WinMeter r={last} shown={shown} playing={playing} />}
      <Controls playing={playing} skip={skip}><button class="primary big" disabled={disabled || playing} onClick={() => play()}>Lancer · {fmt(bet)}</button></Controls>
      <details class="small">
        <summary>Règles et table des gains</summary>
        <p class="tiny">5 rouleaux de 4 symboles et <b>{DRAGON_LINES.length} lignes fixes</b>, toutes jouées à chaque lancer. Une ligne paie quand le symbole de sa première case se répète sur au moins 3 rouleaux consécutifs en partant de la gauche. Gains par ligne (ils s'additionnent) :</p>
        <table class="paytable"><tbody>
          <tr><td /><td>×3</td><td>×4</td><td>×5</td></tr>
          {DRAGON_TABLE.map((t, i) => <tr><td>{DRAGON_SYMS[i]}</td>{t.map((m) => <td>{fmt(m * bet)}</td>)}</tr>)}
        </tbody></table>
        <p class="tiny"><b>Boules de feu 🔥</b> : chacune porte un montant (de {fmt(bet)} à {fmt(15 * bet)}) ou une boule spéciale : <b>BRONZE</b> {fmt(20 * bet)}, <b>ARGENT</b> {fmt(50 * bet)}, <b>OR</b> {fmt(200 * bet)}. <b>{DRAGON_TRIGGER} boules ou plus</b> lancent le <b>Hold & Spin</b> : les boules restent en place et vous avez {DRAGON_RESPINS} relances ; chaque arrivée remet le compteur à {DRAGON_RESPINS}. Pendant les relances, un <b>dragon 🐉</b> peut se poser : à la fin, il <b>double toutes les boules de sa colonne</b> (deux dragons : × 4). Les {DRAGON_CELLS} cases remplies : <b>GRAND</b> de {fmt(DRAGON_GRAND * bet)} en plus.</p>
        <p class="tiny">Ces montants sont fixes et ne dépendent que de votre mise : les jackpots progressifs partagés sont ceux du Millionnaire d'Angers. Redistribution : 93,4 % en moyenne (lignes calculées exactement, Hold & Spin mesuré sur des millions de parties) ; un Hold & Spin tous les 150 lancers environ.</p>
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

export function JackpotBar({ s }: { s: GameState }) {
  const pots = potsOf(s);
  return (
    <div class="jackpot-bar" aria-label="Jackpots progressifs du Millionnaire d'Angers">
      {[...POTS].reverse().map((k) => <div class={`jp jp-${k}`}><span>{POT_LABEL[k]}</span><b>{fmt(pots[k])}</b></div>)}
    </div>
  );
}

const MEGA_DEMO = [[0, 3, 5], [1, 0, 4, 2, 6], [0, 7], [5, 4, 1, 3, 0, 2, 6], [3, 5, 0, 7], [6, 2, 1, 4, 5, 3]];

/** Jeu des pièces : le joueur retourne les pièces une à une ; l'ordre des valeurs est fixé par le moteur. */
function Coins({ order, picked, at, onPick }: { order: Pot[]; picked: number[] | null; at: number; onPick: (i: number) => void }) {
  const done = !picked || picked.length >= at;
  const shownAt = picked ?? [...Array(at).keys()];
  const rest = [...Array(COINS).keys()].filter((i) => !shownAt.includes(i));
  const value = (i: number): { pot?: Pot; dim?: boolean } => {
    const k = shownAt.indexOf(i);
    if (k >= 0) return { pot: order[k] };
    return done ? { pot: order[at + rest.indexOf(i)], dim: true } : {};
  };
  const winner = coinWinner(order).pot;
  const count = (k: Pot) => shownAt.filter((_, j) => order[j] === k).length;
  return (
    <div class="coins-wrap">
      <p class="coins-help">{done ? `Trois pièces ${POT_LABEL[winner]} !` : 'Retournez les pièces : les trois premières identiques gagnent ce jackpot.'}</p>
      <div class="coins" role="group" aria-label="Jeu des pièces">
        {[...Array(COINS).keys()].map((i) => {
          const v = value(i);
          return v.pot ? (
            <span class={`coin c-${v.pot} ${v.dim ? 'dim' : ''} ${done && !v.dim && v.pot === winner ? 'win' : ''}`}>{POT_LABEL[v.pot]}</span>
          ) : (
            <button class="coin back" aria-label={`Retourner la pièce ${i + 1}`} onClick={() => onPick(i)}>🪙</button>
          );
        })}
      </div>
      {!done && <p class="coins-count tiny">{POTS.map((k) => `${POT_LABEL[k]} ${count(k)}/3`).join(' · ')}</p>}
    </div>
  );
}

export function Mega({ s, p, bet, disabled, play, setPlaying }: MachineProps) {
  const last = p?.casinoLast?.game === 'mega' ? p.casinoLast : undefined;
  const m = last?.mega?.reels ? last.mega : undefined; // les coups de l'ancienne machine (5 × 3) ne s'affichent pas
  const coins = m?.coins;
  const at = coins ? coinWinner(coins.order).at : 0;
  const durations = m ? [900, ...(coins ? [1600] : [])] : [];
  const { step, playing: anim, skip } = usePlayback(last?.n, durations);
  // Pièces retournées par le joueur (null : toutes visibles, comme à l'ouverture de l'onglet).
  const seen = useRef(last?.n);
  const [picked, setPicked] = useState<number[] | null>(null);
  useEffect(() => { if (last?.n !== undefined && last.n !== seen.current) { seen.current = last.n; setPicked(coins ? [] : null); } }, [last?.n]);
  const picking = !!coins && !anim && !!picked && picked.length < at;
  const playing = anim || picking;
  useReportPlaying(playing, setPlaying);
  const spinning = anim && step === 0;
  const coinsOn = !!coins && step >= 1;
  const lb = last?.bet ?? bet;
  const reels = m?.reels ?? MEGA_DEMO;
  const hl = m ? megaCells(m.reels, megaPay(m.reels).wins) : new Set<number>();
  const chance = megaBonusChance(bet);
  const shown = !m || !last ? 0 : !playing ? last.ret : lb * m.ways;
  const skipAll = () => { skip(); setPicked(null); };
  return (
    <div class="card col casino-game">
      <JackpotBar s={s} />
      <div class={`cabinet mega ${spinning ? 'spinning' : ''}`}>
        <div class="cab-top">
          <span>🦁 Millionnaire · {spinning ? '…' : megaWays(reels).toLocaleString('fr-FR')} combinaisons</span>
          <span class="cab-jp">pièces : 1 chance sur {Math.round(1 / chance).toLocaleString('fr-FR')}</span>
        </div>
        {coinsOn ? (
          <Coins order={coins!.order} picked={step >= 2 ? picked : []} at={at} onPick={(i) => setPicked((x) => (x && !x.includes(i) ? [...x, i] : x))} />
        ) : (
          <div class="mgrid" aria-label={spinning ? 'Les rouleaux tournent' : 'Rouleaux du Millionnaire'}>
            {reels.map((reel, c) => (
              <div class="mreel" style={{ '--h': reel.length } as Record<string, number>}>
                {reel.map((sym, r) => <span class={`vcell ${!spinning && hl.has(c * MW_MAX + r) ? 'hit' : ''}`} style={spinning ? { animationDelay: `${c * 60}ms` } : undefined}>{spinning ? MEGA_SYMS[(c * 3 + r) % MEGA_SYMS.length] : MEGA_SYMS[sym]}</span>)}
              </div>
            ))}
          </div>
        )}
        {coinsOn && step === 1 && <div class="cab-banner gold">🪙 LE JEU DES PIÈCES ! 🪙</div>}
        {coins && !playing && <div class="cab-banner gold">Jackpot {POT_LABEL[coins.pot]} : {fmt(m!.won ?? 0)}</div>}
      </div>
      {last && m && !spinning && <WinMeter r={last} shown={shown} playing={playing} />}
      <Controls playing={playing} skip={skipAll}>
        <button class="primary big" disabled={disabled || playing} onClick={() => play()}>Lancer · {fmt(bet)}</button>
        {picking && <button class="sm" onClick={() => setPicked(null)}>Tout retourner</button>}
      </Controls>
      <p class="tiny">Plus la mise est forte, plus le <b>jeu des pièces</b> a de chances de partir : 1 % pour 1 000 € misés, 10 % pour 10 000 €. Il fait toujours gagner l'un des quatre jackpots, <b>partagés par toute la table</b> : ils grossissent à chaque lancer de chacun au Millionnaire.</p>
      <details class="small">
        <summary>Règles et table des gains</summary>
        <p class="tiny">6 rouleaux, chacun de <b>2 à 7 symboles</b> tirés au hasard à chaque lancer : de 64 à {MEGA_MAX_WAYS.toLocaleString('fr-FR')} combinaisons. Un symbole paie s'il apparaît sur au moins 3 rouleaux consécutifs en partant de la gauche, n'importe où sur chaque rouleau ; le gain est multiplié par le nombre de combinaisons (le produit des occurrences sur chaque rouleau).</p>
        <table class="paytable"><tbody>
          <tr><td /><td>×3</td><td>×4</td><td>×5</td><td>×6</td></tr>
          {MEGA_TABLE.map((t, i) => <tr><td>{MEGA_SYMS[i]}</td>{t.map((x) => <td>{fmt(x * bet)}</td>)}</tr>)}
        </tbody></table>
        <p class="tiny"><b>Jeu des pièces</b> : 12 pièces cachées, 3 de chaque jackpot. Vous les retournez une à une ; les trois premières identiques donnent ce jackpot. Chances : MINI {Math.round(POT_ODDS.mini * 100)} %, MINEUR {Math.round(POT_ODDS.minor * 100)} %, MAJEUR {Math.round(POT_ODDS.major * 100)} %, MÉGA {Math.round(POT_ODDS.mega * 100)} %.</p>
        <p class="tiny">4 % de chaque mise alimentent les jackpots (MINI et MINEUR 0,5 % chacun, MAJEUR 1 %, MÉGA 2 %). Un jackpot gagné repart de {fmt(POT_SEED.mini)}, {fmt(POT_SEED.minor)}, {fmt(POT_SEED.major)} et {fmt(POT_SEED.mega)}. Redistribution : 92,9 % en moyenne, jackpots compris (calcul exact).</p>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------- démineur

const MINE_CHIPS = [1, 3, 5, 10, 24];

export function Mines({ p, bet, disabled, betOk, act }: { p: Player | undefined; bet: number; disabled: boolean; betOk: boolean; act: (a: Action) => void }) {
  const [mines, setMines] = useState(() => { try { return Number(localStorage.getItem('echappee-casino-bombes')) || 3; } catch { return 3; } });
  const pickMines = (n: number) => { const v = Math.max(MINES_MIN, Math.min(MINES_MAX, Math.round(n) || MINES_MIN)); setMines(v); try { localStorage.setItem('echappee-casino-bombes', String(v)); } catch { /* stockage indisponible */ } };
  const g = p?.mines;
  const last = p?.casinoLast?.game === 'mines' ? p.casinoLast : undefined;
  const shown = g ?? last?.mines;
  const live = !!g;
  const nb = shown?.mines ?? mines;
  const safe = shown?.picks.length ?? 0;
  const mult = minesMult(nb, safe);
  const nextMult = minesMult(nb, safe + 1);
  const newest = shown?.picks[shown.picks.length - 1];
  const reveal = (tile: number) => act({ type: 'casino', game: 'mines', move: 'reveal', tile });
  const hidden = live ? [...Array(MINES_CELLS).keys()].filter((i) => !g!.picks.includes(i)) : [];
  return (
    <div class="card col casino-game">
      <div class={`cabinet mines ${shown?.boom !== undefined && !live ? 'lost' : ''}`}>
        <div class="cab-top">
          <span>💎 Démineur · {nb} bombe{nb > 1 ? 's' : ''}</span>
          <span class="cab-jp">{live ? (safe ? `× ${mult.toLocaleString('fr-FR')} · suivant × ${nextMult.toLocaleString('fr-FR')}` : `1er diamant : × ${nextMult.toLocaleString('fr-FR')}`) : `jusqu'à × ${MINES_CAP.toLocaleString('fr-FR')}`}</span>
        </div>
        <div class="mines-grid" role="group" aria-label="Grille du démineur">
          {[...Array(MINES_CELLS).keys()].map((i) => {
            const isPick = !!shown?.picks.includes(i);
            if (live && !isPick) return <button class="mcell" disabled={disabled} aria-label={`Case ${i + 1}`} onClick={() => reveal(i)} />;
            if (isPick) return <span class={`mcell gem ${i === newest && live ? 'pop' : ''}`}>💎</span>;
            if (!shown) return <span class="mcell idle" />;
            if (i === shown.boom) return <span class="mcell boom pop">💥</span>;
            if (shown.bombs?.includes(i)) return <span class="mcell bomb dim">💣</span>;
            return <span class="mcell gem dim">💎</span>;
          })}
        </div>
      </div>
      {live ? (
        <div class="win-meter won" role="status"><span class="win-label">Gain si vous encaissez</span><b class="win-amount">{fmt(safe ? g!.bet * mult : 0)}</b><span class="tiny win-net">misé {fmt(g!.bet)} · {safe} diamant{safe > 1 ? 's' : ''} · prochain diamant : {fmt(g!.bet * nextMult)}</span></div>
      ) : last?.mines && (
        <div class={`win-meter ${last.ret > 0 ? 'won' : ''} ${last.ret >= last.bet * 10 ? 'big' : ''}`} role="status">
          <span class="win-label">{last.mines.boom !== undefined ? 'Boum ! Mise perdue' : `Encaissé à × ${(last.mines.mult ?? 0).toLocaleString('fr-FR')}`}</span>
          <b class="win-amount">{fmt(last.ret)}</b>
          <span class="tiny win-net">misé {fmt(last.bet)} · {last.ret - last.bet >= 0 ? `+${fmt(last.ret - last.bet)}` : fmt(last.ret - last.bet)} sur ce coup</span>
        </div>
      )}
      {live ? (
        <div class="row">
          <button class="primary big" disabled={disabled || !safe} onClick={() => act({ type: 'casino', game: 'mines', move: 'cashout' })}>{safe ? `Encaisser · ${fmt(g!.bet * mult)}` : 'Retournez une case'}</button>
          <button disabled={disabled} onClick={() => reveal(hidden[Math.floor(Math.random() * hidden.length)])}>Case au hasard</button>
        </div>
      ) : (
        <>
          <div class="row chips" role="group" aria-label="Nombre de bombes">
            <span class="small">Bombes :</span>
            {MINE_CHIPS.map((n) => <button class={`sm chip ${mines === n ? 'on' : ''}`} onClick={() => pickMines(n)}>{n}</button>)}
            <input class="w-num" type="number" min={MINES_MIN} max={MINES_MAX} value={mines} aria-label="Nombre de bombes" onInput={(e) => pickMines(+(e.target as HTMLInputElement).value)} />
          </div>
          <div><button class="primary big" disabled={disabled || !betOk} onClick={() => act({ type: 'casino', game: 'mines', move: 'start', bet, mines })}>Miser · {fmt(bet)} avec {mines} bombe{mines > 1 ? 's' : ''}</button></div>
        </>
      )}
      <details class="small">
        <summary>Règles et multiplicateurs</summary>
        <p class="tiny">25 cases cachent des <b>diamants 💎</b> et des <b>bombes 💣</b> : vous choisissez combien de bombes ({MINES_MIN} à {MINES_MAX}). Chaque diamant trouvé fait monter le multiplicateur ; vous pouvez <b>encaisser</b> à tout moment après le premier. Une bombe fait perdre la mise. Plus il y a de bombes, plus chaque diamant rapporte.</p>
        <table class="paytable"><tbody>
          <tr><td>Diamants</td>{[1, 2, 3, 4, 5, 6].filter((k) => k <= MINES_CELLS - nb).map((k) => <td>{k}</td>)}</tr>
          <tr><td>× ({nb} bombe{nb > 1 ? 's' : ''})</td>{[1, 2, 3, 4, 5, 6].filter((k) => k <= MINES_CELLS - nb).map((k) => <td>{minesMult(nb, k).toLocaleString('fr-FR')}</td>)}</tr>
        </tbody></table>
        <p class="tiny">Multiplicateur = {Math.round(MINES_RTP * 100)} % divisés par la chance d'avoir trouvé ces diamants : quelle que soit votre façon de jouer, la maison garde {Math.round((1 - MINES_RTP) * 100)} % des mises en moyenne. Gain maximal : {MINES_CAP.toLocaleString('fr-FR')} fois la mise (encaissé automatiquement), comme quand il ne reste plus de diamant à trouver.</p>
      </details>
    </div>
  );
}
