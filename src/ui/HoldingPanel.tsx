// Onglet Holding : organigramme du patrimoine du Grand Large, flux du mois, rémunération, gestion de la SCI.

import { useState } from 'preact/hooks';
import type { Action, GameState, Player } from '../engine/types';
import { fmt, payment, propertyValue } from '../engine/finance';
import { PHASES } from '../engine/economy';
import { largeAssetQuote, largePortfolioIncome, proCapacity, PRO_RATE, PRO_MONTHS, type LargeAssetKind } from '../engine/game';
import {
  payPlan, holdingAssets, proRatio, sciOutside, sciNetValue, stakePrice, sciGross, propFlow, structNet, drawRate,
  STRUCT_TAX, PHASE_VALUE, RESALE, SCI_MAX_OPEN, SCI_STEPS,
} from '../engine/structures';

type Act = (a: Action) => Promise<void>;
const pc = (x: number) => `${Math.round(x * 100)} %`;
const month = (n: number) => `${n > 0 ? '+' : ''}${fmt(n)}/mois`;

export function HoldingPanel({ s, p, act }: { s: GameState; p: Player | undefined; act: Act }) {
  if (!p) return <p class="muted">Vous regardez la partie en spectateur.</p>;
  if (p.ring !== 'large') return <Intro />;
  const live = s.phase === 'playing' && !p.eliminated;
  return (
    <div class="col holding">
      <Org s={s} p={p} act={act} live={live} />
      {live && p.holdingCo && <Pay s={s} p={p} act={act} />}
      {live && <Treasury p={p} act={act} />}
      {live && p.sci && <SciPanel s={s} p={p} act={act} />}
      {live && <Invest s={s} p={p} act={act} />}
      {live && <ProLoan p={p} act={act} />}
    </div>
  );
}

function Intro() {
  return (
    <div class="card col">
      <h3>🏛️ Holding et SCI</h3>
      <p class="small">En arrivant sur le Grand Large, vos entreprises passent dans une <b>holding</b> et votre immobilier dans une <b>SCI</b>. Ces sociétés encaissent les revenus, et vous choisissez comment vous vous payez : salaire, dividendes ou réserve pour réinvestir.</p>
      <p class="small muted">Cet onglet s'ouvre dès que vous sortez du Manège.</p>
    </div>
  );
}

