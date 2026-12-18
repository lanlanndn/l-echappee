// Onglet Casino : ouvert dès qu'un joueur a pris des parts du casino d'Angers.
// Machines à sous (classique et trois machines vidéo, voir CasinoMachines.tsx), black jack et roulette européenne, joués avec la trésorerie du joueur, à tout moment.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { Action, CasinoResult, GameState, Player } from '../engine/types';
import { fmt } from '../engine/finance';
import { casinoInvestors } from '../engine/game';
import { Bonanza, Dragon, Mega, JackpotBar } from './CasinoMachines';
import {
  BET_MIN, BET_MAX, CASINO_SHARE, REEL, SLOT_THREE, SLOT_TWO_CHERRIES, RED, rouletteLabel, rouletteMult, rouletteColor,
  handValue, cardLabel, canDouble, canSplit, isBlackjack, type BjGame, type BjHand, type RouletteBet,
} from '../engine/casino';

type Act = (a: Action) => Promise<void>;
type Game = 'slots' | 'blackjack' | 'roulette';

type Machine = 'slots' | 'dragon' | 'bonanza' | 'mega';
const MACHINES: [Machine, string, string, string][] = [
  ['dragon', '🐉', 'Dragon d\'Or', 'Hold & Spin'],
  ['bonanza', '🍭', 'Avalanche', 'Cascades'],
  ['mega', '🦁', 'Millionnaire', 'Jackpots'],
  ['slots', '🎰', 'Classique', '3 rouleaux'],
];
const GAMES: [Game, string][] = [['slots', '🎰 Machines à sous'], ['blackjack', '🃏 Black jack'], ['roulette', '🎡 Roulette']];
const CHIPS = [10, 50, 100, 500, 1000, 5000, 10000];
const SPIN_MS = 900;

export function CasinoPanel({ s, p, act }: { s: GameState; p: Player | undefined; act: Act }) {
  const [game, setGame] = useState<Game>(() => { try { return (localStorage.getItem('echappee-casino-jeu') as Game) || 'slots'; } catch { return 'slots'; } });
  const [bet, setBet] = useState(100);
  const [busy, setBusy] = useState(false);
  const pick = (g: Game) => { setGame(g); try { localStorage.setItem('echappee-casino-jeu', g); } catch { /* stockage indisponible */ } };
  const can = !!p && !p.eliminated && s.phase === 'playing' && !s.paused;
  const play = async (a: Action) => { if (busy) return; setBusy(true); try { await act(a); } finally { setBusy(false); } };
  const [machine, setMachine] = useState<Machine>(() => { try { return (localStorage.getItem('echappee-casino-machine') as Machine) || 'dragon'; } catch { return 'dragon'; } });
  const pickMachine = (m: Machine) => { setMachine(m); try { localStorage.setItem('echappee-casino-machine', m); } catch { /* stockage indisponible */ } };
  const [playing, setPlaying] = useState(false);
  const spinning = useSpin(p?.casinoLast);
  const betOk = !!p && bet >= BET_MIN && bet <= BET_MAX && Number.isInteger(bet) && p.cash >= bet;

  return (
    <div class="col casino">
      <Owners s={s} p={p} />
      <div class="seg casino-tabs" role="tablist" aria-label="Jeux du casino">
        {GAMES.map(([g, l]) => <button role="tab" aria-selected={game === g} class={game === g ? 'on' : ''} onClick={() => pick(g)}>{l}</button>)}
      </div>
      {p && !(game === 'blackjack' && p.bj) && <BetPicker bet={bet} setBet={setBet} cash={p.cash} />}
      {!p && <p class="muted small">Vous regardez la partie en spectateur.</p>}
      {game === 'slots' && (
        <>
          <div class="machine-pick" role="tablist" aria-label="Machines à sous">
            {MACHINES.map(([m, icon, name, tag]) => (
              <button role="tab" aria-selected={machine === m} class={machine === m ? 'on' : ''} disabled={playing && machine !== m} onClick={() => pickMachine(m)}>
                <span class="mp-icon">{icon}</span><b>{name}</b><span class="tiny">{tag}</span>
              </button>
            ))}
          </div>
          {machine !== 'mega' && <JackpotBar s={s} compact />}
          {machine === 'slots' && <Slots p={p} spinning={spinning} disabled={!can || !betOk || busy || spinning} onPlay={() => play({ type: 'casino', game: 'slots', bet })} bet={bet} />}
          {machine !== 'slots' && (() => {
            const M = machine === 'dragon' ? Dragon : machine === 'bonanza' ? Bonanza : Mega;
            return <M s={s} p={p} bet={bet} disabled={!can || !betOk || busy} setPlaying={setPlaying} play={(buy) => play({ type: 'casino', game: machine, bet, buy: buy || undefined })} />;
          })()}
        </>
      )}
      {game === 'roulette' && <Roulette p={p} spinning={spinning} disabled={!can || !betOk || busy || spinning} bet={bet} onPlay={(on) => play({ type: 'casino', game: 'roulette', bet, on })} />}
      {game === 'blackjack' && <Blackjack p={p} disabled={!can || busy} betOk={betOk} bet={bet} play={play} />}
      <p class="tiny">Les règles sont celles d'un vrai casino : sur la durée, la maison gagne toujours. Avantage du casino : 6,5 à 8 % aux machines à sous, 2,7 % à la roulette, environ 0,6 % au black jack si vous jouez parfaitement (bien plus sinon). Chaque mise perdue rapporte {Math.round(CASINO_SHARE * 100)} % à chaque actionnaire du casino.</p>
    </div>
  );
}

