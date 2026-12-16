// Tableau de bord du portefeuille (onglet Bourse) : valeur, plus-values latente et totale, répartition, face au marché.

import type { GameState, Player } from '../engine/types';
import { instrument, listed } from '../engine/data/instruments';
import { computeSheet, fmt } from '../engine/finance';
import { quoteHoldingSale, turnLabel } from '../engine/game';
import { priceSeries } from './StockCharts';

const pct = (x: number, digits = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: digits })} %`;
const signedEur = (x: number) => `${x >= 0 ? '+' : ''}${fmt(x)}`;
const tone = (x: number) => (x >= 0 ? 'good' : 'bad');

const BUCKETS = [
  { id: 'pea', label: 'PEA', color: 'var(--s1)' },
  { id: 'cto', label: 'Compte-titres', color: 'var(--s5)' },
  { id: 'refuge', label: 'Refuges', color: 'var(--s9)' },
  { id: 'scpi', label: 'SCPI', color: 'var(--s7)' },
] as const;

function bucketOf(sym: string): (typeof BUCKETS)[number]['id'] {
  if (sym === 'SCPI') return 'scpi';
  if (sym === 'OR' || sym === 'OBLIG') return 'refuge';
  return instrument(sym).pea ? 'pea' : 'cto';
}

/** Moyenne des titres cotés (même poids pour chacun) entre le mois `since` et maintenant. */
function marketSince(s: GameState, since: number): number | null {
  const pts = priceSeries(s);
  const from = pts.find((p) => p.m >= since);
  const now = s.economy.prices;
  if (!from) return null;
  const perfs = listed(now).map((i) => i.symbol).filter((k) => from.prices[k]).map((k) => now[k] / from.prices[k] - 1);
  return perfs.length ? perfs.reduce((a, b) => a + b, 0) / perfs.length : null;
}

export function PortfolioDashboard({ s, p }: { s: GameState; p: Player | undefined }) {
  if (!p) return null;
  const L = p.market;
  const partial = L ? !!L.partial : p.holdings.length > 0; // ancienne sauvegarde : registre pas encore ouvert
  const prices = s.economy.prices;
  const rows = p.holdings.map((h) => {
    const price = prices[h.symbol] ?? 0;
    return { sym: h.symbol, value: h.qty * price, cost: h.qty * h.avgPrice, perf: h.avgPrice ? price / h.avgPrice - 1 : 0 };
  });
  const value = rows.reduce((a, r) => a + r.value, 0);
  const cost = rows.reduce((a, r) => a + r.cost, 0);

  if (!rows.length && !L?.bought) {
    return (
      <div class="card pf">
        <h3>Mon portefeuille</h3>
        <p class="small muted">Aucun titre pour l'instant. Vos plus-values, vos dividendes et votre performance face au marché s'afficheront ici dès votre premier achat.</p>
      </div>
    );
  }

  const latent = value - cost;
  const bought = L?.bought ?? cost;
  const realized = L?.realized ?? 0;
  const dividends = L?.dividends ?? 0;
  const total = value + (L?.sold ?? 0) + dividends - bought;
  const sale = p.holdings.reduce((a, h) => { const q = quoteHoldingSale(s, p, h.symbol, h.qty); return { net: a.net + q.net, tax: a.tax + q.tax }; }, { net: 0, tax: 0 });
  const market = L?.since != null ? marketSince(s, L.since) : null;
  const totalPct = bought > 0 ? total / bought : 0;
  const worth = computeSheet(p, s).netWorth;
  const byBucket = BUCKETS.map((b) => ({ ...b, value: rows.filter((r) => bucketOf(r.sym) === b.id).reduce((a, r) => a + r.value, 0) })).filter((b) => b.value > 0);
  const sorted = [...rows].sort((a, b) => b.perf - a.perf);
  const best = sorted[0], worst = sorted[sorted.length - 1];

  return (
    <div class="card pf">
      <div class="row">
        <h3 class="spacer">Mon portefeuille</h3>
        {L?.since != null && <span class="tiny">{partial ? 'Suivi depuis' : 'Premier achat'} : {turnLabel(L.since)}</span>}
      </div>
      <div class="pf-tiles">
        <div class="pf-tile">
          <span class="tiny">Valeur actuelle</span>
          <b class="num pf-big">{fmt(value)}</b>
          <span class="tiny">{rows.length} ligne{rows.length > 1 ? 's' : ''}{worth > 0 && value > 0 ? ` · ${Math.round(value / worth * 100)} % du patrimoine` : ''}</span>
        </div>
        <div class="pf-tile">
          <span class="tiny" title="Écart entre la valeur actuelle des titres détenus et leur prix d'achat moyen, avant impôt.">Plus-value latente</span>
          <b class={`num pf-big ${tone(latent)}`}>{cost > 0 ? pct(latent / cost) : '—'}</b>
          <span class={`tiny num ${tone(latent)}`}>{signedEur(latent)}</span>
        </div>
        <div class="pf-tile">
          <span class="tiny" title="Tout ce que la bourse vous a rapporté : plus-value latente, plus-values déjà encaissées et dividendes, moins les frais. Rapporté à tout l'argent placé depuis le début.">Plus-value totale</span>
          <b class={`num pf-big ${tone(total)}`}>{bought > 0 ? pct(totalPct) : '—'}</b>
          <span class={`tiny num ${tone(total)}`}>{signedEur(total)}</span>
          <span class="tiny">sur {fmt(bought)} placés</span>
        </div>
        <div class="pf-tile">
          <span class="tiny" title="Moyenne de tous les titres cotés, chacun avec le même poids, depuis votre premier achat.">Le marché sur la période</span>
          <b class={`num pf-big ${market == null ? '' : tone(market)}`}>{market == null ? '—' : pct(market)}</b>
          <span class="tiny">{market == null ? 'pas encore de recul' : totalPct >= market ? `vous faites mieux de ${Math.abs(Math.round((totalPct - market) * 100))} pts` : `vous faites moins bien de ${Math.abs(Math.round((totalPct - market) * 100))} pts`}</span>
        </div>
      </div>

      <div class="pf-details small">
        <span>Plus-values encaissées : <b class={`num ${tone(realized)}`}>{signedEur(realized)}</b></span>
        <span>Dividendes : <b class="num good">+{fmt(dividends)}</b></span>
        <span>Frais : <b class="num">{fmt(L?.fees ?? 0)}</b></span>
        {(L?.taxes ?? 0) > 0 && <span>Impôt payé : <b class="num">{fmt(L!.taxes)}</b></span>}
      </div>

      {rows.length > 0 && (
        <>
          <p class="small pf-line">Si vous vendiez tout : <b class="num">{fmt(sale.net)}</b> net{sale.tax > 0 ? `, après ${fmt(sale.tax)} d'impôt` : ''}.</p>
          <div class="pf-bar" role="img" aria-label={byBucket.map((b) => `${b.label} ${Math.round(b.value / value * 100)} %`).join(', ')}>
            {byBucket.map((b) => <span style={{ width: `${b.value / value * 100}%`, background: b.color }} />)}
          </div>
          <div class="tiny pf-keys">
            {byBucket.map((b) => <span class="baro-key"><span class="key-swatch" style={{ background: b.color }} /> {b.label} {Math.round(b.value / value * 100)} %</span>)}
          </div>
          {rows.length > 1 && (
            <p class="small pf-line">
              Meilleure ligne : <b>{instrument(best.sym).name}</b> <span class={`num ${tone(best.perf)}`}>{pct(best.perf, 0)}</span>
              {' · '}Moins bonne : <b>{instrument(worst.sym).name}</b> <span class={`num ${tone(worst.perf)}`}>{pct(worst.perf, 0)}</span>
            </p>
          )}
        </>
      )}
      {partial && <p class="tiny">Partie commencée avant ce tableau de bord : les titres déjà détenus comptent à leur prix moyen, sans les ventes ni les dividendes d'avant.</p>}
    </div>
  );
}
