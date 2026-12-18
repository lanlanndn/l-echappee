import { useState } from 'preact/hooks';
import { investable, structNet } from '../engine/structures';
import type { Action, ApportChoice, GameState, Player } from '../engine/types';
import { dealById, marketById, choiceById } from '../engine/data/cards';
import type { DealCard } from '../engine/data/cards';
import { LARGE, DREAMS, MANEGE, MANEGE_INFO, LARGE_EVENT_INFO, LARGE_SMALL } from '../engine/data/board';
import { Glyph, CELL_GLYPH, EVENT_GLYPH, LARGE_COLORS, type GlyphName } from './icons';
import type { LargeBusiness } from '../engine/data/board';
import { rangeOf } from '../engine/economy';
import { fmt, computeSheet } from '../engine/finance';
import { playerById, quoteProperty, marketEligible, dreamCost, formationCost, waitingFor, FEE, shareOf, LARGE_SHARES, startupQuote, casinoOpen } from '../engine/game';
import { CASINO_COST, CASINO_SHARE } from '../engine/casino';
import { pct, rate } from './hooks';

type Act = (a: Action) => Promise<void>;

export function ActionPanel({ s, me, act }: { s: GameState; me: string; act: Act }) {
  const pd = s.pending;
  const cur = playerById(s, s.order[s.current])!;
  const mine = cur.id === me;
  const p = playerById(s, me);
  const waiting = waitingFor(s);
  const waitNames = waiting.map((id) => playerById(s, id)?.name).join(', ');
  const iWait = waiting.includes(me);

  const band = actionBand(cur, pd.kind);
  const header = (
    <div class="action-band" style={{ background: band.color }}>
      <Glyph name={band.glyph} size={17} />
      <span class="ellipsis">{band.label}</span>
      <span class="spacer" />
      <span class="action-who"><span class="dot" style={{ background: cur.color }} />{mine ? 'À vous de jouer' : `Tour de ${cur.name}`}</span>
    </div>
  );
  const waitLine = !iWait && waiting.length > 0 && <p class="tiny wait-line">En attente : {waitNames}</p>;

  let body: preact.JSX.Element | null = null;
  switch (pd.kind) {
    case 'roll': {
      const options: number[] = cur.ring === 'manege' ? (cur.charityTurns > 0 ? [1, 2] : [1]) : cur.largeDice === 0 ? [1, 2, 3] : [2];
      body = mine ? (
        <div class="col">
          <p class="muted small">{cur.ring === 'manege'
            ? 'Votre paie du trimestre vient de tomber. Lancez le dé pour avancer sur le Manège.'
            : 'Votre rente du trimestre est versée. Lancez les dés sur le Grand Large.'}</p>
          <div class="row">
            {options.map((n) => (
              <button class="primary big" onClick={() => act({ type: 'roll', dice: n })}>Lancer {n} dé{n > 1 ? 's' : ''}</button>
            ))}
          </div>
          {cur.charityTurns > 0 && <p class="tiny">Grâce à votre don, vous choisissez 1 ou 2 dés pour viser une case ({cur.charityTurns} tour{cur.charityTurns > 1 ? 's' : ''} restant{cur.charityTurns > 1 ? 's' : ''}).</p>}
        </div>
      ) : <p class="muted">{cur.name} va lancer le dé…</p>;
      break;
    }
    case 'choose_deal':
      body = mine ? (
        <div class="col">
          <p>Case Opportunité : quelle affaire voulez-vous regarder ?</p>
          <div class="grid2">
            <button class="big" onClick={() => act({ type: 'pick_deal', size: 'small' })}>Petite affaire<br /><span class="tiny">Studios, parkings, bourse, petites entreprises</span></button>
            <button class="big" onClick={() => act({ type: 'pick_deal', size: 'big' })}>Grosse affaire<br /><span class="tiny">Immeubles, commerces, entreprises (20 000 € et plus)</span></button>
          </div>
        </div>
      ) : <p class="muted">{cur.name} choisit une petite ou une grosse affaire…</p>;
      break;
    case 'deal':
      body = <DealView s={s} card={dealById(pd.cardId)} buyer={playerById(s, pd.buyer)!} me={me} act={act} fromAuction={!!pd.fromAuction} />;
      break;
    case 'auction': {
      const card = dealById(pd.cardId);
      const canBid = pd.bidders.includes(me) && !(me in pd.bids);
      body = (
        <div class="col">
          <DealSummary card={card} s={s} />
          <p><b>{playerById(s, pd.seller)?.name}</b> met le droit d'acheter cette affaire aux enchères. Le gagnant paie son offre au vendeur, puis peut acheter au prix de la carte.</p>
          {canBid ? <BidForm p={p!} act={act} /> : <p class="muted small">{me === pd.seller ? 'Les autres joueurs enchérissent…' : 'Votre réponse est enregistrée.'}</p>}
        </div>
      );
      break;
    }
    case 'market': {
      const card = marketById(pd.cardId);
      body = (
        <div class="col">
          <h3>📈 {card.title}</h3>
          <p>{card.text}</p>
          {card.lesson && <div class="lesson">{card.lesson}</div>}
          {pd.waiting.includes(me) ? <MarketSell s={s} p={p!} cardId={pd.cardId} act={act} /> : <p class="muted small">Les propriétaires concernés décident de vendre ou non…</p>}
        </div>
      );
      break;
    }
    case 'choice': {
      const card = choiceById(pd.cardId);
      body = (
        <div class="col">
          <h3>{card.title}</h3>
          <p>{card.text}</p>
          {pd.cardId === 'c-formation' && <p class="small muted">Coût pour {cur.name} : {fmt(formationCost(cur))}, puis salaire porté à {fmt(cur.salary * 1.07)}.</p>}
          {pd.cardId === 'c-don' && <p class="small muted">Don pour {cur.name} : {fmt(computeSheet(cur, s).totalIncome * 0.1)}.</p>}
          {card.lesson && <div class="lesson">{card.lesson}</div>}
          <div class="row">
            {card.options.map((o, i) => (
              <button class={i === 0 ? 'primary' : ''} disabled={!mine} onClick={() => act({ type: 'choose', option: i })}>
                {o.label}{o.detail && <span class="tiny" style={{ display: 'block', color: 'inherit', opacity: 0.8 }}>{o.detail}</span>}
              </button>
            ))}
          </div>
        </div>
      );
      break;
    }
    case 'large_business': {
      const cell = LARGE[pd.cell] as LargeBusiness;
      const alt = LARGE_SMALL.find((x) => x.id === pd.alt);
      const current = s.largeOwners[pd.cell] === cur.id ? shareOf(s, pd.cell) : 0;
      let main;
      if (pd.closed) {
        main = <p class="small muted">{cell.icon} « {cell.name} » {current ? 'est déjà à vous' : 'n\'est plus à vendre'}.</p>;
      } else if (pd.owner) {
        const owner = playerById(s, pd.owner);
        const share = shareOf(s, pd.cell);
        const price = pd.price ?? cell.cost;
        main = (
          <div class="card col">
            <h3>{cell.icon} {cell.name}</h3>
            <p class="small">{share < 1 ? `${Math.round(share * 100)} % de cette entreprise appartiennent` : 'Cette entreprise appartient'} à <b>{owner?.name}</b>. Vous pouvez lancer une <b>OPA</b> : il ou elle ne peut pas refuser, encaisse le prix et vous cède la rente.</p>
            <div class="facts">
              <div><span>Prix de l'OPA</span><b>{fmt(price)}</b></div>
              <div><span>Rente mensuelle</span><b class="good">+{fmt(cell.cashflow * share)}</b></div>
            </div>
            <div class="row"><button class="primary" disabled={!mine || investable(cur) < price} onClick={() => act({ type: 'buy' })}>Lancer l'OPA</button></div>
          </div>
        );
      } else {
        const shares = cell.dice ? [1] : LARGE_SHARES.filter((x) => x > current);
        main = (
          <div class="card col">
            <h3>{cell.icon} {cell.name}{current > 0 && <span class="pill">vous en détenez {Math.round(current * 100)} %</span>}</h3>
            <div class="facts">
              <div><span>Investissement</span><b>{fmt(cell.cost)}</b></div>
              {cell.cashflow > 0 && <div><span>Rente mensuelle</span><b class="good">+{fmt(cell.cashflow)}</b></div>}
              {cell.cashWin && <div><span>Gain si réussite</span><b class="good">{fmt(cell.cashWin)}</b></div>}
              {cell.dice && <div><span>Réussite si le dé fait</span><b>{cell.dice.join(' ou ')}</b></div>}
            </div>
            {cell.dice
              ? <p class="small muted">Pari risqué, sans participation possible : en cas d'échec, la mise est perdue et l'affaire reste disponible pour les autres.</p>
              : <p class="small muted">Trop cher ? Prenez une participation : vous payez et touchez la rente au prorata, et vous pourrez compléter en repassant ici. Il manque de l'argent ? La holding peut emprunter, ou vous pouvez revendre une partie de votre patrimoine (onglet Holding).</p>}
            <div class="row">
              {shares.map((sh) => {
                const cost = Math.round(cell.cost * (sh - current));
                return (
                  <button class={sh === 1 ? 'primary' : ''} disabled={!mine || investable(cur) < cost} onClick={() => act({ type: 'buy', share: sh })}>
                    {cell.dice ? 'Tenter ma chance' : sh === 1 ? (current ? 'Compléter à 100 %' : 'Acheter 100 %') : `${Math.round(sh * 100)} %`}
                    <span class="tiny" style={{ display: 'block', color: 'inherit', opacity: 0.8 }}>{fmt(cost)}{!cell.dice && ` · +${fmt(cell.cashflow * (sh - current))}/mois`}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      }
      body = (
        <div class="col">
          {main}
          {alt && (
            <div class="card col">
              <h3>{alt.icon} Ou bien : {alt.name}</h3>
              <p class="small muted">Une petite affaire plus abordable, à prendre à la place.</p>
              <div class="facts">
                <div><span>Investissement</span><b>{fmt(alt.cost)}</b></div>
                <div><span>Rente mensuelle</span><b class="good">+{fmt(alt.cashflow)}</b></div>
              </div>
              <div class="row"><button disabled={!mine || investable(cur) < alt.cost} onClick={() => act({ type: 'buy', alt: true })}>Acheter la petite affaire</button></div>
            </div>
          )}
          <p class="small">Votre trésorerie : <b class={cur.cash < 0 ? 'bad' : ''}>{fmt(cur.cash)}</b>{cur.holdingCo && <> · holding : <b>{fmt(cur.holdingCo.cash)}</b> <span class="tiny">(elle paie d'abord ; vous complétez en compte courant)</span></>}</p>
          <div class="row"><button disabled={!mine} onClick={() => act({ type: 'pass' })}>Passer</button></div>
        </div>
      );
      break;
    }
    case 'large_dream': {
      const d = DREAMS.find((x) => x.id === cur.dreamId)!;
      const cost = dreamCost(s, cur);
      body = (
        <div class="col">
          <h3>{d.icon} Votre projet de vie : {d.name}</h3>
          <p>Prix : <b>{fmt(cost)}</b>{cost > d.cost && <span class="bad"> (multiplié par les jetons des adversaires)</span>}. Votre trésorerie : {fmt(cur.cash)}{structNet(cur) > 0 ? `, plus ${fmt(structNet(cur))} à tirer de vos sociétés (après impôt)` : ''}.</p>
          <div class="row">
            <button class="primary big" disabled={!mine || cur.cash + structNet(cur) < cost} onClick={() => act({ type: 'buy' })}>Réaliser mon rêve et gagner</button>
            <button disabled={!mine} onClick={() => act({ type: 'pass' })}>Pas encore</button>
          </div>
        </div>
      );
      break;
    }
    case 'end':
      body = mine ? (
        <div class="col">
          {cur.ring === 'large' && cur.cash < 0 && <p class="bad small"><b>À découvert de {fmt(-cur.cash)}.</b> Versez-vous de l'argent de vos sociétés ou revendez des titres, des biens ou des entreprises (onglet Holding) avant de finir : sinon, à la fin du tour, livret et titres partent d'abord, puis la trésorerie de vos sociétés, puis la vente forcée (immobilier à 80 %, entreprises à moitié prix), et si cela ne suffit pas, retour au Manège.</p>}
          <p class="muted small">Avant de finir, vous pouvez acheter ou vendre en bourse, placer sur le livret A, emprunter ou rembourser{cur.ring === 'large' ? ', revendre une partie de votre patrimoine' : ''} (onglets à droite).</p>
          <div><button class="primary big" onClick={() => act({ type: 'end_turn' })}>Fin du tour ➜</button></div>
        </div>
      ) : <p class="muted">{cur.name} termine son tour…</p>;
      break;
  }

  return <div class={`card action ${iWait ? '' : 'waiting'}`}>{header}<div class="action-body">{waitLine}{body}</div></div>;
}

/** Bandeau de la carte d'action : la couleur et le pictogramme de la case où se trouve le joueur actif. */
function actionBand(cur: Player, kind: GameState['pending']['kind']): { color: string; glyph: GlyphName; label: string } {
  if (kind === 'roll' || kind === 'end') {
    return { color: 'var(--accent)', glyph: 'de', label: cur.ring === 'manege' ? 'Le Manège' : 'Le Grand Large' };
  }
  if (cur.ring === 'manege') {
    const cell = MANEGE[cur.pos];
    return { color: MANEGE_INFO[cell].color, glyph: CELL_GLYPH[cell], label: MANEGE_INFO[cell].label };
  }
  const cell = LARGE[cur.pos];
  if (cell.kind === 'business') return { color: LARGE_COLORS.business, glyph: 'entreprise', label: 'Affaire du Grand Large' };
  if (cell.kind === 'dream') return { color: LARGE_COLORS.dream, glyph: 'etoile', label: 'Projet de vie' };
  return { color: cell.kind === 'don' ? LARGE_COLORS.don : LARGE_COLORS.event, glyph: EVENT_GLYPH[cell.kind], label: LARGE_EVENT_INFO[cell.kind].label };
}

export function DealSummary({ card, s }: { card: DealCard; s: GameState }) {
  return (
    <div>
      <div class="deal-head">
        <div>
          <span class="pill">{card.size === 'small' ? 'Petite affaire' : 'Grosse affaire'}</span>
          <h3 style={{ marginTop: 6 }}>{card.title}</h3>
        </div>
      </div>
      <p>{card.text}</p>
      {card.property && (
        <div class="facts">
          <div><span>Prix</span><b>{fmt(card.property.price)}</b></div>
          <div><span>Loyer</span><b>{fmt(card.property.rent)}/mois</b></div>
          <div><span>Charges et taxes</span><b>{fmt(card.property.charges)}/mois</b></div>
          <div><span>Rendement brut</span><b>{pct((card.property.rent * 12) / card.property.price)}</b></div>
          <div><span>Régime</span><b>{card.property.regime === 'lmnp' ? 'Meublé LMNP' : card.property.regime === 'pro' ? 'Bail commercial' : 'Location nue'}</b></div>
          <div><span>DPE</span><b>{card.property.dpe}</b></div>
        </div>
      )}
      {card.business && (
        <div class="facts">
          <div><span>Mise</span><b>{fmt(card.business.cost)}</b></div>
          <div><span>Revenu mensuel</span><b class="good">+{fmt(card.business.cashflow)}</b></div>
          <div><span>Rentabilité annuelle</span><b>{pct((card.business.cashflow * 12) / card.business.cost)}</b></div>
        </div>
      )}
      {card.stock && (
        <div class="facts">
          <div><span>Cours actuel</span><b>{s.economy.prices[card.stock.symbol].toLocaleString('fr-FR')} €</b></div>
          <div><span>Fourchette habituelle</span><b>{rangeOf(s.economy, card.stock.symbol).map((v) => Math.round(v)).join(' – ')} €</b></div>
          <div><span>Revenu mensuel / titre</span><b>{(s.economy.dividends[card.stock.symbol] ?? 0).toFixed(2).replace('.', ',')} €</b></div>
        </div>
      )}
      {card.type === 'startup_sale' && <StartupFacts s={s} />}
      {card.type === 'casino' && (
        <div class="facts">
          <div><span>Prix des parts</span><b>{fmt(CASINO_COST)}</b></div>
          <div><span>Votre part</span><b class="good">{Math.round(CASINO_SHARE * 100)} % des mises perdues</b></div>
          <div><span>Casino</span><b>{casinoOpen(s) ? 'Déjà ouvert' : 'Ouvre à l\'achat'}</b></div>
        </div>
      )}
      {card.lesson && <div class="lesson">{card.lesson}</div>}
    </div>
  );
}

/** Offre de rachat de la start-up du joueur qui a pioché la carte. */
function StartupFacts({ s }: { s: GameState }) {
  const pd = s.pending;
  const p = pd.kind === 'deal' ? playerById(s, pd.buyer) : undefined;
  const q = p && startupQuote(p);
  if (!q) return null;
  return (
    <div class="facts">
      <div><span>Mise de départ</span><b>{fmt(q.invested)}</b></div>
      <div><span>Valeur actuelle</span><b>{fmt(q.value)}</b></div>
      <div><span>Offre de rachat (×5)</span><b class="good">{fmt(q.offer)}</b></div>
      <div><span>Flat tax sur la plus-value</span><b class="bad">−{fmt(q.tax)}</b></div>
      <div><span>Vous encaissez</span><b class="good">{fmt(q.net)}</b></div>
      <div><span>Dividendes perdus</span><b class="bad">−{fmt(q.cashflow)}/mois</b></div>
    </div>
  );
}

function DealView({ s, card, buyer, me, act, fromAuction }: { s: GameState; card: DealCard; buyer: Player; me: string; act: Act; fromAuction: boolean }) {
  const mine = buyer.id === me;
  const [qty, setQty] = useState(10);
  const others = s.players.some((x) => x.id !== buyer.id && !x.eliminated && x.ring === 'manege');
  const auctionable = !fromAuction && (card.type === 'property' || card.type === 'business') && others;
  return (
    <div class="col">
      <DealSummary card={card} s={s} />
      {card.type === 'property' && (
        <div class="options">
          {(['min', 'moitie', 'comptant'] as ApportChoice[]).map((ch) => {
            const q = quoteProperty(s, buyer, card, ch);
            return (
              <div class={`option ${q.allowed ? '' : 'no'}`}>
                <b>{ch === 'min' ? 'Apport minimum (10 %)' : ch === 'moitie' ? 'Apport de 50 %' : 'Comptant'}</b>
                <span class="small">À sortir : <b>{fmt(q.cashNeeded)}</b> <span class="tiny">(dont {fmt(q.notary)} de notaire)</span></span>
                {q.loan > 0 && <span class="small">Crédit {fmt(q.loan)} à {rate(q.rate)} : {fmt(q.monthly)}/mois</span>}
                <span class="small">Flux avant impôt : <b class={q.flow >= 0 ? 'good' : 'bad'}>{fmt(q.flow)}/mois</b></span>
                <span class="small">Rendement de l'apport : {pct(q.roi)}</span>
                {q.loan > 0 && <span class="tiny">Endettement après achat : {pct(q.ratio)}</span>}
                {!q.allowed && <span class="tiny bad">{q.reason}</span>}
                {mine && <button class="primary sm" disabled={!q.allowed} onClick={() => act({ type: 'buy', apport: ch })}>Acheter</button>}
              </div>
            );
          })}
        </div>
      )}
      {card.type === 'business' && mine && (
        <div><button class="primary" disabled={buyer.cash < card.business!.cost} onClick={() => act({ type: 'buy' })}>Investir {fmt(card.business!.cost)}</button></div>
      )}
      {card.type === 'casino' && mine && (
        <div><button class="primary" disabled={buyer.cash < CASINO_COST} onClick={() => act({ type: 'buy' })}>Investir {fmt(CASINO_COST)}</button></div>
      )}
      {card.type === 'startup_sale' && mine && (
        <div><button class="primary" onClick={() => act({ type: 'buy' })}>Vendre la start-up ({fmt(startupQuote(buyer)?.net ?? 0)} nets)</button></div>
      )}
      {(card.type === 'stock' || card.type === 'scpi') && mine && (() => {
        const price = s.economy.prices[card.stock!.symbol];
        const unit = card.type === 'scpi' ? price : price * (1 + FEE);
        const max = Math.floor(buyer.cash / unit);
        return (
          <div class="row">
            <label class="field">Quantité (max {max})
              <input class="w-num" type="number" min={1} max={max} value={qty} onInput={(e) => setQty(Math.max(0, Math.floor(+(e.target as HTMLInputElement).value)))} />
            </label>
            <span class="small">Total : <b>{fmt(qty * unit)}</b></span>
            <button class="primary" disabled={qty <= 0 || qty > max} onClick={() => act({ type: 'buy', qty })}>Acheter</button>
          </div>
        );
      })()}
      {mine ? (
        <div class="row">
          <button onClick={() => act({ type: 'pass' })}>{auctionable ? 'Passer (mettre aux enchères)' : 'Passer'}</button>
          <span class="tiny">Trésorerie : {fmt(buyer.cash)}. Il manque de l'argent ? Empruntez dans l'onglet « Ma fiche ».</span>
        </div>
      ) : <p class="muted small">{buyer.name} étudie l'affaire…</p>}
    </div>
  );
}

function BidForm({ p, act }: { p: Player; act: Act }) {
  const [amount, setAmount] = useState(500);
  return (
    <div class="row">
      <label class="field">Votre offre pour le droit d'acheter
        <input class="w-num" type="number" min={0} max={p.cash} step={100} value={amount} onInput={(e) => setAmount(+(e.target as HTMLInputElement).value)} />
      </label>
      <button class="primary" disabled={amount < 0 || amount > p.cash} onClick={() => act({ type: 'bid', amount })}>Enchérir</button>
      <button onClick={() => act({ type: 'bid', amount: null })}>Pas intéressé</button>
    </div>
  );
}

function MarketSell({ s, p, cardId, act }: { s: GameState; p: Player; cardId: string; act: Act }) {
  const items = marketEligible(s, p, cardId);
  const [sel, setSel] = useState<string[]>([]);
  return (
    <div class="col">
      <b>Vous pouvez vendre :</b>
      {items.map((it) => (
        <label class="row small" style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={sel.includes(it.id)} onChange={(e) => setSel((e.target as HTMLInputElement).checked ? [...sel, it.id] : sel.filter((x) => x !== it.id))} />
          <span>{it.label} : offre {fmt(it.offer)}, il vous reste <b class={it.net >= 0 ? 'good' : 'bad'}>{fmt(it.net)}</b> après crédit et impôt</span>
        </label>
      ))}
      <div class="row">
        <button class="primary" onClick={() => act({ type: 'market_sell', ids: sel })}>{sel.length ? `Vendre (${sel.length})` : 'Ne rien vendre'}</button>
      </div>
      <p class="tiny">Vendre libère du capital mais supprime le revenu passif du bien.</p>
    </div>
  );
}