/** Organigramme : le joueur, sa holding et sa SCI, avec les flux de chaque mois. */
function Org({ s, p, act, live }: { s: GameState; p: Player; act: Act; live: boolean }) {
  const plan = payPlan(s, p);
  const h = p.holdingCo, sci = p.sci;
  const placed = largePortfolioIncome(s, p);
  const credits = p.debts.filter((d) => d.large && !(h && d.id === 'pret-pro')).reduce((a, d) => a + d.payment, 0);
  const life = p.largeLifestyle ?? 0;
  const balance = plan.personal + placed - life - credits;
  const phase = PHASES[s.economy.phase];
  const sell = (what: LargeAssetKind, id: string) => {
    const q = largeAssetQuote(s, p, what, id);
    if (q && confirm(`Revendre « ${q.name} » pour ${fmt(q.price)} ? La rente baisse de ${fmt(q.flow)} par mois.`)) act({ type: 'large_sell', what, id });
  };
  const outside = sciOutside(s, p);
  const partners = s.players.flatMap((q) => (q.sciStakes ?? []).filter((st) => st.owner === p.id).map((st) => ({ q, st })));

  return (
    <div class="card col">
      <div class="row"><h3>Organigramme et flux du mois</h3><span class="spacer" /><span class="pill eco" title={phase.text}>{phase.icon} {phase.label} · entreprises revendues à {pc(PHASE_VALUE[s.economy.phase] * RESALE)} de leur prix</span></div>

      <div class="org-node me">
        <div class="row nowrap"><span class="org-title">👤 {p.name}</span><span class="spacer" /><b class={`num ${p.cash < 0 ? 'bad' : ''}`}>{fmt(p.cash)}</b></div>
        <div class="org-lines small">
          {h && <Line label="Salaire net" v={plan.salaryGross - plan.salaryTax} />}
          {h && <Line label="Dividendes nets" v={plan.divGross - plan.divTax} />}
          {sci && <Line label="Versés par la SCI" v={plan.payoutGross - plan.payoutTax} />}
          {plan.other !== 0 && <Line label="Autres revenus" v={plan.other} />}
          {placed > 0 && <Line label="Placements (bourse, livret)" v={placed} />}
          <Line label="Train de vie" v={-life} />
          {credits > 0 && <Line label="Crédits personnels" v={-credits} />}
          <div class="org-total"><span>Solde personnel</span><b class={`num ${balance < 0 ? 'bad' : 'good'}`}>{month(balance)}</b></div>
        </div>
        <p class="tiny">Rente totale {month(p.largeIncome)} · impôts {month(-plan.taxes)}{structNet(p) > 0 ? ` · disponible dans vos sociétés : ${fmt(structNet(p))} après impôt` : ''}</p>
      </div>

      <div class="org-branches">
        <div class="org-branch">
          {h && <div class="org-flow">↑ {fmt(plan.salaryGross - plan.salaryTax + plan.divGross - plan.divTax)}/mois</div>}
          <div class="org-node">
            <div class="row nowrap"><span class="org-title">🏛️ Holding</span><span class="spacer" /><b class="num">{h ? fmt(h.cash) : '—'}</b></div>
            {h ? (
              <div class="org-lines small">
                <Line label="Bénéfices des entreprises" v={plan.holdingIn} />
                {plan.pro > 0 && <Line label="Prêt professionnel" v={-plan.pro} />}
                <Line label={`Mis en réserve (IS ${pc(STRUCT_TAX.reserve)})`} v={plan.reserve} />
                {h.cca > 0 && <p class="tiny">Dont {fmt(h.cca)} de compte courant : vous les reprenez sans impôt.</p>}
              </div>
            ) : <p class="tiny">Elle sera créée à votre premier achat d'entreprise ou de parts.</p>}
            <ul class="org-assets">
              {holdingAssets(s, p).map((a) => {
                const q = largeAssetQuote(s, p, a.what, a.id);
                return (
                  <li>
                    <span class="ellipsis" title={`${a.name} · payé ${fmt(a.cost)}`}>{a.icon} {a.name}{a.share && a.share < 1 ? ` (${pc(a.share)})` : ''}</span>
                    <span class="num good">{month(a.flow)}</span>
                    {live && q && <button class="sm" onClick={() => sell(a.what, a.id)} title="Le prix va dans la trésorerie de la holding">Vendre {fmt(q.price)}</button>}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {sci && (
          <div class="org-branch">
            <div class="org-flow">↑ {fmt(plan.payoutGross - plan.payoutTax)}/mois</div>
            <div class="org-node">
              <div class="row nowrap"><span class="org-title">🏠 SCI à l'{sci.regime === 'is' ? 'IS' : 'IR'}</span><span class="spacer" /><b class="num">{fmt(sci.cash)}</b></div>
              <div class="org-lines small">
                <Line label={`Loyers nets${outside > 0 ? ` (votre part : ${pc(1 - outside)})` : ''}`} v={plan.sciIn} />
                <Line label="Impôt sur les loyers" v={-plan.sciTax} />
                {plan.sciKept > 0 && <Line label="Gardé dans la SCI" v={plan.sciKept} />}
              </div>
              <ul class="org-assets">
                {p.properties.map((pr) => {
                  const q = largeAssetQuote(s, p, 'property', pr.id);
                  return (
                    <li>
                      <span class="ellipsis" title={`Valeur ${fmt(propertyValue(pr, s.economy.reIndex))}${pr.loanBalance > 0 ? `, crédit ${fmt(pr.loanBalance)}` : ''}`}>🏠 {pr.name}</span>
                      <span class="num good">{month(propFlow(pr))}</span>
                      {live && q && <button class="sm" disabled={q.price < 0 && p.cash + sci.cash < -q.price} onClick={() => sell('property', pr.id)}>Vendre {fmt(q.price)}</button>}
                    </li>
                  );
                })}
                {p.properties.length === 0 && <li class="tiny">Plus aucun bien.</li>}
              </ul>
              {(partners.length > 0 || sci.ext > 0) && (
                <p class="tiny">Associés : {[...partners.map(({ q, st }) => `${q.name} ${pc(st.share)}`), ...(sci.ext > 0 ? [`investisseurs ${pc(sci.ext)}`] : [])].join(', ')}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const Line = ({ label, v }: { label: string; v: number }) => (
  <div class="org-line"><span>{label}</span><b class={`num ${v < 0 ? 'bad' : v > 0 ? 'good' : ''}`}>{month(Math.round(v))}</b></div>
);

/** Choix de la rémunération : salaire, dividendes, réserve. */
function Pay({ s, p, act }: { s: GameState; p: Player; act: Act }) {
  const h = p.holdingCo!;
  const [sal, setSal] = useState(h.salary);
  const [div, setDiv] = useState(h.dividends);
  const reserve = 100 - sal - div;
  const sim = { ...p, holdingCo: { ...h, salary: sal, dividends: div } };
  const plan = payPlan(s, sim);
  const changed = sal !== h.salary || div !== h.dividends;
  const setS = (v: number) => { setSal(v); if (v + div > 100) setDiv(100 - v); };
  const setD = (v: number) => { setDiv(v); if (sal + v > 100) setSal(100 - v); };
  return (
    <div class="card col">
      <h3>💶 Ma rémunération</h3>
      <p class="tiny">Chaque mois, la holding partage son bénéfice ({fmt(Math.max(0, plan.profit))}) entre ce qu'elle vous verse et ce qu'elle garde pour réinvestir.</p>
      <label class="slider"><span>💼 Salaire <b>{sal} %</b></span><input type="range" min={0} max={100} step={5} value={sal} onInput={(e) => setS(+(e.target as HTMLInputElement).value)} /></label>
      <label class="slider"><span>💶 Dividendes <b>{div} %</b></span><input type="range" min={0} max={100} step={5} value={div} onInput={(e) => setD(+(e.target as HTMLInputElement).value)} /></label>
      <div class="pay-grid small">
        <span />
        <b>Versé</b><b>Impôt</b><b>Net</b>
        <span>💼 Salaire</span><span class="num">{fmt(plan.salaryGross)}</span><span class="num bad">{pc(STRUCT_TAX.salary)}</span><b class="num">{fmt(plan.salaryGross - plan.salaryTax)}</b>
        <span>💶 Dividendes</span><span class="num">{fmt(plan.divGross)}</span><span class="num bad">{pc(STRUCT_TAX.dividends)}</span><b class="num">{fmt(plan.divGross - plan.divTax)}</b>
        <span>🏦 Réserve ({reserve} %)</span><span class="num">{fmt(plan.reserve + plan.reserveTax)}</span><span class="num bad">{pc(STRUCT_TAX.reserve)}</span><b class="num">{fmt(plan.reserve)}</b>
      </div>
      <ul class="tiny tips">
        <li><b>Salaire</b> : le plus taxé, mais la banque le compte. Capacité d'emprunt : <b>{pc(proRatio(sim))}</b> de votre rente.</li>
        <li><b>Dividendes</b> : moins taxés, pour vivre et financer votre projet de vie.</li>
        <li><b>Réserve</b> : presque pas d'impôt, mais l'argent reste dans la holding pour racheter des entreprises ou des parts.</li>
      </ul>
      <div class="row"><span class="small">Vous toucherez <b class="num">{month(plan.personal)}</b> au total.</span><span class="spacer" />
        <button class="primary" disabled={!changed} onClick={() => act({ type: 'holding_mix', salary: sal, dividends: div })}>Appliquer</button></div>
    </div>
  );
}

/** Se verser de l'argent des sociétés, ou leur en apporter. */
function Treasury({ p, act }: { p: Player; act: Act }) {
  const [amt, setAmt] = useState<Record<string, number>>({ holding: 10000, sci: 5000 });
  const rows = (['holding', 'sci'] as const).filter((k) => (k === 'holding' ? p.holdingCo : p.sci));
  if (!rows.length) return null;
  return (
    <div class="card col">
      <h3>🔁 Trésorerie</h3>
      <p class="tiny">Ce que vous avez apporté (compte courant d'associé) revient sans impôt ; au-delà, c'est un dividende. À découvert, vos sociétés vous renflouent automatiquement avant toute vente forcée.</p>
      {rows.map((k) => {
        const st = (k === 'holding' ? p.holdingCo : p.sci)!;
        const a = Math.max(0, Math.round(amt[k] || 0));
        const free = Math.min(st.cca, a);
        const net = Math.round(free + (a - free) * (1 - drawRate(p, k)));
        return (
          <div class="row small">
            <span class="grow">{k === 'holding' ? '🏛️ Holding' : '🏠 SCI'} : <b class="num">{fmt(st.cash)}</b>{st.cca > 0 ? <span class="tiny"> (compte courant {fmt(st.cca)})</span> : null}</span>
            <input class="w-num" type="number" min={0} step={1000} value={amt[k]} onInput={(e) => setAmt({ ...amt, [k]: +(e.target as HTMLInputElement).value })} />
            <button class="sm" disabled={a <= 0 || a > st.cash} onClick={() => act({ type: 'struct_cash', from: k, amount: a })} title={`Vous recevrez ${fmt(net)}`}>Me verser ({fmt(net)} nets)</button>
            <button class="sm" disabled={a <= 0 || a > p.cash} onClick={() => act({ type: 'struct_cash', from: k, amount: -a })}>Apporter</button>
          </div>
        );
      })}
      <span class="tiny">Votre trésorerie : {fmt(p.cash)}.</span>
    </div>
  );
}

/** Gestion de la SCI : régime fiscal, versements, ouverture aux autres joueurs, crédits. */
function SciPanel({ s, p, act }: { s: GameState; p: Player; act: Act }) {
  const sci = p.sci!;
  const [payout, setPayout] = useState(sci.payout);
  const outside = sciOutside(s, p);
  const value = sciNetValue(s, p);
  return (
    <div class="card col">
      <h3>🏠 Gestion de la SCI</h3>
      <div class="facts">
        <div><span>Valeur nette des biens</span><b>{fmt(value)}</b></div>
        <div><span>Loyers nets (100 %)</span><b>{month(sciGross(p))}</b></div>
        <div><span>Vos parts</span><b>{pc(1 - outside)}</b></div>
      </div>
      <div class="col tight">
        <b class="small">Régime fiscal : SCI à l'{sci.regime === 'is' ? 'IS' : 'IR'}</b>
        <ul class="tiny tips">
          <li><b>IR</b> : loyers imposés à {pc(STRUCT_TAX.sciIr)}, versés ou non ; plus-value à la revente {pc(STRUCT_TAX.pvIr)}. Simple et sûr.</li>
          <li><b>IS</b> : l'amortissement réduit l'impôt sur les loyers à {pc(STRUCT_TAX.sciIs)}, mais ce qu'on se verse est taxé à {pc(STRUCT_TAX.sciIsPayout)} et la plus-value à {pc(STRUCT_TAX.pvIs)}. Idéal pour garder et réinvestir.</li>
        </ul>
        {sci.regime === 'ir' && <div><button class="sm" onClick={() => { if (confirm('Opter pour l\'impôt sur les sociétés ? Ce choix est irrévocable.')) act({ type: 'sci_config', regime: 'is' }); }}>Opter pour l'IS (irrévocable)</button></div>}
      </div>
      <label class="slider"><span>Part des loyers versée <b>{payout} %</b></span><input type="range" min={0} max={100} step={10} value={payout} onInput={(e) => setPayout(+(e.target as HTMLInputElement).value)} /></label>
      <div class="row"><span class="tiny grow">Le reste s'accumule dans la SCI : de quoi solder un crédit, ce qui augmente vos loyers nets.</span>
        <button class="sm" disabled={payout === sci.payout} onClick={() => act({ type: 'sci_config', payout })}>Appliquer</button></div>
      <div class="row small">
        <span class="grow">Parts ouvertes aux autres joueurs <span class="tiny">(ils achètent à la valeur nette, vous encaissez le prix)</span></span>
        <select value={sci.forSale} onChange={(e) => act({ type: 'sci_config', forSale: +(e.target as HTMLSelectElement).value })}>
          {[0, 10, 25, SCI_MAX_OPEN].map((v) => <option value={v} disabled={v / 100 < outside - 1e-9}>{v === 0 ? 'Fermée' : `${v} %`}</option>)}
        </select>
      </div>
      {p.properties.some((pr) => pr.loanBalance > 0) && <b class="small">Solder un crédit (pénalités de 3 %)</b>}
      {p.properties.filter((pr) => pr.loanBalance > 0).map((pr) => {
        const cost = Math.round(pr.loanBalance * 1.03);
        return (
          <div class="row small">
            <span class="grow">{pr.name} : {fmt(pr.loanBalance)} restants, <span class="good">+{fmt(pr.loanPayment)}/mois</span> une fois soldé</span>
            <button class="sm" disabled={sci.cash + p.cash < cost} onClick={() => act({ type: 'sci_repay', propertyId: pr.id })}>Solder {fmt(cost)}</button>
          </div>
        );
      })}
    </div>
  );
}

/** Investir dans la SCI d'un autre joueur, via la holding. */
function Invest({ s, p, act }: { s: GameState; p: Player; act: Act }) {
  const open = s.players.filter((o) => o.id !== p.id && o.ring === 'large' && o.sci && o.sci.forSale > 0 && o.properties.length);
  const avail = Math.max(0, p.cash) + Math.max(0, p.holdingCo?.cash ?? 0);
  return (
    <div class="card col">
      <h3>🔑 Investir dans la SCI d'un autre joueur</h3>
      <p class="tiny">Votre holding achète des parts : vous touchez votre part des loyers chaque mois, et de la revente si un bien est vendu. Droits d'enregistrement : {pc(STRUCT_TAX.cession)}.</p>
      {open.length === 0 && <p class="small muted">Aucun joueur n'ouvre sa SCI pour l'instant.</p>}
      {open.map((o) => {
        const left = Math.max(0, o.sci!.forSale / 100 - sciOutside(s, o));
        const mine = (p.sciStakes ?? []).find((x) => x.owner === o.id);
        return (
          <div class="col tight sci-offer">
            <div class="row small"><b>{o.name}</b><span class="tiny">{o.properties.length} bien{o.properties.length > 1 ? 's' : ''} · valeur nette {fmt(sciNetValue(s, o))} · loyers {month(sciGross(o))}{mine ? ` · vous avez ${pc(mine.share)}` : ''}</span></div>
            <div class="row">
              {SCI_STEPS.map((sh) => {
                const price = stakePrice(s, o, sh);
                const total = Math.round(price * (1 + STRUCT_TAX.cession));
                const yld = price > 0 ? (sciGross(o) * sh * 12) / total : 0;
                return <button class="sm" disabled={sh > left + 1e-9 || price <= 0 || avail < total} onClick={() => act({ type: 'sci_buy', owner: o.id, share: sh })}>{pc(sh)} pour {fmt(total)} · +{fmt(Math.round(sciGross(o) * sh))}/mois ({pc(yld)}/an)</button>;
              })}
              <span class="tiny">Encore {pc(left)} disponibles</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Prêt professionnel, souscrit et remboursé par la holding. */
function ProLoan({ p, act }: { p: Player; act: Act }) {
  const [amount, setAmount] = useState(20000);
  const amt = Math.round(amount / 1000) * 1000;
  const debt = p.debts.find((d) => d.id === 'pret-pro');
  const newPay = payment((debt?.balance ?? 0) + amt, PRO_RATE, PRO_MONTHS) - (debt?.payment ?? 0);
  const funds = p.cash + (p.holdingCo?.cash ?? 0);
  return (
    <div class="card col">
      <h3>🏦 Prêt professionnel de la holding</h3>
      <p class="tiny">6 % sur 7 ans, versé à la holding et remboursé par ses bénéfices (un rachat à crédit, comme un LBO). Les mensualités du Grand Large doivent rester sous <b>{pc(proRatio(p))}</b> de votre rente (plus de salaire, plus de capacité) : encore <b>{fmt(proCapacity(p))}</b> par mois possibles. Elles sont déduites de votre progression.</p>
      <div class="row">
        <input class="w-num" type="number" step={1000} min={1000} value={amount} onInput={(e) => setAmount(+(e.target as HTMLInputElement).value)} />
        <button disabled={amt <= 0 || newPay > proCapacity(p)} onClick={() => act({ type: 'borrow', amount })}>Emprunter</button>
        <span class="tiny">+{fmt(newPay)}/mois</span>
      </div>
      {p.debts.filter((d) => d.large).map((d) => {
        const own = d.id === 'pret-pro' ? funds : p.cash;
        return (
          <div class="row small">
            <span>{d.label} : {fmt(d.balance)} restants, {fmt(d.payment)}/mois</span>
            <span class="spacer" />
            <button class="sm" disabled={own < Math.min(10000, d.balance)} onClick={() => act({ type: 'repay', debtId: d.id, amount: Math.min(10000, d.balance) })}>−10 000 €</button>
            <button class="sm" disabled={own < d.balance} onClick={() => act({ type: 'repay', debtId: d.id, amount: d.balance })}>Tout</button>
          </div>
        );
      })}
    </div>
  );
}
