// Black jack : tapis de feutre, cartes distribuées une à une, le croupier joue sous vos yeux.
// Le moteur résout chaque coup d'un seul tenant ; l'interface rejoue l'arrivée des nouvelles cartes (STEP ms entre deux).

import { useEffect, useRef, useState } from 'preact/hooks';
import type { Action, Player } from '../engine/types';
import { fmt } from '../engine/finance';
import { handValue, cardLabel, canDouble, canSplit, isBlackjack, bjBotMove, type BjGame, type BjHand } from '../engine/casino';
import { machineBusy } from './CasinoMachines';

type Move = 'hit' | 'stand' | 'double' | 'split';
const STEP = 420;
const SUITS = ['♠', '♥', '♦', '♣'];
const SUIT_NAME: Record<string, string> = { '♠': 'pique', '♥': 'cœur', '♦': 'carreau', '♣': 'trèfle' };
const CARD_NAME = ['', 'As', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Valet', 'Dame', 'Roi'];
const RESULT: Record<NonNullable<BjHand['result']>, string> = { blackjack: 'Black jack !', win: 'Gagné', push: 'Égalité', lose: 'Perdu', bust: 'Sauté' };
const ADVICE: Record<Move, string> = { hit: 'tirer', stand: 'rester', double: 'doubler', split: 'séparer' };

function Card({ c, seed }: { c?: number; seed: number }) {
  if (c === undefined) return <span class="pcard back" role="img" aria-label="Carte cachée" />;
  const suit = SUITS[(c * 7 + seed * 3) % 4];
  const l = cardLabel(c);
  return (
    <span class={`pcard ${suit === '♥' || suit === '♦' ? 'red' : ''}`} role="img" aria-label={`${CARD_NAME[c]} de ${SUIT_NAME[suit]}`}>
      <span class="pc-corner">{l}<i>{suit}</i></span>
      <span class={`pc-mid ${c > 10 ? 'face' : ''}`}>{c > 10 ? <><b>{l}</b><i>{suit}</i></> : suit}</span>
      <span class="pc-corner br">{l}<i>{suit}</i></span>
    </span>
  );
}

function Score({ cards, bj, done }: { cards: number[]; bj?: boolean; done?: boolean }) {
  if (!cards.length) return null;
  const v = handValue(cards);
  const cls = bj ? 'gold' : v.total > 21 ? 'bust' : v.total === 21 ? 'gold' : '';
  const txt = bj ? 'BJ' : v.soft && v.total < 21 && !done ? `${v.total - 10}/${v.total}` : String(v.total);
  return <span class={`bj-score ${cls}`} title={bj ? 'Black jack' : v.soft ? 'Total souple : l\'as compte pour 1 ou 11' : undefined}>{txt}</span>;
}

/** Jetons posés sur le cercle de mise (deux piles si la mise est doublée). */
function Chips({ bet, doubled }: { bet: number; doubled?: boolean }) {
  const one = doubled ? bet / 2 : bet;
  const tone = one >= 5000 ? 'c5' : one >= 1000 ? 'c4' : one >= 500 ? 'c3' : one >= 100 ? 'c2' : one >= 50 ? 'c1' : 'c0';
  return (
    <span class="bj-spot" title={`Mise : ${fmt(bet)}`}>
      <span class={`bj-chip ${tone}`} />
      {doubled && <span class={`bj-chip ${tone} second`} />}
      <b>{fmt(bet)}</b>
    </span>
  );
}

// ---------------------------------------------------------------- rejeu de la donne

interface Snap { live: boolean; n?: number; dealer: number[]; hands: number[][] }
interface Seq { sig: string; snap: Snap | null; start: number; order: Record<string, number>; total: number }

/** Ordre d'arrivée des cartes nouvelles depuis l'affichage précédent. */
function plan(prev: Snap | null, cur: Snap): Pick<Seq, 'order' | 'total'> {
  const order: Record<string, number> = {};
  let n = 0;
  const fresh = !prev || (!prev.live && (cur.live || cur.n !== prev.n));
  if (fresh) { // nouvelle donne : une carte au joueur, une au croupier, la deuxième au joueur, puis le reste
    order['h0-0'] = n++; order.d0 = n++; order['h0-1'] = n++;
    cur.hands.forEach((cards, k) => cards.forEach((_, i) => { if (!(`h${k}-${i}` in order)) order[`h${k}-${i}`] = n++; }));
    cur.dealer.forEach((_, i) => { if (!(`d${i}` in order)) order[`d${i}`] = n++; });
  } else {
    const isNew = (old: number[] | undefined, i: number, v: number) => !old || i >= old.length || old[i] !== v;
    cur.hands.forEach((cards, k) => cards.forEach((v, i) => { if (isNew(prev.hands[k], i, v)) order[`h${k}-${i}`] = n++; }));
    cur.dealer.forEach((v, i) => { if (isNew(prev.dealer, i, v)) order[`d${i}`] = n++; });
  }
  return { order, total: n };
}

function useReplay(view: { g: BjGame; live: boolean; n?: number } | undefined) {
  const ref = useRef<Seq | null>(null);
  const cur: Snap | null = view ? { live: view.live, n: view.n, dealer: view.g.dealer, hands: view.g.hands.map((h) => h.cards) } : null;
  const sig = JSON.stringify(cur);
  if (!ref.current) ref.current = { sig, snap: cur, start: 0, order: {}, total: 0 }; // ouverture de l'onglet : rien à rejouer
  else if (ref.current.sig !== sig) {
    ref.current = cur ? { sig, snap: cur, start: Date.now(), ...plan(ref.current.snap, cur) } : { ...ref.current, sig, snap: null };
  }
  const seq = ref.current;
  const [, tick] = useState(0);
  const elapsed = Date.now() - seq.start;
  const done = elapsed >= seq.total * STEP;
  useEffect(() => {
    machineBusy.on = !done;
    if (done) return;
    const t = setTimeout(() => tick((x) => x + 1), STEP - (elapsed % STEP) + 10);
    return () => clearTimeout(t);
  });
  useEffect(() => () => { machineBusy.on = false; }, []);
  const shown = (id: string) => !(id in seq.order) || seq.order[id] * STEP <= elapsed;
  return { shown, done };
}

// ---------------------------------------------------------------- table

export function Blackjack({ p, disabled, betOk, bet, play }: { p: Player | undefined; disabled: boolean; betOk: boolean; bet: number; play: (a: Action) => void }) {
  const g = p?.bj;
  const last = p?.casinoLast?.game === 'blackjack' ? p.casinoLast : undefined;
  const view = g ? { g, live: true } : last?.bj ? { g: last.bj, live: false, n: last.n } : undefined;
  const { shown, done } = useReplay(view);
  const [tips, setTips] = useState(() => { try { return localStorage.getItem('echappee-bj-conseils') === '1'; } catch { return false; } });
  const toggleTips = () => { const v = !tips; setTips(v); try { localStorage.setItem('echappee-bj-conseils', v ? '1' : '0'); } catch { /* stockage indisponible */ } };

  const h = g?.hands[g.i];
  const ready = done && !disabled;
  const cash = p?.cash ?? 0;
  const moves: [Move, string, string, string, boolean][] = g && h ? [
    ['hit', '＋', 'Tirer', 'T', true],
    ['stand', '✋', 'Rester', 'R', true],
    ['double', '×2', `Doubler · ${fmt(h.bet)}`, 'D', canDouble(g) && cash >= h.bet],
    ['split', '⇆', `Séparer · ${fmt(h.bet)}`, 'S', canSplit(g) && cash >= h.bet],
  ] : [];
  const advice = g && h && tips ? bjBotMove(g) : undefined;
  const advised = advice && moves.find(([m, , , , ok]) => m === advice && ok) ? advice : advice === 'double' || advice === 'split' ? 'hit' : advice;
  const mv = (m: Move) => play({ type: 'casino', game: 'blackjack', move: m });
  const deal = () => play({ type: 'casino', game: 'blackjack', move: 'deal', bet });

  // Raccourcis clavier : T, R, D, S pendant la main ; D ou Entrée pour distribuer.
  const keys = useRef({ moves, ready, live: !!g, betOk, mv, deal });
  keys.current = { moves, ready, live: !!g, betOk, mv, deal };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && (t.closest('input, textarea, select, [contenteditable]') || (e.key === 'Enter' && t.closest('button'))))) return;
      const k = keys.current;
      if (!k.ready) return;
      const key = e.key.toLowerCase();
      if (k.live) {
        const m = k.moves.find(([, , , sc, ok]) => ok && sc.toLowerCase() === key);
        if (m) { e.preventDefault(); k.mv(m[0]); }
      } else if ((key === 'd' || key === 'enter') && k.betOk) { e.preventDefault(); k.deal(); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const dealerCards = view ? view.g.dealer.filter((_, i) => shown(`d${i}`)) : [];
  const settled = view && !view.live && done ? last : undefined;
  const net = settled ? settled.ret - settled.bet : 0;
  const natural = !!settled && view!.g.hands.some((x) => x.result === 'blackjack');
  const dealerBj = !!view && done && !view.live && isBlackjack({ cards: view.g.dealer });

  return (
    <div class="card col casino-game">
      <div class="cabinet bj">
        <div class="bj-shoe" aria-hidden="true"><span /></div>
        <div class="bj-zone">
          <span class="bj-who">Croupier</span>
          <div class="bj-cards">
            {dealerCards.map((c, i) => <Card key={`d${i}`} c={c} seed={i + 9} />)}
            {dealerCards.length === 1 && <Card key="hole" seed={0} />}
          </div>
          <Score cards={dealerCards} bj={dealerBj} done={!view?.live} />
        </div>

        <div class="bj-felt-text" aria-hidden="true">
          <b>BLACK JACK PAIE 3 POUR 2</b>
          <span>Le croupier tire à 16 et reste à 17</span>
        </div>

        <div class={`bj-hands ${view && view.g.hands.length > 1 ? 'two' : ''}`}>
          {view ? view.g.hands.map((hd, k) => {
            const cards = hd.cards.filter((_, i) => shown(`h${k}-${i}`));
            const res = done && !view.live ? hd.result : undefined;
            const current = view.live && done && k === view.g.i && view.g.hands.length > 1;
            return (
              <div class={`bj-hand ${current ? 'current' : ''} ${res ? `res-${res}` : ''}`}>
                <div class="bj-cards">{cards.map((c, i) => <Card key={`h${k}-${i}`} c={c} seed={i + k * 4} />)}</div>
                <div class="bj-hand-foot">
                  <Score cards={cards} bj={isBlackjack(hd) && cards.length === 2} done={!view.live} />
                  <Chips bet={hd.bet} doubled={hd.doubled} />
                </div>
                {res && <span class={`bj-res ${res}`}>{RESULT[res]}{hd.ret ? ` · ${fmt(hd.ret)}` : ''}</span>}
                {current && <span class="bj-res turn">À vous</span>}
              </div>
            );
          }) : (
            <div class="bj-hand empty">
              <span class="bj-spot idle"><b>{betOk ? fmt(bet) : 'Mise'}</b></span>
              <span class="tiny">Posez votre mise et demandez les cartes.</span>
            </div>
          )}
        </div>

        {settled && (
          <div class={`cab-banner bj-banner ${natural || net > 0 ? 'gold' : ''}`} role="status">
            {natural ? 'BLACK JACK !' : net > 0 ? `GAGNÉ +${fmt(net)}` : net < 0 ? (view!.g.hands.every((x) => x.result === 'bust') ? 'SAUTÉ' : dealerBj ? 'BLACK JACK DU CROUPIER' : 'PERDU') : 'ÉGALITÉ'}
          </div>
        )}
      </div>

      {settled && (
        <div class={`win-meter ${settled.ret > 0 ? 'won' : ''} ${natural ? 'big' : ''}`} role="status">
          <span class="win-label">{net > 0 ? 'Gagné' : net < 0 ? 'Perdu' : 'Mise rendue'}</span>
          <b class="win-amount">{fmt(settled.ret)}</b>
          <span class="tiny win-net">misé {fmt(settled.bet)} · {net >= 0 ? `+${fmt(net)}` : fmt(net)} sur cette main</span>
        </div>
      )}

      {g && h ? (
        <>
          <div class="bj-actions" role="group" aria-label="Votre décision">
            {moves.map(([m, icon, label, sc, ok]) => (
              <button class={`bj-act ${m} ${advised === m ? 'advised' : ''}`} disabled={!ready || !ok} onClick={() => mv(m)} aria-keyshortcuts={sc}>
                <span class="bj-act-icon" aria-hidden="true">{icon}</span>
                <span>{label}</span>
                <kbd aria-hidden="true">{sc}</kbd>
              </button>
            ))}
          </div>
          {advised && done && <p class="small bj-tip">💡 La stratégie de base conseille de <b>{ADVICE[advised]}</b>{advice !== advised ? ` (elle conseillerait de ${ADVICE[advice!]}, mais ce n'est pas possible ici)` : ''}.</p>}
        </>
      ) : (
        <div class="row">
          <button class="primary big" disabled={disabled || !betOk || !done} onClick={deal} aria-keyshortcuts="D">{last ? 'Nouvelle donne' : 'Distribuer'} · {fmt(bet)}</button>
        </div>
      )}

      <label class="row small bj-tips-toggle"><input type="checkbox" checked={tips} onChange={toggleTips} /> Afficher les conseils de la stratégie de base</label>

      <details class="small">
        <summary>Règles</summary>
        <p class="tiny">Approchez-vous le plus possible de 21 sans dépasser. Les figures valent 10, l'as 1 ou 11 (un total « 7/17 » est souple : l'as peut encore compter pour 1). Le croupier tire jusqu'à 16 et reste dès 17. Black jack (as et figure ou 10 en deux cartes) payé 3 pour 2, les autres gains 1 pour 1.</p>
        <p class="tiny"><b>Doubler</b> : une seule carte de plus, mise doublée. <b>Séparer</b> : deux cartes de même valeur forment deux mains, une seule fois (as séparés : une carte chacun ; 21 après séparation n'est pas un black jack). Règle européenne : le croupier tire sa deuxième carte après vous, et s'il fait black jack il remporte toutes les mises.</p>
        <p class="tiny">Raccourcis clavier : <kbd>T</kbd> tirer, <kbd>R</kbd> rester, <kbd>D</kbd> doubler ou distribuer, <kbd>S</kbd> séparer.</p>
      </details>
    </div>
  );
}
