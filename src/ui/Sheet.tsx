import { useState } from 'preact/hooks';
import type { Action, GameState, Player } from '../engine/types';
import { computeSheet, fmt, LIVRET_CAP, INSURANCE_COST, GLI_RATE, payment, CONSO_RATE, CONSO_MONTHS } from '../engine/finance';
import { professionById } from '../engine/data/professions';
import { DREAMS, LARGE } from '../engine/data/board';
import type { LargeBusiness } from '../engine/data/board';
import { listed } from '../engine/data/instruments';
import { rangeOf } from '../engine/economy';
import { dreamCost, dreamReady, quoteHoldingSale, FEE, playerById, largeProgress, largeDebtPayment, largeAssetQuote, proCapacity, shareOf, PRO_RATE, PRO_MONTHS } from '../engine/game';
import { pct } from './hooks';
import { MarketOverview, StockChart, SERIES, priceSeries, firstPrices } from './StockCharts';

type Act = (a: Action) => Promise<void>;

const Help = ({ text }: { text?: string }) => (text ? <span class="help" title={text}>ⓘ</span> : null);

export function Sheet({ s, p, editable, act }: { s: GameState; p: Player; editable: boolean; act: Act }) {
  const sh = computeSheet(p, s);
  const prof = professionById(p.professionId);
  const dream = DREAMS.find((d) => d.id === p.dreamId);
  const [borrow, setBorrow] = useState(5000);
  const [livret, setLivret] = useState(1000);

  return (
    <div class="col">
      <div class="row">
        <span class="dot" style={{ background: p.color }} />
        <h2>{p.name}</h2>
        <span class="pill">{prof?.emoji} {prof?.name}</span>
        {p.unemployedTurns > 0 && p.ring === 'manege' && <span class="pill bad">🥫 Chômeur·se · ARE encore {p.unemployedTurns} mois</span>}
        {p.children > 0 && <span class="pill">👶 × {p.children}</span>}
      </div>
      {dream && <p class="small muted">Projet de vie : {dream.icon} {dream.name} ({fmt(p.ring === 'large' ? dreamCost(s, p) : dream.cost)})</p>}

      {p.ring === 'large' ? (
        <div class="card">
          <h3>🌊 Sur le Grand Large</h3>
          <div class="facts">
            <div><span>Trésorerie</span><b class={p.cash < 0 ? 'bad' : ''}>{fmt(p.cash)}</b></div>
            <div><span>Rente mensuelle</span><b class="good">{fmt(p.largeIncome)}</b></div>
            {largeDebtPayment(p) > 0 && <div><span>Crédits du Grand Large</span><b class="bad">−{fmt(largeDebtPayment(p))}</b></div>}
            <div><span>Progression</span><b>{fmt(largeProgress(p))} / {fmt(s.settings.largeGoal)}</b></div>
            <div><span>Objectif de rente</span><b>{fmt(p.largeStartIncome + s.settings.largeGoal)}</b></div>
            <div><span>Train de vie</span><b class="bad">−{fmt(p.largeLifestyle ?? 0)}</b></div>
            <div><span>Projet de vie</span><b>{p.dreamBought ? 'Réalisé' : dreamReady(p) ? 'Prêt à financer' : 'Après un tour complet'}</b></div>
          </div>
          <div class="meter" title="Progression vers l'objectif"><div style={{ width: `${Math.max(0, Math.min(100, (largeProgress(p) / s.settings.largeGoal) * 100))}%` }} /></div>
          <p class="tiny">Gagnez en achetant votre projet de vie, ou en augmentant votre rente de {fmt(s.settings.largeGoal)} par mois (crédits du Grand Large déduits). Un coup dur que vous ne pouvez pas payer vous met à découvert : revendez avant la fin du tour, sinon c'est la vente forcée, puis le retour au Manège.</p>
        </div>
      ) : (
        <div class="card">
          <div class="row"><h3>Liberté financière</h3><span class="spacer" /><b class="num">{pct(sh.ratio)}</b></div>
          <div class="meter" style={{ margin: '8px 0' }}><div style={{ width: `${Math.min(100, sh.ratio * 100)}%` }} /></div>
          <p class="small">Revenu passif net <b class="num">{fmt(sh.passiveNet)}</b> sur <b class="num">{fmt(sh.lifeExpenses)}</b> de dépenses hors impôts.
            <Help text="Vous sortez du Manège dès que vos revenus passifs, après impôt, couvrent vos dépenses. Le salaire ne compte pas : il s'arrête quand vous arrêtez de travailler." /></p>
          <div class="facts">
            <div><span>Trésorerie</span><b>{fmt(p.cash)}</b></div>
            <div><span>Flux mensuel</span><b class={sh.cashflow >= 0 ? 'good' : 'bad'}>{fmt(sh.cashflow)}</b></div>
            <div><span>Patrimoine net</span><b>{fmt(sh.netWorth)}</b></div>
            <div><span>Endettement</span><b class={sh.debtRatio > 0.35 ? 'bad' : ''}>{pct(sh.debtRatio)}</b></div>
          </div>
        </div>
      )}

      {p.ring === 'manege' && (
        <table class="sheet">
          <tbody>
            <tr class="head"><td>Revenus mensuels</td><td /></tr>
            {sh.incomes.map((l) => <tr><td>{l.label}<Help text={l.help} /></td><td class={`num ${l.amount < 0 ? 'bad' : ''}`}>{fmt(l.amount)}</td></tr>)}
            <tr class="total"><td>Total des revenus</td><td class="num">{fmt(sh.totalIncome)}</td></tr>
            <tr class="head"><td>Dépenses mensuelles</td><td /></tr>
            {sh.expenses.map((l) => <tr><td>{l.label}<Help text={l.help} /></td><td class="num">{fmt(l.amount)}</td></tr>)}
            <tr class="total"><td>Total des dépenses</td><td class="num">{fmt(sh.totalExpenses)}</td></tr>
            <tr class="total"><td>Flux mensuel (épargne)</td><td class={`num ${sh.cashflow >= 0 ? 'good' : 'bad'}`}>{fmt(sh.cashflow)}</td></tr>
            <tr class="head"><td>Actifs <Help text="Un actif met de l'argent dans votre poche." /></td><td /></tr>
            {sh.assets.map((l) => <tr><td>{l.label}</td><td class="num">{fmt(l.amount)}</td></tr>)}
            <tr class="head"><td>Passifs <Help text="Un passif sort de l'argent de votre poche." /></td><td /></tr>
            {sh.liabilities.length ? sh.liabilities.map((l) => <tr><td>{l.label}</td><td class="num">{fmt(l.amount)}</td></tr>) : <tr><td class="muted">Aucune dette</td><td /></tr>}
            <tr class="total"><td>Patrimoine net</td><td class="num">{fmt(sh.netWorth)}</td></tr>
          </tbody>
        </table>
      )}

      {editable && p.ring === 'large' && <LargeAssets s={s} p={p} act={act} />}

      {editable && p.ring === 'manege' && (
        <>
          <div class="card col">
            <h3>🏦 Banque</h3>
            <div class="row">
              <input class="w-num" type="number" step={1000} min={1000} value={borrow} onInput={(e) => setBorrow(+(e.target as HTMLInputElement).value)} />
              <button onClick={() => act({ type: 'borrow', amount: borrow })}>Emprunter</button>
              <span class="tiny">Prêt personnel à 8 % sur 3 ans : {fmt(payment(Math.round(borrow / 1000) * 1000, CONSO_RATE, CONSO_MONTHS))}/mois</span>
            </div>
            {p.debts.length > 0 && <b class="small">Rembourser par anticipation</b>}
            {p.debts.map((d) => (
              <div class="row small">
                <span>{d.label} : {fmt(d.balance)} restants{d.kind === 'immo_rp' ? ' (pénalités 3 %)' : ''}</span>
                <span class="spacer" />
                <button class="sm" disabled={p.cash < 1000} onClick={() => act({ type: 'repay', debtId: d.id, amount: Math.min(1000, d.balance) })}>−1 000 €</button>
                <button class="sm" disabled={p.cash < d.balance} onClick={() => act({ type: 'repay', debtId: d.id, amount: d.balance })}>Tout</button>
              </div>
            ))}
            {p.properties.filter((pr) => pr.loanBalance > 0).map((pr) => (
              <div class="row small">
                <span>Crédit « {pr.name} » : {fmt(pr.loanBalance)} (pénalités 3 %)</span>
                <span class="spacer" />
                <button class="sm" disabled={p.cash < 5150} onClick={() => act({ type: 'repay', debtId: 'prop:' + pr.id, amount: 5000 })}>−5 000 €</button>
              </div>
            ))}
          </div>
          <div class="card col">
            <h3>🛡️ Épargne et protection</h3>
            <div class="row small">
              <span>Livret A : <b>{fmt(p.livretA)}</b> à {(s.economy.livretRate * 100).toFixed(1).replace('.', ',')} % (plafond {fmt(LIVRET_CAP)})</span>
            </div>
            <div class="row">
              <input class="w-num" type="number" step={500} min={0} value={livret} onInput={(e) => setLivret(+(e.target as HTMLInputElement).value)} />
              <button onClick={() => act({ type: 'livret', amount: livret })}>Déposer</button>
              <button onClick={() => act({ type: 'livret', amount: -Math.min(livret, p.livretA) })} disabled={!p.livretA}>Retirer</button>
            </div>
            <label class="row small" style={{ cursor: 'pointer' }}>
              <input type="checkbox" checked={p.insurance} onChange={() => act({ type: 'toggle_insurance' })} />
              Prévoyance et mutuelle renforcée ({INSURANCE_COST} €/mois) : 80 % des imprévus de santé remboursés
            </label>
            {p.properties.map((pr) => (
              <label class="row small" style={{ cursor: 'pointer' }}>
                <input type="checkbox" checked={pr.insured} onChange={() => act({ type: 'toggle_gli', propertyId: pr.id })} />
                Garantie loyers impayés sur « {pr.name} » ({fmt(pr.rent * GLI_RATE)}/mois)
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Grand Large : revente du patrimoine et prêt professionnel. */
function LargeAssets({ s, p, act }: { s: GameState; p: Player; act: Act }) {
  const [amount, setAmount] = useState(20000);
  type Row = { what: 'property' | 'company' | 'business' | 'small'; id: string; icon: string };
  const rows: Row[] = [
    ...p.properties.map((pr) => ({ what: 'property' as const, id: pr.id, icon: '🏠' })),
    ...p.businesses.map((b) => ({ what: 'company' as const, id: b.id, icon: '🏪' })),
    ...(p.largeSmall ?? []).map((a) => ({ what: 'small' as const, id: a.uid, icon: a.icon })),
    ...Object.entries(s.largeOwners).filter(([i, o]) => o === p.id && !(LARGE[+i] as LargeBusiness).cashWin)
      .map(([i]) => ({ what: 'business' as const, id: i, icon: (LARGE[+i] as LargeBusiness).icon })),
  ];
  const amt = Math.round(amount / 1000) * 1000;
  const debt = p.debts.find((d) => d.id === 'pret-pro');
  const newPay = payment((debt?.balance ?? 0) + amt, PRO_RATE, PRO_MONTHS) - (debt?.payment ?? 0);
  return (
    <>
      <div class="card col">
        <h3>💼 Mon patrimoine</h3>
        <p class="tiny">Revendez pour financer un achat ou un coup dur : immobilier au prix du marché moins 7 % de frais (le crédit restant est soldé), entreprises et petites affaires à 85 %. La rente qu'ils rapportent disparaît.</p>
        {rows.length === 0 && <p class="small muted">Rien à revendre pour l'instant.</p>}
        {rows.map((r) => {
          const q = largeAssetQuote(s, p, r.what, r.id);
          if (!q) return null;
          const share = r.what === 'business' ? shareOf(s, +r.id) : 1;
          return (
            <div class="row small">
              <span>{r.icon} {q.name}{share < 1 ? ` (${Math.round(share * 100)} %)` : ''} · {q.flow > 0 ? `+${fmt(q.flow)}/mois` : 'sans rente'}</span>
              <span class="spacer" />
              <button class="sm" disabled={q.price < 0 && p.cash < -q.price} onClick={() => { if (confirm(`Revendre « ${q.name} » pour ${fmt(q.price)} ? Votre rente baissera de ${fmt(q.flow)} par mois.`)) act({ type: 'large_sell', what: r.what, id: r.id }); }}>
                Vendre {fmt(q.price)}
              </button>
            </div>
          );
        })}
      </div>
      <div class="card col">
        <h3>🏦 Prêt professionnel</h3>
        <p class="tiny">6 % sur 7 ans. Vos mensualités du Grand Large doivent rester sous 40 % de votre rente : vous pouvez encore ajouter <b>{fmt(proCapacity(p))}</b> par mois. Elles sont payées à chaque paie et déduites de votre progression.</p>
        <div class="row">
          <input class="w-num" type="number" step={1000} min={1000} value={amount} onInput={(e) => setAmount(+(e.target as HTMLInputElement).value)} />
          <button disabled={amt <= 0 || newPay > proCapacity(p)} onClick={() => act({ type: 'borrow', amount })}>Emprunter</button>
          <span class="tiny">+{fmt(newPay)}/mois</span>
        </div>
        {p.debts.filter((d) => d.large).map((d) => (
          <div class="row small">
            <span>{d.label} : {fmt(d.balance)} restants, {fmt(d.payment)}/mois</span>
            <span class="spacer" />
            <button class="sm" disabled={p.cash < Math.min(10000, d.balance)} onClick={() => act({ type: 'repay', debtId: d.id, amount: Math.min(10000, d.balance) })}>−10 000 €</button>
            <button class="sm" disabled={p.cash < d.balance} onClick={() => act({ type: 'repay', debtId: d.id, amount: d.balance })}>Tout</button>
          </div>
        ))}
      </div>
    </>
  );
}

export function Market({ s, p, act }: { s: GameState; p: Player | undefined; act: Act }) {
  const [qty, setQty] = useState<Record<string, number>>({});
  const start = firstPrices(priceSeries(s), s);
  return (
    <div class="col market">
      <p class="small muted">Les cours bougent chaque mois selon la conjoncture. Vous pouvez acheter et vendre à tout moment, sauf un titre qu'un autre joueur vient de piocher sur une carte Opportunité : lui seul peut l'acheter jusqu'à son prochain tour. Frais : 0,5 %. Impôt sur les plus-values : 30 % (17,2 % dans le PEA).</p>
      <MarketOverview s={s} />
      <div class="stock-grid">
        {listed(s.economy.prices).map((inst) => {
          const price = s.economy.prices[inst.symbol];
          const h = p?.holdings.find((x) => x.symbol === inst.symbol);
          const q = qty[inst.symbol] ?? 10;
          const sale = h ? quoteHoldingSale(s, p!, inst.symbol, Math.min(q, h.qty)) : null;
          const div = s.economy.dividends[inst.symbol];
          const lock = s.stockLocks?.[inst.symbol];
          const locked = !!lock && lock !== p?.id;
          const perf = price / (start[inst.symbol] ?? price) - 1;
          return (
            <div class="card stock-card">
              <div class="row stock-head">
                <span class="key-swatch" style={{ background: SERIES[inst.symbol] }} />
                <b class="spacer">{inst.name}</b>
                <span class="tiny">{inst.pea ? 'PEA' : inst.kind === 'scpi' ? 'SCPI' : 'Compte-titres'}</span>
              </div>
              <div class="row">
                <span class="num stock-price">{price.toLocaleString('fr-FR')} €</span>
                <span class={`small num ${perf >= 0 ? 'good' : 'bad'}`}>{perf >= 0 ? '+' : '−'}{Math.abs(Math.round(perf * 100))} % {inst.ipo ? 'depuis son introduction' : 'depuis le début'}</span>
              </div>
              <StockChart s={s} symbol={inst.symbol} avgPrice={h?.avgPrice} />
              <div class="tiny">{div > 0 ? `Revenu ${(div * 12 / price * 100).toFixed(1).replace('.', ',')} %/an · ` : ''}{rangeOf(s.economy, inst.symbol).map((v) => Math.round(v)).join('–')} € d'habitude</div>
              {h && <div class="small">Vous : {h.qty} titres, prix moyen {h.avgPrice.toFixed(2).replace('.', ',')} € <span class={price >= h.avgPrice ? 'good' : 'bad'}>({price >= h.avgPrice ? '+' : ''}{((price / h.avgPrice - 1) * 100).toFixed(0)} %)</span></div>}
              <details class="tiny"><summary>En savoir plus</summary>{inst.help}</details>
              {p && !p.eliminated && (
                <div class="row stock-trade">
                  <input class="w-num" type="number" min={1} value={q} aria-label={`Quantité de ${inst.name}`} onInput={(e) => setQty({ ...qty, [inst.symbol]: Math.max(1, Math.floor(+(e.target as HTMLInputElement).value)) })} />
                  <button class="sm" disabled={locked || p.cash < q * price * (1 + FEE)} title={locked ? `Réservé à ${playerById(s, lock!)?.name} jusqu'à son prochain tour` : undefined} onClick={() => act({ type: 'trade', symbol: inst.symbol, qty: q })}>Acheter</button>
                  <button class="sm" disabled={!h} onClick={() => act({ type: 'trade', symbol: inst.symbol, qty: -Math.min(q, h!.qty) })}>Vendre</button>
                  {sale && <span class="tiny">Vente : {fmt(sale.net)} net</span>}
                  {locked && <span class="tiny">🔒 Achat réservé à {playerById(s, lock!)?.name}</span>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