/** Animation de lancer : vraie pendant un court instant après chaque nouveau coup (pas à l'ouverture de l'onglet). */
function useSpin(last: CasinoResult | undefined) {
  const [spinning, setSpinning] = useState(false);
  const seen = useRef(last?.n);
  useEffect(() => {
    if (!last || last.n === seen.current) return;
    seen.current = last.n;
    if (last.game === 'blackjack') return;
    setSpinning(true);
    const t = setTimeout(() => setSpinning(false), SPIN_MS);
    return () => clearTimeout(t);
  }, [last?.n]);
  return spinning;
}

function Owners({ s, p }: { s: GameState; p: Player | undefined }) {
  const inv = casinoInvestors(s);
  const c = s.casino;
  return (
    <details class="card col tight casino-owners">
      <summary class="small">
        <b>Actionnaires</b> : {inv.length ? inv.map((x) => <span class="casino-owner"><span class="dot" style={{ background: x.color }} /> {x.name} <span class="tiny">({fmt(x.casino!.earned)} touchés)</span></span>) : 'aucun'}
      </summary>
      {c && (
        <div class="facts">
          <div><span>Parties jouées</span><b>{c.rounds.toLocaleString('fr-FR')}</b></div>
          <div><span>Misé par les joueurs</span><b>{fmt(c.wagered)}</b></div>
          <div><span>Rendu aux joueurs</span><b>{fmt(c.returned)}</b></div>
          <div><span>Gain du casino</span><b class={c.wagered - c.returned >= 0 ? 'good' : 'bad'}>{fmt(c.wagered - c.returned)}</b></div>
        </div>
      )}
      {p?.casino && <p class="small good">Vous êtes actionnaire : {fmt(p.casino.earned)} touchés depuis votre investissement de {fmt(p.casino.paid)}.</p>}
    </details>
  );
}

function BetPicker({ bet, setBet, cash }: { bet: number; setBet: (n: number) => void; cash: number }) {
  return (
    <div class="card col tight">
      <div class="row">
        <label class="field">Mise (de {fmt(BET_MIN)} à {fmt(BET_MAX)})
          <input class="w-num" type="number" min={BET_MIN} max={BET_MAX} step={10} value={bet} onInput={(e) => setBet(Math.floor(+(e.target as HTMLInputElement).value) || 0)} />
        </label>
        <span class="small">Trésorerie : <b>{fmt(cash)}</b></span>
      </div>
      <div class="row chips" role="group" aria-label="Mises rapides">
        {CHIPS.map((c) => <button class={`sm chip ${bet === c ? 'on' : ''}`} disabled={cash < c} onClick={() => setBet(c)}>{c >= 1000 ? `${c / 1000} k€` : `${c} €`}</button>)}
      </div>
      {(bet < BET_MIN || bet > BET_MAX) && <span class="tiny bad">La mise doit être comprise entre {fmt(BET_MIN)} et {fmt(BET_MAX)}.</span>}
      {bet >= BET_MIN && bet <= BET_MAX && cash < bet && <span class="tiny bad">Pas assez de trésorerie pour cette mise.</span>}
    </div>
  );
}

function Outcome({ r }: { r: CasinoResult }) {
  const net = r.ret - r.bet;
  return (
    <p class={`casino-outcome ${net > 0 ? 'good' : net < 0 ? 'bad' : ''}`} role="status">
      {net > 0 ? `Gagné : +${fmt(net)}` : net < 0 ? `Perdu : ${fmt(net)}` : 'Mise rendue'} <span class="tiny">(misé {fmt(r.bet)}, rendu {fmt(r.ret)})</span>
    </p>
  );
}

// ---------------------------------------------------------------- machine à sous

function Slots({ p, spinning, disabled, onPlay, bet }: { p: Player | undefined; spinning: boolean; disabled: boolean; onPlay: () => void; bet: number }) {
  const last = p?.casinoLast?.game === 'slots' ? p.casinoLast : undefined;
  const reels = last?.reels ?? ['7️⃣', '7️⃣', '7️⃣'];
  return (
    <div class="card col casino-game">
      <div class={`reels ${spinning ? 'spinning' : ''}`} aria-label={spinning ? 'Les rouleaux tournent' : `Rouleaux : ${reels.join(' ')}`}>
        {reels.map((r, i) => <span class="reel" style={{ animationDelay: `${i * 90}ms` }}>{spinning ? REEL[(i * 3 + 1) % REEL.length].sym : r}</span>)}
      </div>
      {last && !spinning && <Outcome r={last} />}
      <div><button class="primary big" disabled={disabled} onClick={onPlay}>Lancer · {fmt(bet)}</button></div>
      <details class="small">
        <summary>Table des gains</summary>
        <table class="paytable">
          {Object.entries(SLOT_THREE).map(([sym, m]) => <tr><td>{sym} {sym} {sym}</td><td>× {m}</td></tr>)}
          <tr><td>🍒 🍒 et un autre</td><td>× {SLOT_TWO_CHERRIES}</td></tr>
          <tr><td>Deux symboles identiques</td><td>mise rendue</td></tr>
        </table>
        <p class="tiny">Gains mise comprise. La machine redistribue 92 % des mises en moyenne : sur 100 € joués, le casino en garde 8.</p>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------- roulette

const ROWS = [3, 2, 1].map((r) => Array.from({ length: 12 }, (_, i) => i * 3 + r));
const same = (a: RouletteBet, b: RouletteBet) => a.kind === b.kind && ('n' in a ? a.n : 0) === ('n' in b ? b.n : 0);

function Roulette({ p, spinning, disabled, bet, onPlay }: { p: Player | undefined; spinning: boolean; disabled: boolean; bet: number; onPlay: (on: RouletteBet) => void }) {
  const [on, setOn] = useState<RouletteBet>({ kind: 'red' });
  const last = p?.casinoLast?.game === 'roulette' ? p.casinoLast : undefined;
  const cell = (b: RouletteBet, label: string, cls = '') => (
    <button class={`rl ${cls} ${same(on, b) ? 'on' : ''} ${last && !spinning && last.num !== undefined && rouletteMult(b, last.num) > 0 && b.kind === 'number' ? 'hit' : ''}`}
      aria-pressed={same(on, b)} onClick={() => setOn(b)}>{label}</button>
  );
  const odds = on.kind === 'number' ? 35 : on.kind === 'dozen' || on.kind === 'column' ? 2 : 1;
  return (
    <div class="card col casino-game">
      <div class="roulette-result">
        <span class={`ball ${spinning ? 'spinning' : last?.num !== undefined ? rouletteColor(last.num) : ''}`} aria-live="polite">
          {spinning ? '' : last?.num ?? '–'}
        </span>
        <span class="small">{spinning ? 'La bille tourne…' : last?.num !== undefined ? `${last.num} ${rouletteColor(last.num)}${last.on ? ` · vous aviez misé sur ${rouletteLabel(last.on)}` : ''}` : 'Choisissez une mise sur le tapis.'}</span>
      </div>
      {last && !spinning && <Outcome r={last} />}
      <div class="rl-table" role="group" aria-label="Tapis de roulette">
        {cell({ kind: 'number', n: 0 }, '0', 'zero')}
        {ROWS.map((row, ri) => (
          <>
            {row.map((n) => cell({ kind: 'number', n }, String(n), RED.has(n) ? 'red' : 'black'))}
            {cell({ kind: 'column', n: 3 - ri }, '2:1', 'col')}
          </>
        ))}
        {[1, 2, 3].map((d) => cell({ kind: 'dozen', n: d }, `${d === 1 ? '1re' : `${d}e`} 12`, `dz dz${d}`))}
        {cell({ kind: 'low' }, '1-18', 'out o1')}
        {cell({ kind: 'even' }, 'Pair', 'out o2')}
        {cell({ kind: 'red' }, '◆', 'out o3 red')}
        {cell({ kind: 'black' }, '◆', 'out o4 black')}
        {cell({ kind: 'odd' }, 'Impair', 'out o5')}
        {cell({ kind: 'high' }, '19-36', 'out o6')}
      </div>
      <div class="row">
        <button class="primary big" disabled={disabled} onClick={() => onPlay(on)}>Lancer la bille · {fmt(bet)} sur {rouletteLabel(on)}</button>
        <span class="tiny">Paie {odds} contre 1</span>
      </div>
      <p class="tiny">Roulette européenne à un seul zéro : numéro plein 35 contre 1, douzaine et colonne 2 contre 1, chances simples 1 contre 1. Le zéro fait perdre les chances simples.</p>
    </div>
  );
}

// ---------------------------------------------------------------- black jack

const SUITS = ['♠', '♥', '♦', '♣'];

function Card({ c, i, hidden }: { c?: number; i: number; hidden?: boolean }) {
  if (hidden || c === undefined) return <span class="pcard back" aria-label="Carte cachée" />;
  const suit = SUITS[(c * 7 + i * 3) % 4];
  return <span class={`pcard ${suit === '♥' || suit === '♦' ? 'red' : ''}`}>{cardLabel(c)}<small>{suit}</small></span>;
}

const RESULT: Record<NonNullable<BjHand['result']>, string> = { blackjack: 'Black jack !', win: 'Gagné', push: 'Égalité', lose: 'Perdu', bust: 'Sauté' };

function total(cards: number[]) {
  const v = handValue(cards);
  return v.soft && v.total < 21 ? `${v.total - 10} ou ${v.total}` : String(v.total);
}

function Table({ g, live }: { g: BjGame; live: boolean }) {
  return (
    <div class="bj-table">
      <div class="col tight">
        <span class="label">Croupier · {live ? total(g.dealer) : isBlackjack({ cards: g.dealer }) ? 'black jack' : total(g.dealer)}</span>
        <div class="row nowrap cards">{g.dealer.map((c, i) => <Card c={c} i={i + 9} />)}{live && <Card i={0} hidden />}</div>
      </div>
      {g.hands.map((h, k) => (
        <div class={`col tight bj-hand ${live && k === g.i ? 'current' : ''}`}>
          <span class="label">{g.hands.length > 1 ? `Main ${k + 1}` : 'Vous'} · {isBlackjack(h) ? 'black jack' : total(h.cards)} · mise {fmt(h.bet)}{h.doubled ? ' (doublée)' : ''}</span>
          <div class="row nowrap cards">{h.cards.map((c, i) => <Card c={c} i={i + k * 4} />)}</div>
          {h.result && <span class={`small ${h.result === 'win' || h.result === 'blackjack' ? 'good' : h.result === 'push' ? '' : 'bad'}`}><b>{RESULT[h.result]}</b>{h.ret ? ` · ${fmt(h.ret)} rendus` : ''}</span>}
        </div>
      ))}
    </div>
  );
}

function Blackjack({ p, disabled, betOk, bet, play }: { p: Player | undefined; disabled: boolean; betOk: boolean; bet: number; play: (a: Action) => void }) {
  const g = p?.bj;
  const last = p?.casinoLast?.game === 'blackjack' ? p.casinoLast : undefined;
  const mv = (move: 'hit' | 'stand' | 'double' | 'split') => play({ type: 'casino', game: 'blackjack', move });
  const h = g?.hands[g.i];
  return (
    <div class="card col casino-game">
      {g ? <Table g={g} live /> : last?.bj ? <Table g={last.bj} live={false} /> : <p class="small muted">Approchez-vous de la table : choisissez votre mise et demandez les cartes.</p>}
      {!g && last && <Outcome r={last} />}
      {g && h ? (
        <div class="row">
          <button class="primary" disabled={disabled} onClick={() => mv('hit')}>Tirer</button>
          <button disabled={disabled} onClick={() => mv('stand')}>Rester</button>
          {canDouble(g) && <button disabled={disabled || p!.cash < h.bet} onClick={() => mv('double')}>Doubler ({fmt(h.bet)})</button>}
          {canSplit(g) && <button disabled={disabled || p!.cash < h.bet} onClick={() => mv('split')}>Séparer ({fmt(h.bet)})</button>}
        </div>
      ) : (
        <div><button class="primary big" disabled={disabled || !betOk} onClick={() => play({ type: 'casino', game: 'blackjack', move: 'deal', bet })}>Distribuer · {fmt(bet)}</button></div>
      )}
      <p class="tiny">Approchez-vous le plus possible de 21 sans dépasser. Les figures valent 10, l'as 1 ou 11. Le croupier tire jusqu'à 17 et reste dès 17. Black jack payé 3 pour 2. Doubler : une seule carte de plus, mise doublée. Séparer : deux cartes de même valeur, une seule fois (as séparés : une carte chacun). Règle européenne : le croupier tire sa deuxième carte après vous, et s'il fait black jack il remporte toutes les mises.</p>
    </div>
  );
}
