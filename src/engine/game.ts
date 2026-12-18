// Moteur de « L'Échappée » : fonction pure applyAction(état, joueur, action) → nouvel état.
// Seul le navigateur de l'hôte l'exécute ; les invités reçoivent l'état résultant.

import type { Action, ApportChoice, Debt, GameState, MarketLedger, Player, Property, Settings } from './types';
import { die, next, shuffle, pick } from './rng';
import { initEconomy, stepEconomy, PHASES, basePrice, scare, marketSession, explainRound, shockStock, shockMarket, shockRate, shockFactor } from './economy';
import { PROFESSIONS, professionById } from './data/professions';
import { MANEGE, LARGE, DREAMS, LARGE_SMALL } from './data/board';
import type { LargeBusiness, LargeDreamCell } from './data/board';
import { DEALS, MARKET, IMPREVUS, VIE, dealById, marketById, imprevuById, choiceById } from './data/cards';
import type { DealCard, Effect } from './data/cards';
import { instrument } from './data/instruments';
import { WORKS, canRenovate, worksQuote, rollDpe } from './renovation';
import {
  CASINO_COST, CASINO_SHARE, BET_MIN, BET_MAX, MINES_MIN, MINES_MAX, MINES_CELLS, minesMult, minesDone, minesReveal, minesFinish, spinRoulette, rouletteMult, validRouletteBet,
  bjDeal, bjAdvance, bjHit, bjStand, bjDouble, bjSplit, bjSettle, bjBotMove, canDouble, canSplit,
} from './casino';
import type { RouletteBet } from './casino';
import { spinDragon, spinBonanza, spinMega, cents, BZ_BUY, POTS, POT_SEED, POT_RATE, POT_LABEL, type Pot } from './machines';
import {
  STRUCT_TAX, SCI_MAX_OPEN, SCI_STEPS, investable, valueFactor, proRatio, newHolding, newSci, propFlow, companyFlow, hasHoldingAssets,
  sciGross, sciOutside, stakePrice, sciPropertyQuote, payPlan, drawRate, structNet,
} from './structures';
import {
  computeSheet, debtRatio, isFree, payment, propertyValue, fmt, round,
  INSURANCE_COST, NOTAIRE, PV_IMMO, PFU, PS, LIVRET_CAP, HCSF_MAX, HCSF_DEROGATION, CONSO_RATE, CONSO_MONTHS,
} from './finance';

export const COLORS = ['#e63946', '#2a9d8f', '#e9c46a', '#6a4c93'];
export const DEFAULT_SETTINGS: Settings = { maxMonths: 40, turnSeconds: 60, largeGoal: 25000, sprint: 12, largeCapital: 50 };

/** Coups durs du Grand Large, en mois de rente de départ : redressement fiscal, dommages et intérêts, prestation compensatoire. */
export const LARGE_HITS = { controle: 8, proces: 12, divorce: 20 } as const;
/** Capital levé à une nouvelle sortie du Manège, en mois de rente : les investisseurs sont plus prudents. */
export const RELAUNCH_CAPITAL = 12;
/** Une entreprise vendue en urgence part avec cette décote. */
export const FIRE_SALE = 0.5;
/** Revente volontaire d'un bien du Manège depuis le Grand Large : frais d'agence et de notaire. */
export const PROPERTY_SALE_FEES = 0.07;
/** Vente forcée d'un bien immobilier (fin de tour à découvert) : 80 % de sa valeur. */
export const PROPERTY_FIRE_SALE = 0.8;
/** Parts qu'on peut prendre dans une entreprise du Grand Large. */
export const LARGE_SHARES = [0.25, 0.5, 1] as const;
/** Prêt professionnel du Grand Large (souscrit par la holding) : taux et durée. Plafond des mensualités : `proRatio`. */
export const PRO_RATE = 0.06;
export const PRO_MONTHS = 84;
/** Part d'une case du Grand Large détenue par son propriétaire. */
export const shareOf = (s: GameState, i: number) => s.largeShares?.[i] ?? 1;
/** Une entreprise du Grand Large déjà possédée se rachète (OPA) à ce prix, payé à son propriétaire. */
export const opaPrice = (cell: LargeBusiness, share = 1) => round(Math.max(cell.cost, cell.cashflow * 20) * 1.5 * share);
/** Mensualités des crédits contractés sur le Grand Large. */
export const largeDebtPayment = (p: Player) => p.debts.filter((d) => d.large).reduce((a, d) => a + d.payment, 0);
/** Progression vers l'objectif du Grand Large : rente gagnée, moins les mensualités des crédits du Grand Large. */
export const largeProgress = (p: Player) => p.largeIncome - p.largeStartIncome - largeDebtPayment(p);
/** Mensualité maximale qu'un joueur du Grand Large peut encore emprunter (plafond relevé par la part de salaire). */
export const proCapacity = (p: Player) => Math.max(0, round(p.largeIncome * proRatio(p) - largeDebtPayment(p)));
/** Dernier tour de la partie (avancé par le sprint final). */
export const lastMonth = (s: GameState) => s.endMonth ?? s.settings.maxMonths;

class GameError extends Error {}
const fail = (msg: string): never => { throw new GameError(msg); };

// ---------------------------------------------------------------- utilitaires

export const playerById = (s: GameState, id: string) => s.players.find((p) => p.id === id);
export const currentPlayer = (s: GameState) => playerById(s, s.order[s.current])!;

function log(s: GameState, t: string, p?: string, tone?: 'good' | 'bad' | 'info') {
  s.log.push({ m: s.month, t, p, tone });
  if (s.log.length > 250) s.log.splice(0, s.log.length - 250);
}

function toast(s: GameState, title: string, text: string, who?: string) {
  s.toast = { id: (s.toast?.id ?? 0) + 1, title, text, who };
}

function draw(s: GameState, key: 'small' | 'big' | 'market' | 'imprevu' | 'vie'): string {
  if (!s.decks[key] || s.decks[key].length === 0) s.decks[key] = buildDeck(s, key);
  return s.decks[key].pop()!;
}

function buildDeck(s: GameState, key: string): string[] {
  let ids: string[] = [];
  if (key === 'small' || key === 'big') {
    for (const d of DEALS.filter((d) => d.size === key)) for (let i = 0; i < (d.copies ?? 1); i++) ids.push(d.id);
  } else if (key === 'market') ids = MARKET.map((m) => m.id);
  else if (key === 'imprevu') ids = IMPREVUS.map((m) => m.id);
  else ids = VIE.map((m) => m.id);
  return shuffle(s, ids);
}

const active = (s: GameState) => s.players.filter((p) => !p.eliminated);

function bumpStat(p: Player, label: string, value: number) {
  if (value > p.stats.bestDealValue) { p.stats.bestDealValue = value; p.stats.bestDeal = label; }
  if (value < p.stats.worstHitValue) { p.stats.worstHitValue = value; p.stats.worstHit = label; }
}

// ---------------------------------------------------------------- création

export function createGame(hostId: string, seed: number): GameState {
  const s: GameState = {
    v: 1, phase: 'lobby', hostId, settings: { ...DEFAULT_SETTINGS }, rng: seed | 0, players: [], order: [], current: 0, month: 0,
    pending: { kind: 'roll' }, lastRoll: [], decks: {}, economy: null as never, largeOwners: {}, dreamMarks: {}, offers: [],
    log: [], history: [], winner: null, winReason: '', deadline: 0, seq: 0, toast: null,
  };
  s.economy = initEconomy(s);
  return s;
}

function newPlayer(id: string, name: string, color: string, isBot: boolean): Player {
  return {
    id, name, color, isBot, connected: true, professionId: '', ring: 'manege', pos: 0, cash: 0, salary: 0, otherIncome: 0,
    housingRent: 0, lifeCost: 0, extraCost: 0, childCost: 0, children: 0, insurance: false, debts: [], properties: [], holdings: [],
    livretA: 0, businesses: [], loansGiven: [], unemployedTurns: 0, skipTurns: 0, charityTurns: 0, largeDice: 2, taxCredit: 0,
    dreamId: null, dreamBought: false, largeStartIncome: 0, largeIncome: 0, eliminated: false, monthsPlayed: 0,
    stats: { bestDeal: '', bestDealValue: 0, worstHit: '', worstHitValue: 0 },
  };
}

function setupProfession(p: Player, profId: string) {
  const pr = professionById(profId);
  p.professionId = pr.id;
  p.salary = pr.salary;
  p.cash = pr.savings;
  p.lifeCost = pr.lifeCost;
  p.childCost = pr.childCost;
  p.debts = [];
  if (pr.housing.type === 'loyer') p.housingRent = pr.housing.rent;
  else {
    p.homeValue = pr.housing.value;
    p.debts.push({ id: 'rp', label: 'Crédit de la résidence principale', kind: 'immo_rp', balance: pr.housing.balance, payment: pr.housing.payment, annualRate: 0.018 });
  }
  if (pr.student) p.debts.push({ id: 'etu', label: 'Prêt étudiant', kind: 'etudiant', balance: pr.student.balance, payment: pr.student.payment, annualRate: 0.015 });
  if (pr.car) p.debts.push({ id: 'auto', label: 'Crédit auto', kind: 'auto', balance: pr.car.balance, payment: pr.car.payment, annualRate: 0.05 });
  if (pr.conso) p.debts.push({ id: 'conso0', label: 'Crédits à la consommation', kind: 'conso', balance: pr.conso.balance, payment: pr.conso.payment, annualRate: 0.07 });
}

// ---------------------------------------------------------------- API publique

export interface Result { state: GameState; error?: string }

export function applyAction(state: GameState, actorId: string, action: Action): Result {
  const s: GameState = structuredClone(state);
  try {
    dispatch(s, action.type === 'join' ? actorId : seatOf(s, actorId), action);
    s.seq++;
    return { state: s };
  } catch (e) {
    if (e instanceof GameError) return { state, error: e.message };
    throw e;
  }
}

/** Place occupée par cet appareil : son propre identifiant, ou la place de robot qu'il a reprise. */
export function seatOf(s: GameState, pid: string): string {
  return s.seats?.[pid] ?? pid;
}

/** Joueurs dont le jeu attend une décision. */
export function waitingFor(s: GameState): string[] {
  if (s.phase !== 'playing') return [];
  const pd = s.pending;
  if (pd.kind === 'auction') return pd.bidders.filter((b) => !(b in pd.bids));
  if (pd.kind === 'market') return pd.waiting.slice();
  if (pd.kind === 'deal') return [pd.buyer];
  return [s.order[s.current]];
}

/** État envoyé aux invités : sans les pioches ni la graine du hasard. */
export function publicView(s: GameState): GameState {
  const v: GameState = { ...s, rng: 0, decks: {} };
  // Enchères sous pli fermé : on sait qui a répondu, pas combien.
  if (s.pending.kind === 'auction') v.pending = { ...s.pending, bids: Object.fromEntries(Object.keys(s.pending.bids).map((k) => [k, null])) };
  return v;
}

// ---------------------------------------------------------------- aiguillage

function dispatch(s: GameState, actorId: string, a: Action) {
  if (a.type === 'join') return join(s, actorId, a);
  if (a.type === 'set_connected') {
    if (actorId !== s.hostId) fail('Réservé à l\'hôte.');
    const p = playerById(s, seatOf(s, a.playerId));
    if (p) p.connected = a.connected;
    return;
  }
  if (s.phase === 'lobby') return lobbyAction(s, actorId, a);
  if (s.phase !== 'playing') fail('La partie est terminée.');
  if (a.type === 'timeout') {
    if (actorId !== s.hostId) fail('Réservé à l\'hôte.');
    if (s.paused) fail('La partie est en pause.');
    for (const pid of waitingFor(s)) {
      const p = playerById(s, pid)!;
      autoPlay(s, pid, p.isBot);
      if (s.phase !== 'playing') return;
    }
    return;
  }
  if (a.type === 'end_game') {
    if (actorId !== s.hostId) fail('Seul l\'hôte peut terminer la partie.');
    return endByTime(s, 'Partie arrêtée par l\'hôte');
  }
  if (a.type === 'admin') return admin(s, actorId, a);
  if (s.paused && a.type !== 'leave') fail('La partie est en pause : attendez que l\'hôte la relance.');
  const p = playerById(s, actorId) ?? fail('Joueur inconnu.');
  if (p.eliminated) fail('Vous êtes éliminé·e : vous pouvez regarder la partie.');
  if (a.type === 'leave') { p.connected = false; return; }
  if (a.type === 'dream') return;
  if (isFreeAction(a)) return freeAction(s, p, a);
  turnAction(s, p, a);
}

// ---------------------------------------------------------------- gestion par l'hôte

function admin(s: GameState, actorId: string, a: Extract<Action, { type: 'admin' }>) {
  if (actorId !== s.hostId) fail('Seul l\'hôte gère la partie.');
  const host = playerById(s, s.hostId)?.name ?? 'L\'hôte';
  switch (a.op) {
    case 'pause':
      if (s.paused) fail('La partie est déjà en pause.');
      s.paused = true;
      s.deadline = 0;
      log(s, `⏸️ ${host} met la partie en pause.`, undefined, 'info');
      return toast(s, 'Partie en pause', `${host} a mis la partie en pause. Le chat reste ouvert.`);
    case 'resume':
      if (!s.paused) fail('La partie n\'est pas en pause.');
      s.paused = false;
      log(s, `▶️ ${host} relance la partie.`, undefined, 'info');
      return toast(s, 'La partie reprend', `${host} a relancé la partie.`);
    case 'turns': {
      const n = Math.round(a.n ?? 0);
      if (!n || Math.abs(n) > 40) fail('Nombre de tours invalide.');
      const target = Math.min(200, lastMonth(s) + n);
      if (target < s.month) fail('La partie ne peut pas finir avant le tour en cours.');
      if (target === lastMonth(s)) fail('Durée maximale atteinte (200 tours).');
      if (s.endMonth !== undefined) s.endMonth = target;
      else s.settings.maxMonths = target;
      log(s, `⏳ ${host} ${n > 0 ? 'ajoute' : 'retire'} ${Math.abs(n)} tour${Math.abs(n) > 1 ? 's' : ''} : la partie s'arrêtera à la fin du tour ${target}.`, undefined, 'info');
      if (target === s.month) toast(s, 'Dernier tour !', `${host} a raccourci la partie : ce tour est le dernier.`);
      else toast(s, n > 0 ? 'Tours ajoutés' : 'Tours retirés', `La partie s'arrêtera à la fin du tour ${target} (encore ${target - s.month} tour${target - s.month > 1 ? 's' : ''} après celui-ci).`);
      return;
    }
    case 'timer': {
      const n = Math.min(600, Math.max(0, Math.round(a.n ?? 0)));
      s.settings.turnSeconds = n;
      log(s, `⏱️ ${host} règle le temps par décision : ${n ? n + ' secondes' : 'illimité'}.`, undefined, 'info');
      return;
    }
    case 'skip': {
      const waiting = waitingFor(s);
      if (!waiting.length) fail('Personne n\'a de décision en attente.');
      log(s, `⏭️ ${host} fait jouer automatiquement ${waiting.map((id) => playerById(s, id)!.name).join(', ')}.`, undefined, 'info');
      for (const pid of waiting) {
        const p = playerById(s, pid)!;
        autoPlay(s, pid, p.isBot);
        if (s.phase !== 'playing') return;
      }
      return;
    }
    case 'bot': {
      const p = playerById(s, a.playerId ?? '') ?? fail('Joueur inconnu.');
      if (p.eliminated) fail(`${p.name} est en faillite.`);
      if (p.isBot && !p.hostBot) fail(`${p.name} est déjà un robot.`);
      if (p.hostBot) {
        p.isBot = false;
        p.hostBot = undefined;
        log(s, `🙋 ${p.name} reprend la main.`, p.id, 'info');
      } else {
        p.isBot = true;
        p.hostBot = true;
        log(s, `🤖 ${host} confie ${p.name} à un robot. Il ou elle reprendra la main en revenant.`, p.id, 'info');
      }
      return;
    }
  }
  fail('Commande inconnue.');
}

const FREE = new Set(['casino', 'trade', 'livret', 'borrow', 'repay', 'toggle_insurance', 'toggle_gli', 'renovate', 'offer_loan', 'answer_offer', 'large_sell',
  'holding_mix', 'struct_cash', 'sci_config', 'sci_repay', 'sci_buy']);
const isFreeAction = (a: Action) => FREE.has(a.type);

// ---------------------------------------------------------------- salon

function join(s: GameState, actorId: string, a: Extract<Action, { type: 'join' }>) {
  if (a.bot) {
    if (actorId !== s.hostId) fail('Seul l\'hôte peut ajouter un robot.');
    if (s.phase !== 'lobby') fail('La partie a commencé.');
    if (s.players.length >= 4) fail('4 joueurs au maximum.');
    let n = 1;
    while (playerById(s, `bot-${n}`)) n++;
    const used = new Set(s.players.map((p) => p.color));
    s.players.push(newPlayer(`bot-${n}`, a.name || `Robot ${n}`, COLORS.find((c) => !used.has(c)) ?? COLORS[0], true));
    return;
  }
  const existing = playerById(s, seatOf(s, actorId));
  if (existing) {
    existing.connected = true;
    if (existing.hostBot && s.phase === 'playing') {
      existing.isBot = false;
      existing.hostBot = undefined;
      log(s, `🙋 ${existing.name} revient et reprend la main.`, existing.id, 'info');
    }
    if (s.phase === 'lobby') { existing.name = clean(a.name) || existing.name; if (a.color) existing.color = a.color; }
    return;
  }
  if (s.phase === 'playing') return takeBotSeat(s, actorId, a);
  if (s.phase !== 'lobby') fail('La partie est terminée.');
  if (s.players.length >= 4) fail('La salle est pleine (4 joueurs).');
  const used = new Set(s.players.map((p) => p.color));
  const color = a.color && !used.has(a.color) ? a.color : COLORS.find((c) => !used.has(c)) ?? COLORS[0];
  s.players.push(newPlayer(actorId, clean(a.name) || 'Joueur', color, false));
  log(s, `${clean(a.name) || 'Un joueur'} rejoint la salle.`);
}

/** Arrivée en cours de partie : le nouveau joueur reprend la place (et la fiche) d'un robot encore en course. */
function takeBotSeat(s: GameState, actorId: string, a: Extract<Action, { type: 'join' }>) {
  const bot = s.players.find((p) => p.isBot && !p.hostBot && !p.eliminated)
    ?? fail('La partie a déjà commencé et aucun robot n\'est libre : seuls les joueurs inscrits avant le lancement peuvent la rejoindre.');
  const was = bot.name;
  bot.isBot = false;
  bot.connected = true;
  bot.name = clean(a.name) || bot.name;
  s.seats = { ...s.seats, [actorId]: bot.id };
  log(s, `${bot.name} arrive en cours de partie et reprend la place de ${was}.`, bot.id);
  toast(s, 'Nouveau joueur', `${bot.name} reprend la place de ${was}, avec sa fiche et ses biens.`, bot.id);
}

const clean = (n: string) => (n ?? '').replace(/[<>]/g, '').trim().slice(0, 18);

function lobbyAction(s: GameState, actorId: string, a: Action) {
  const p = playerById(s, actorId);
  if (a.type === 'leave') { s.players = s.players.filter((x) => x.id !== actorId); return; }
  if (a.type === 'dream') {
    if (!p) fail('Rejoignez d\'abord la salle.');
    if (!DREAMS.some((d) => d.id === a.dreamId)) fail('Projet inconnu.');
    p!.dreamId = a.dreamId;
    return;
  }
  if (a.type === 'settings') {
    if (actorId !== s.hostId) fail('Seul l\'hôte règle la partie.');
    const st = a.settings;
    if (st.maxMonths !== undefined) s.settings.maxMonths = Math.min(120, Math.max(6, Math.round(st.maxMonths)));
    if (st.turnSeconds !== undefined) s.settings.turnSeconds = Math.min(600, Math.max(0, Math.round(st.turnSeconds)));
    if (st.largeGoal !== undefined) s.settings.largeGoal = Math.min(100000, Math.max(5000, Math.round(st.largeGoal)));
    if (st.sprint !== undefined) s.settings.sprint = Math.min(30, Math.max(0, Math.round(st.sprint)));
    if (st.largeCapital !== undefined) s.settings.largeCapital = Math.min(120, Math.max(0, Math.round(st.largeCapital)));
    return;
  }
  if (a.type === 'start') return start(s, actorId);
  fail('La partie n\'a pas commencé.');
}

function start(s: GameState, actorId: string) {
  if (actorId !== s.hostId) fail('Seul l\'hôte lance la partie.');
  if (s.players.length < 2) fail('Il faut au moins 2 joueurs (ajoutez un robot pour tester).');
  const profs = shuffle(s, PROFESSIONS.map((p) => p.id));
  s.players.forEach((p, i) => {
    setupProfession(p, profs[i]);
    if (!p.dreamId) p.dreamId = pick(s, DREAMS).id;
  });
  s.order = shuffle(s, s.players.map((p) => p.id));
  s.decks = {};
  s.phase = 'playing';
  s.month = 1;
  log(s, `La partie commence ! Ordre de jeu : ${s.order.map((id) => playerById(s, id)!.name).join(', ')}.`, undefined, 'info');
  for (const p of s.players) log(s, `${p.name} est ${professionById(p.professionId).name.toLowerCase()} (${fmt(p.salary)} nets par mois).`, p.id);
  snapshot(s);
  beginTurn(s);
}

// ---------------------------------------------------------------- tours et mois

function beginTurn(s: GameState) {
  for (let guard = 0; guard < 20 && s.phase === 'playing'; guard++) {
    const p = currentPlayer(s);
    releaseLocks(s, p.id);
    if (p.eliminated) { advance(s); continue; }
    payday(s, p);
    if (s.phase !== 'playing') return;
    if (p.eliminated) { advance(s); continue; }
    if (p.ring === 'manege') {
      const sh = computeSheet(p, s);
      if (isFree(sh)) enterLarge(s, p, sh.passiveNet);
    } else checkLargeWin(s, p);
    if (s.phase !== 'playing') return;
    if (p.skipTurns > 0) {
      p.skipTurns--;
      log(s, `${p.name} passe son tour.`, p.id);
      advance(s);
      continue;
    }
    s.pending = { kind: 'roll' };
    s.lastRoll = [];
    return;
  }
}

/** Fin de l'exclusivité sur les titres que ce joueur a piochés au tour précédent. */
function releaseLocks(s: GameState, pid: string) {
  if (!s.stockLocks) return;
  for (const [sym, by] of Object.entries(s.stockLocks)) if (by === pid) delete s.stockLocks[sym];
}

function advance(s: GameState) {
  settleLarge(s, currentPlayer(s));
  s.current = (s.current + 1) % s.order.length;
  if (s.current === 0) newMonth(s);
  // Entre deux joueurs, la bourse vit aussi : une petite séance (sans tendance) prend sa part du bruit du trimestre.
  else marketSession(s.economy, s, (MONTHS_PER_TURN * INTRA_SHARE) / (s.order.length - 1));
}

/** Part de la variance des cours d'un tour jouée entre les joueurs plutôt qu'aux trois mois de fin de tour. */
const INTRA_SHARE = 0.25;

function newMonth(s: GameState) {
  s.month++;
  const pm: Record<string, number>[] = [];
  const noise = s.order.length > 1 ? 1 - INTRA_SHARE : 1;
  for (let m = 0; m < MONTHS_PER_TURN; m++) {
    for (const msg of stepEconomy(s.economy, s, noise)) log(s, msg, undefined, 'info');
    if (m < MONTHS_PER_TURN - 1) pm.push({ ...s.economy.prices });
  }
  const why = explainRound(s.economy);
  if (why) log(s, why, undefined, 'info');
  if ((s.month - 1) % 4 === 0) yearEnd(s);
  snapshot(s, pm);
  const alive = active(s);
  if (alive.length === 0) return endGame(s, null, 'Tous les joueurs ont fait faillite.');
  if (alive.length === 1 && s.players.length > 1) return endGame(s, alive[0].id, 'Dernier joueur encore solvable.');
  if (s.month > lastMonth(s)) return endByTime(s);
  const left = lastMonth(s) - s.month;
  if (left === 0) {
    log(s, '⏳ Dernier tour ! La partie s\'arrête à la fin de ce trimestre.', undefined, 'info');
    toast(s, 'Dernier tour !', 'C\'est le dernier trimestre : jouez le tout pour le tout.');
  } else if (left === 2) {
    log(s, '⏳ Plus que 3 tours avant la fin de la partie.', undefined, 'info');
    toast(s, 'Plus que 3 tours', 'La fin approche : le classement se fera sur le ratio de liberté et le Grand Large.');
  }
}

function yearEnd(s: GameState) {
  const infl = s.economy.inflation;
  const irl = Math.min(infl, 0.035);
  log(s, `🗓️ Nouvelle année : inflation de ${(infl * 100).toFixed(1)} %. Les dépenses augmentent, les salaires suivent à 70 %, les loyers sont indexés (IRL, plafonné à 3,5 %).`, undefined, 'info');
  growStartups(s);
  for (const p of active(s)) {
    if (p.ring !== 'manege') {
      if (p.largeLifestyle) p.largeLifestyle = round(p.largeLifestyle * (1 + infl));
      continue;
    }
    p.lifeCost = round(p.lifeCost * (1 + infl));
    p.childCost = round(p.childCost * (1 + infl));
    p.salary = round(p.salary * (1 + infl * 0.7));
    p.housingRent = round(p.housingRent * (1 + irl));
    for (const pr of p.properties) { pr.rent = round(pr.rent * (1 + irl)); pr.charges = round(pr.charges * (1 + infl)); }
    if (p.taxCredit > 0) {
      // Une réduction d'impôt ne rembourse que l'impôt sur le revenu réellement payé.
      const got = Math.min(p.taxCredit, round(computeSheet(p, s).incomeTax));
      if (got > 0) p.cash += got;
      log(s, got > 0
        ? `${p.name} récupère ${fmt(got)} de réduction d'impôt pour ses dons${got < p.taxCredit ? ' (plafonnée à son impôt sur le revenu)' : ''}.`
        : `${p.name} ne paie pas d'impôt sur le revenu : sa réduction d'impôt pour dons est perdue.`, p.id, got > 0 ? 'good' : 'bad');
      p.taxCredit = 0;
    }
  }
}

function snapshot(s: GameState, pm?: Record<string, number>[]) {
  const data: Record<string, { netWorth: number; passive: number; expenses: number; cash: number }> = {};
  for (const p of s.players) {
    const sh = computeSheet(p, s);
    data[p.id] = {
      netWorth: round(sh.netWorth),
      passive: round(p.ring === 'large' ? p.largeIncome : sh.passiveNet),
      expenses: round(p.ring === 'large' ? 0 : sh.lifeExpenses),
      cash: round(p.cash),
    };
  }
  const e = s.economy;
  const ps = e.intra?.length ? e.intra : undefined;
  e.intra = [];
  s.history.push({
    m: s.month, data, prices: { ...e.prices }, ...(ps ? { ps } : {}), ...(pm?.length ? { pm } : {}), re: e.reIndex, ph: e.phase,
    eco: { ecb: e.ecb ?? 0, lt: e.lt ?? 0, infl: e.inflation, fear: e.fear ?? 1, oil: Math.round(Math.exp(e.oil ?? 0) * 1000) / 10 },
  });
}

function amortize(bal: number, pay: number, rate: number) {
  const interest = (bal * rate) / 12;
  const principal = Math.min(bal, Math.max(0, pay - interest));
  return { newBal: bal - principal, paid: Math.min(pay, bal + interest) };
}

export const MONTHS_PER_TURN = 3;

/** Libellé de date : 1 tour = 1 trimestre. */
export const turnLabel = (m: number) => `Année ${Math.floor((m - 1) / 4) + 1}, T${((m - 1) % 4) + 1}`;

function payday(s: GameState, p: Player) {
  p.monthsPlayed += MONTHS_PER_TURN;
  if (p.ring === 'large') {
    ensureStructures(s, p);
    const M = MONTHS_PER_TURN;
    const plan = payPlan(s, p);
    const h = p.holdingCo;
    p.cash += plan.personal * M;
    if (h) h.cash += (plan.holdingIn - plan.salaryGross - plan.divGross - plan.reserveTax) * M;
    if (p.sci) p.sci.cash += plan.sciKept * M;
    if (p.holdings.length) marketLedger(s, p).dividends += round(holdingDividends(s, p) * M);
    const placed = largePortfolioIncome(s, p) * M;
    p.cash += placed;
    const life = (p.largeLifestyle ?? 0) * M;
    let credits = 0;
    for (let m = 0; m < M; m++) {
      for (const d of p.debts.slice()) {
        if (!d.large) continue;
        const { newBal, paid } = amortize(d.balance, d.payment, d.annualRate);
        if (h && d.id === 'pret-pro') h.cash -= paid; else credits += paid;
        if (d.kind === 'joueur' && d.creditorId) { const c = playerById(s, d.creditorId); if (c) c.cash += paid; }
        d.balance = newBal;
        if (d.balance < 1) {
          p.debts = p.debts.filter((x) => x !== d);
          log(s, `🎉 ${p.name} a fini de rembourser « ${d.label} ».`, p.id, 'good');
        }
      }
    }
    for (let m = 0; m < M; m++) tickWorks(s, p);
    if (h) h.cash = round(h.cash);
    if (p.sci) p.sci.cash = round(p.sci.cash);
    // La holding ne couvre pas son prêt : le joueur complète en compte courant.
    let topUp = 0;
    if (h && h.cash < 0) { topUp = -h.cash; h.cca += topUp; h.cash = 0; }
    const parts = [
      h ? `salaire et dividendes nets ${fmt((plan.salaryGross - plan.salaryTax + plan.divGross - plan.divTax) * M)}` : '',
      h && plan.reserve > 0 ? `${fmt(plan.reserve * M)} mis en réserve dans la holding` : '',
      p.sci ? `${fmt((plan.payoutGross - plan.payoutTax) * M)} versés par la SCI${plan.sciKept > 0 ? ` (${fmt(plan.sciKept * M)} gardés)` : ''}` : '',
      plan.other !== 0 ? `${fmt(plan.other * M)} d'autres revenus` : '',
      placed > 0 ? `${fmt(placed)} de dividendes et d'intérêts nets` : '',
    ].filter(Boolean);
    log(s, `${p.name} encaisse le trimestre (rente ${fmt(p.largeIncome * M)}) : ${parts.join(', ')}${plan.taxes > 0 ? `. Impôts : ${fmt(plan.taxes * M)}` : ''}${life > 0 ? `. Train de vie : ${fmt(life)}` : ''}${credits > 0 ? `, crédits : ${fmt(credits)}` : ''}${topUp > 0 ? `. La holding ne couvre pas son prêt : ${fmt(topUp)} apportés en compte courant` : ''}.`, p.id);
    largeCharge(s, p, round(life + credits + topUp), credits > 0 || topUp > 0 ? 'Train de vie et crédits' : 'Train de vie');
    return;
  }
  let total = 0;
  for (let m = 0; m < MONTHS_PER_TURN; m++) {
    const sh = computeSheet(p, s);
    p.cash += sh.cashflow - sh.loanIncome;
    if (p.holdings.length) marketLedger(s, p).dividends += round(holdingDividends(s, p));
    total += sh.cashflow - sh.loanIncome;
    monthlyTick(s, p);
  }
  log(s, `${p.name} encaisse le trimestre : ${fmt(total)}.`, p.id, total < 0 ? 'bad' : undefined);
  if (p.cash < 0) coverShortfall(s, p);
}

/** Grand Large : revenu mensuel net des placements (dividendes, SCPI, livret A). Il ne compte pas dans la rente à faire grandir. */
export function largePortfolioIncome(s: GameState, p: Player): number {
  let net = (p.livretA * s.economy.livretRate) / 12;
  for (const h of p.holdings) {
    const d = (s.economy.dividends[h.symbol] ?? 0) * h.qty;
    net += d * (1 - (instrument(h.symbol).pea ? PS : PFU));
  }
  return round(net);
}

/** Un mois qui passe : crédits amortis, vacance et chômage qui s'écoulent. */
function monthlyTick(s: GameState, p: Player) {
  for (const d of p.debts.slice()) {
    const { newBal, paid } = amortize(d.balance, d.payment, d.annualRate);
    if (d.kind === 'joueur' && d.creditorId) {
      const c = playerById(s, d.creditorId);
      if (c) c.cash += paid;
    }
    d.balance = newBal;
    if (d.kind === 'revolving') d.payment = Math.max(30, round(d.balance * 0.035));
    if (d.balance < 1) {
      p.debts = p.debts.filter((x) => x !== d);
      log(s, `🎉 ${p.name} a fini de rembourser « ${d.label} » : +${fmt(d.payment)} par mois !`, p.id, 'good');
    }
  }
  for (const pr of p.properties) {
    if (pr.loanBalance > 0) {
      pr.loanBalance = amortize(pr.loanBalance, pr.loanPayment, pr.loanRate).newBal;
      if (pr.loanBalance < 1) { pr.loanBalance = 0; pr.loanPayment = 0; log(s, `🎉 Le crédit de « ${pr.name} » est remboursé.`, p.id, 'good'); }
    }
    if (pr.vacantMonths > 0) pr.vacantMonths--;
  }
  tickWorks(s, p);
  if (p.unemployedTurns > 0) {
    p.unemployedTurns--;
    if (p.unemployedTurns === 0) log(s, `${p.name} retrouve un emploi.`, p.id, 'good');
  }
}

// ---------------------------------------------------------------- travaux de rénovation

/** Lance le chantier : payé d'avance, une seule fois par bien. Sur le Manège, le logement est vide pendant les travaux. */
function startWorks(s: GameState, p: Player, propertyId: string) {
  const pr = p.properties.find((x) => x.id === propertyId) ?? fail('Bien inconnu.');
  if (pr.works) fail('Les travaux sont déjà en cours.');
  if (pr.renovated) fail('Ce bien a déjà eu son chantier de rénovation : on ne rénove qu\'une fois.');
  if (!canRenovate(pr)) fail(pr.dpe === 'A' ? 'Ce bien est déjà classé A.' : 'Ce bien n\'a pas de DPE : pas de rénovation énergétique possible.');
  const q = worksQuote(pr);
  if (p.ring === 'large') payInvest(s, p, q.cost);
  else {
    if (q.cost > p.cash) fail(`Il faut ${fmt(q.cost)} d'avance : votre trésorerie est de ${fmt(Math.max(0, p.cash))}.`);
    p.cash -= q.cost;
    pr.vacantMonths = Math.max(pr.vacantMonths, q.months);
  }
  pr.works = { cost: q.cost, left: q.months };
  pr.renovated = true;
  log(s, `🏗️ ${p.name} lance la rénovation énergétique de « ${pr.name} » (DPE ${pr.dpe}) : ${fmt(q.cost)} payés d'avance, ${q.months} mois de chantier.`, p.id);
}

/** Un mois de chantier : à la fin, faillite de l'artisan (rare), dépassement du devis (une fois sur trois) et nouveau DPE. */
export function tickWorks(s: GameState, p: Player) {
  for (const pr of p.properties) {
    const w = pr.works;
    if (!w) continue;
    if (--w.left > 0) continue;
    pr.works = undefined;
    if (next(s) < WORKS.bankrupt) {
      const refund = round(w.cost * WORKS.refund);
      p.cash += refund;
      pr.vacantMonths = 0;
      log(s, `💥 L'artisan chargé de « ${pr.name} » fait faillite : chantier annulé, ${fmt(refund)} remboursés sur ${fmt(w.cost)}. Le DPE reste ${pr.dpe}.`, p.id, 'bad');
      toast(s, 'Artisan en faillite', `Les travaux de ${p.name} sont annulés : la moitié seulement est remboursée.`, p.id);
      bumpStat(p, `Artisan en faillite (${pr.name})`, refund - w.cost);
      pr.worksCost = (pr.worksCost ?? 0) + w.cost - refund;
      continue;
    }
    let extra = 0;
    if (next(s) < WORKS.overrun) {
      extra = round((w.cost * (WORKS.overrunMin + next(s) * (WORKS.overrunMax - WORKS.overrunMin))) / 100) * 100;
      if (p.ring === 'large') largeCharge(s, p, extra, 'Dépassement du devis');
      else p.cash -= extra;
    }
    const from = pr.dpe;
    const r = rollDpe(from, next(s));
    const oldFlow = propFlow(pr);
    pr.dpe = r.dpe;
    pr.uplift = (pr.uplift ?? 1) * (1 + WORKS.valuePerClass * r.gain);
    pr.rent = round(pr.rent * (1 + WORKS.rentPerClass * r.gain));
    pr.banned = false;
    pr.worksCost = (pr.worksCost ?? 0) + w.cost + extra;
    if (p.ring === 'large') sciFlowChanged(s, p, propFlow(pr) - oldFlow);
    const gainTxt = `+${Math.round(WORKS.valuePerClass * r.gain * 100)} % de valeur, loyer ${fmt(pr.rent)}`;
    log(s, `✅ Travaux terminés à « ${pr.name} » : DPE ${from} → ${r.dpe} (${gainTxt})${extra ? `. Dépassement du devis : ${fmt(extra)}` : ''}.`, p.id, extra ? 'info' : 'good');
    toast(s, `DPE ${from} → ${r.dpe}`, `${p.name} a rénové « ${pr.name} » : ${gainTxt}${extra ? `, mais ${fmt(extra)} de dépassement` : ''}.`, p.id);
  }
}

function coverShortfall(s: GameState, p: Player) {
  if (p.cash >= 0) return;
  const need = -p.cash;
  const limit = 3000 + p.salary;
  let rev = p.debts.find((d) => d.kind === 'revolving' && d.id === 'decouvert');
  const current = p.debts.filter((d) => d.kind === 'revolving').reduce((a, d) => a + d.balance, 0);
  if (p.ring === 'manege' && current + need <= limit) {
    if (!rev) { rev = { id: 'decouvert', label: 'Crédit renouvelable (découvert)', kind: 'revolving', balance: 0, payment: 0, annualRate: 0.19 }; p.debts.push(rev); }
    rev.balance += need;
    rev.payment = Math.max(30, round(rev.balance * 0.035));
    p.cash = 0;
    log(s, `⚠️ ${p.name} est à découvert : ${fmt(need)} empruntés en crédit renouvelable à 19 %.`, p.id, 'bad');
    bumpStat(p, 'Découvert en crédit renouvelable', -need);
    return;
  }
  overindebted(s, p);
}

function overindebted(s: GameState, p: Player) {
  log(s, `🚨 ${p.name} est surendetté·e : la commission de surendettement fait vendre ses actifs.`, p.id, 'bad');
  toast(s, 'Surendettement', `${p.name} doit tout vendre et passe 2 tours.`, p.id);
  for (const h of p.holdings.slice()) sellHolding(s, p, h.symbol, h.qty, true);
  p.cash += p.livretA; p.livretA = 0;
  for (const pr of p.properties.slice()) {
    p.cash += propertyValue(pr, s.economy.reIndex) * 0.8 - pr.loanBalance;
    p.properties = p.properties.filter((x) => x !== pr);
  }
  for (const b of p.businesses.slice()) { p.cash += b.invested * 0.5; p.businesses = p.businesses.filter((x) => x !== b); }
  // Remboursement des dettes les plus chères d'abord.
  for (const d of p.debts.filter((d) => d.kind !== 'immo_rp' && d.kind !== 'etudiant').sort((a, b) => b.annualRate - a.annualRate)) {
    if (p.cash <= 0) break;
    const pay = Math.min(p.cash, d.balance);
    payDebt(s, p, d, pay);
  }
  // Plan de surendettement : moitié des crédits à la consommation effacée.
  for (const d of p.debts) {
    if (d.kind === 'conso' || d.kind === 'revolving' || d.kind === 'auto') { d.balance = round(d.balance / 2); d.payment = round(d.payment / 2); }
  }
  p.skipTurns = Math.max(p.skipTurns, 2);
  const sh = computeSheet(p, s);
  if (p.cash < 0) {
    if (sh.cashflow > 0) {
      log(s, `La commission efface le reste de la dette de ${p.name} (rétablissement personnel).`, p.id);
      p.cash = 0;
    } else {
      p.eliminated = true;
      log(s, `💀 ${p.name} est en faillite personnelle et quitte la course.`, p.id, 'bad');
    }
  }
}

function payDebt(s: GameState, p: Player, d: Debt, amount: number) {
  const ratio = (d.balance - amount) / d.balance;
  p.cash -= amount;
  if (d.kind === 'joueur' && d.creditorId) { const c = playerById(s, d.creditorId); if (c) c.cash += amount; }
  d.balance -= amount;
  d.payment = round(d.payment * ratio);
  if (d.balance < 1) p.debts = p.debts.filter((x) => x !== d);
}

/** Train de vie sur le Grand Large : ce qu'on dépense pour vivre (logement, vie courante, enfants, prévoyance), sans les crédits. */
export function lifestyleOf(p: Player): number {
  return round(p.housingRent + p.lifeCost + (p.extraCost ?? 0) + p.children * p.childCost + (p.insurance ? INSURANCE_COST : 0));
}

export function enterLarge(s: GameState, p: Player, passiveNet: number) {
  p.largeEntries = (p.largeEntries ?? 0) + 1;
  const first = p.largeEntries === 1;
  const bonus = round(passiveNet * (first ? s.settings.largeCapital ?? 50 : Math.min(RELAUNCH_CAPITAL, s.settings.largeCapital ?? 50)));
  p.ring = 'large';
  p.largeLaps = 0;
  p.largeLifestyle = lifestyleOf(p);
  p.pos = 0;
  p.cash += bonus;
  p.largeStartIncome = round(passiveNet);
  p.largeIncome = round(passiveNet);
  p.unemployedTurns = 0;
  p.charityTurns = 0;
  p.largeDice = 2;
  s.offers = s.offers.filter((o) => o.from !== p.id && o.to !== p.id);
  ensureStructures(s, p);
  log(s, first
    ? `🚀 ${p.name} est libre financièrement ! Ses revenus passifs (${fmt(passiveNet)}) couvrent ses dépenses. Il ou elle rejoint le Grand Large et lève ${fmt(bonus)} auprès d'investisseurs. Train de vie : ${fmt(p.largeLifestyle)} par mois.`
    : `🚀 ${p.name} s'échappe de nouveau du Manège. Échaudés, les investisseurs ne mettent que ${fmt(bonus)} sur la table.`, p.id, 'good');
  toast(s, 'Liberté financière !', `${p.name} quitte le Manège et rejoint le Grand Large. Objectif : +${fmt(s.settings.largeGoal)} de rente par mois, ou son projet de vie.`, p.id);
  const sprint = s.settings.sprint ?? 0;
  if (sprint > 0 && s.endMonth === undefined) {
    s.endMonth = s.month + sprint;
    log(s, `🏁 Sprint final : la partie s'arrêtera à la fin du tour ${s.endMonth} (dans ${sprint} tours)${s.endMonth > s.settings.maxMonths ? ', quitte à jouer les prolongations' : ''}. Les autres ont jusque-là pour s'échapper à leur tour.`, undefined, 'info');
    toast(s, 'Sprint final !', `${p.name} est sorti·e du Manège : plus que ${sprint} tours avant la fin de la partie.`, p.id);
  }
}

function checkLargeWin(s: GameState, p: Player) {
  if (p.ring === 'large' && largeProgress(p) >= s.settings.largeGoal) {
    endGame(s, p.id, `${p.name} a augmenté sa rente de ${fmt(largeProgress(p))} par mois${largeDebtPayment(p) > 0 ? ', crédits déduits' : ''}.`);
  }
}

export function score(p: Player, s: GameState): number {
  if (p.eliminated) return -1;
  if (p.ring === 'large') return 10 + largeProgress(p) / s.settings.largeGoal;
  return computeSheet(p, s).ratio;
}

/** Classement de fin de partie : avancement (Grand Large, puis ratio de liberté), puis patrimoine net. */
export function ranking(s: GameState): Player[] {
  const worth = (p: Player) => computeSheet(p, s).netWorth;
  return s.players.slice().sort((a, b) => score(b, s) - score(a, s) || worth(b) - worth(a));
}

function endByTime(s: GameState, prefix = 'Temps écoulé') {
  const ranked = ranking(s);
  const w = ranked[0];
  if (w.eliminated) return endGame(s, null, `${prefix} : tous les joueurs sont en faillite.`);
  const tie = ranked.length > 1 && score(ranked[1], s) === score(w, s);
  const why = tie
    ? `${prefix} : à liberté égale, ${w.name} a le meilleur patrimoine net (${fmt(computeSheet(w, s).netWorth)}).`
    : w.ring === 'large'
    ? `${prefix} : ${w.name} est le plus avancé sur le Grand Large.`
    : `${prefix} : ${w.name} a le meilleur ratio de liberté (${Math.round(score(w, s) * 100)} % des dépenses couvertes par le revenu passif).`;
  endGame(s, w.id, why);
}

function endGame(s: GameState, winner: string | null, reason: string) {
  s.phase = 'ended';
  s.winner = winner;
  s.winReason = reason;
  s.deadline = 0;
  if (s.history[s.history.length - 1]?.m !== s.month) snapshot(s);
  log(s, `🏆 ${winner ? playerById(s, winner)!.name + ' gagne la partie ! ' : ''}${reason}`, winner ?? undefined, 'good');
  toast(s, 'Fin de partie', reason, winner ?? undefined);
}

// ---------------------------------------------------------------- actions de tour

function turnAction(s: GameState, p: Player, a: Action) {
  const pd = s.pending;
  const isCurrent = s.order[s.current] === p.id;
  switch (a.type) {
    case 'roll':
      if (!isCurrent || pd.kind !== 'roll') fail('Ce n\'est pas le moment de lancer le dé.');
      return roll(s, p, a.dice);
    case 'pick_deal':
      if (!isCurrent || pd.kind !== 'choose_deal') fail('Pas d\'affaire à piocher.');
      return pickDeal(s, p, a.size);
    case 'buy':
      if (pd.kind === 'deal' && pd.buyer === p.id) return buyDeal(s, p, dealById(pd.cardId), a.apport ?? 'min', a.qty ?? 0);
      if (pd.kind === 'large_business' && isCurrent) return a.alt ? buySmallAffair(s, p) : buyLargeBusiness(s, p, pd.cell, a.share);
      if (pd.kind === 'large_dream' && isCurrent) return buyDream(s, p, pd.cell);
      return fail('Rien à acheter.');
    case 'pass':
      if (pd.kind === 'deal' && pd.buyer === p.id) return passDeal(s, p);
      if ((pd.kind === 'large_business' || pd.kind === 'large_dream') && isCurrent) { s.pending = { kind: 'end' }; return; }
      return fail('Rien à refuser.');
    case 'bid':
      if (pd.kind !== 'auction' || !pd.bidders.includes(p.id) || p.id in pd.bids) fail('Pas d\'enchère en cours pour vous.');
      return bid(s, p, a.amount);
    case 'market_sell':
      if (pd.kind !== 'market' || !pd.waiting.includes(p.id)) fail('Pas de vente en cours pour vous.');
      return marketSell(s, p, a.ids);
    case 'choose':
      if (pd.kind !== 'choice' || !isCurrent) fail('Pas de choix en attente.');
      return choose(s, p, a.option);
    case 'end_turn':
      if (!isCurrent || pd.kind !== 'end') fail('Terminez d\'abord l\'action en cours.');
      advance(s);
      if (s.phase === 'playing') beginTurn(s);
      return;
    default:
      fail('Action inconnue.');
  }
}

function roll(s: GameState, p: Player, wanted?: number) {
  let n = 1;
  if (p.ring === 'manege') {
    if (p.charityTurns > 0) { n = wanted === 1 ? 1 : 2; p.charityTurns--; }
  } else n = p.largeDice === 0 ? Math.min(3, Math.max(1, wanted ?? 2)) : 2;
  const dice = Array.from({ length: n }, () => die(s));
  s.lastRoll = dice;
  const total = dice.reduce((a, b) => a + b, 0);
  if (p.ring === 'manege') {
    p.pos = (p.pos + total) % MANEGE.length;
    resolveManege(s, p);
  } else {
    if (p.pos + total >= LARGE.length) {
      p.largeLaps = (p.largeLaps ?? 0) + 1;
      if (p.largeLaps === 1 && p.dreamId && !p.dreamBought) log(s, `🧭 ${p.name} boucle son premier tour du Grand Large : son projet de vie est prêt, il ne reste qu'à le financer.`, p.id, 'good');
    }
    p.pos = (p.pos + total) % LARGE.length;
    resolveLarge(s, p);
  }
}

function resolveManege(s: GameState, p: Player) {
  const cell = MANEGE[p.pos];
  s.pending = { kind: 'end' };
  switch (cell) {
    case 'deal':
      s.pending = { kind: 'choose_deal' };
      return;
    case 'market':
      return drawMarket(s, p);
    case 'imprevu':
      return applyImprevu(s, p);
    case 'vie': {
      const id = draw(s, 'vie');
      const card = choiceById(id);
      log(s, `🎲 ${p.name} : ${card.title}.`, p.id);
      if (card.options.length === 1) {
        applyEffects(s, p, card.options[0].effects);
        toast(s, card.title, `${card.text} ${card.options[0].label}.`, p.id);
        if (s.pending.kind === 'end') return;
        return;
      }
      s.pending = { kind: 'choice', cardId: id, source: 'vie' };
      return;
    }
    case 'bebe':
      if (p.children >= 3) { log(s, `${p.name} a déjà 3 enfants : rien ne change.`, p.id); return; }
      p.children++;
      p.otherIncome = p.children >= 3 ? 320 : p.children === 2 ? 140 : 0;
      log(s, `👶 ${p.name} accueille un enfant ! Dépenses +${fmt(p.childCost)} par mois, mais impôt réduit (quotient familial)${p.children >= 2 ? ' et allocations familiales' : ''}.`, p.id);
      toast(s, 'Bébé !', `${p.name} a maintenant ${p.children} enfant${p.children > 1 ? 's' : ''}.`, p.id);
      return;
    case 'chomage': {
      const months = s.economy.phase === 'recession' ? 9 : 6;
      p.unemployedTurns = p.unemployedTurns + months;
      log(s, `🥫 ${p.name} perd son emploi : ARE (≈ 72 % du net) pendant ${months} mois.`, p.id, 'bad');
      toast(s, '🥫 Au chômage', `${p.name} touche l'ARE pendant ${months} mois${s.economy.phase === 'recession' ? ' (récession : la recherche est plus longue)' : ''}.`, p.id);
      return;
    }
    case 'don':
      s.pending = { kind: 'choice', cardId: 'c-don', source: 'cell' };
      return;
    case 'banque':
      s.pending = { kind: 'choice', cardId: 'c-banque', source: 'cell' };
      return;
    case 'formation':
      s.pending = { kind: 'choice', cardId: 'c-formation', source: 'cell' };
      return;
  }
}

function applyImprevu(s: GameState, p: Player) {
  const c = imprevuById(draw(s, 'imprevu'));
  if (c.ifRevolving && !p.debts.some((d) => d.kind === 'revolving')) {
    log(s, `💸 ${c.title} : ${p.name} n'a pas de découvert, rien à payer.`, p.id);
    toast(s, c.title, 'Pas de crédit renouvelable ni de découvert : rien à payer.', p.id);
    return;
  }
  if (c.perChild && p.children === 0) {
    log(s, `💸 ${c.title} : ${p.name} n'a pas d'enfant, rien à payer.`, p.id);
    toast(s, c.title, 'Pas d\'enfant : rien à payer.', p.id);
    return;
  }
  let cost = (c.cost ?? 0) + (c.salaryPct ?? 0) * p.salary + (c.perChild ?? 0) * p.children;
  cost = round(cost);
  let note = '';
  if (c.health && p.insurance) { cost = round(cost * 0.2); note = ' (80 % remboursés par la prévoyance)'; }
  if (c.extraCost) {
    p.extraCost += c.extraCost;
    log(s, `💸 ${p.name} : ${c.title} (+${fmt(c.extraCost)} par mois).`, p.id, 'bad');
    toast(s, c.title, c.text, p.id);
    return;
  }
  p.cash -= cost;
  bumpStat(p, c.title, -cost);
  log(s, `💸 ${p.name} : ${c.title}, ${fmt(cost)}${note}.`, p.id, 'bad');
  toast(s, c.title, `${c.text} Coût : ${fmt(cost)}${note}.`, p.id);
  coverShortfall(s, p);
}

// ---------------------------------------------------------------- affaires

function pickDeal(s: GameState, p: Player, size: 'small' | 'big') {
  let id = draw(s, size);
  // Une introduction en bourse n'a lieu qu'une fois : si le titre est déjà coté, on pioche la carte suivante.
  // La vente de la start-up n'est proposée qu'à celui qui en détient une.
  const skip = (c: DealCard) => (c.stock?.ipo && s.economy.prices[c.stock.symbol] !== undefined) || (c.type === 'startup_sale' && !startupOf(p))
    || (c.type === 'casino' && casinoOpen(s)); // un seul investisseur : une fois le casino financé, la carte ne sort plus
  for (let i = 0; i < 4 && skip(dealById(id)); i++) id = draw(s, size);
  const card = dealById(id);
  if (card.stock && card.type === 'stock') {
    const e = s.economy;
    const sym = card.stock.symbol;
    if (card.stock.ipo && e.prices[sym] === undefined) {
      e.prices[sym] = round(basePrice(e, sym) * 100) / 100;
      e.ipo = sym;
      e.ipoPrices = { ...e.ipoPrices, [sym]: e.prices[sym] };
      s.stockLocks = { ...s.stockLocks, [sym]: p.id };
      log(s, `🔔 ${card.title} à ${e.prices[sym].toLocaleString('fr-FR')} € le titre. ${p.name} est seul·e à pouvoir souscrire jusqu'à son prochain tour ; le premier mois de cotation tranchera : envol ou chute.`, p.id, 'info');
    } else {
      const mult = card.stock.mult ?? 1;
      const sh = shockStock(e, sym, mult)!;
      if (mult < 0.7) scare(e, 0.2);
      s.stockLocks = { ...s.stockLocks, [sym]: p.id };
      log(s, `📊 ${card.title} : le cours passe de ${sh.before.toLocaleString('fr-FR')} € à ${sh.after.toLocaleString('fr-FR')} €${cardTail(sh)}. ${p.name} est seul·e à pouvoir acheter ce titre jusqu'à son prochain tour ; les autres peuvent vendre.`, p.id, 'info');
    }
  }
  s.pending = { kind: 'deal', cardId: id, size, buyer: p.id };
}

export interface PropertyQuote {
  apport: number; notary: number; cashNeeded: number; loan: number; rate: number; monthly: number;
  flow: number; ratio: number; allowed: boolean; reason?: string; roi: number;
}

export function quoteProperty(s: GameState, p: Player, card: DealCard, choice: ApportChoice): PropertyQuote {
  const spec = card.property!;
  const share = choice === 'min' ? 0.1 : choice === 'moitie' ? 0.5 : 1;
  const apport = round(spec.price * share);
  const notary = round(spec.price * NOTAIRE);
  const loan = spec.price - apport;
  const rate = s.economy.mortgageRate + (spec.kind === 'commerce' || spec.kind === 'parking' ? 0.003 : 0);
  const monthly = round(payment(loan, rate, (spec.years ?? 20) * 12));
  const flow = spec.rent - spec.charges - monthly;
  const ratio = loan > 0 ? debtRatio(p, monthly, spec.rent) : debtRatio(p, 0, 0);
  const cashNeeded = apport + notary;
  let allowed = true;
  let reason: string | undefined;
  if (p.cash < cashNeeded) { allowed = false; reason = `Il faut ${fmt(cashNeeded)} (apport + ${fmt(notary)} de frais de notaire).`; }
  else if (loan > 0 && p.unemployedTurns > 0) { allowed = false; reason = 'Sans emploi, la banque refuse tout crédit immobilier.'; }
  else if (loan > 0 && ratio > (flow > 0 ? HCSF_DEROGATION : HCSF_MAX)) {
    allowed = false;
    reason = `La banque refuse : taux d'endettement de ${Math.round(ratio * 100)} % (maximum 35 %, 45 % si le bien s'autofinance).`;
  }
  return { apport, notary, cashNeeded, loan, rate, monthly, flow, ratio, allowed, reason, roi: (flow * 12) / cashNeeded };
}

function buyDeal(s: GameState, p: Player, card: DealCard, choice: ApportChoice, qty: number) {
  if (card.type === 'property') {
    const q = quoteProperty(s, p, card, choice);
    if (!q.allowed) fail(q.reason!);
    const spec = card.property!;
    const pr: Property = {
      id: `${card.id}-${s.seq}`, cardId: card.id, name: card.title, kind: spec.kind, price: spec.price, purchaseIndex: s.economy.reIndex,
      rent: spec.rent, charges: spec.charges, regime: spec.regime, dpe: spec.dpe, loanBalance: q.loan, loanPayment: q.monthly,
      loanRate: q.rate, insured: false, vacantMonths: 0, banned: false, share: 1,
    };
    p.cash -= q.cashNeeded;
    p.properties.push(pr);
    log(s, `🏠 ${p.name} achète « ${card.title} » : ${fmt(q.cashNeeded)} d'apport et de frais, flux ${fmt(q.flow)} par mois avant impôt.`, p.id, 'good');
    bumpStat(p, card.title, q.flow * 12);
  } else if (card.type === 'startup_sale') {
    sellStartup(s, p);
  } else if (card.type === 'casino') {
    buyCasino(s, p);
  } else if (card.type === 'business') {
    const b = card.business!;
    if (p.cash < b.cost) fail(`Il faut ${fmt(b.cost)}.`);
    p.cash -= b.cost;
    p.businesses.push({ id: `${card.id}-${s.seq}`, name: card.title, invested: b.cost, cashflow: b.cashflow, ring: 'manege' });
    log(s, `🏪 ${p.name} investit ${fmt(b.cost)} dans « ${card.title} » : +${fmt(b.cashflow)} par mois.`, p.id, 'good');
    bumpStat(p, card.title, b.cashflow * 12);
  } else {
    const sym = card.stock!.symbol;
    if (!Number.isInteger(qty) || qty <= 0) fail('Indiquez une quantité.');
    tradeBuy(s, p, sym, qty);
  }
  s.pending = { kind: 'end' };
}

// ---------------------------------------------------------------- start-up d'un ami

/** Start-up d'un ami détenue par le joueur (les anciennes sauvegardes n'ont pas de valorisation : elle part de la mise). */
export function startupOf(p: Player) {
  return p.businesses.find((x) => x.startup || x.name === 'Start-up de votre ami');
}

export const STARTUP_SALE_MULT = 5;

/** Offre de rachat de la start-up : 5 fois sa valeur actuelle, flat tax sur la plus-value. */
export function startupQuote(p: Player) {
  const b = startupOf(p);
  if (!b) return null;
  const value = b.startup?.value ?? b.invested;
  const offer = round(value * STARTUP_SALE_MULT);
  const tax = round(Math.max(0, offer - b.invested) * PFU);
  return { name: b.name, value, offer, tax, net: offer - tax, cashflow: b.cashflow, invested: b.invested };
}

function sellStartup(s: GameState, p: Player) {
  const q = startupQuote(p) ?? fail('Vous n\'avez pas de start-up à vendre.');
  p.businesses = p.businesses.filter((x) => x !== startupOf(p));
  p.cash += q.net;
  if (p.ring === 'large') p.largeIncome = round(p.largeIncome - q.cashflow);
  log(s, `🚀 ${p.name} revend la start-up de son ami ${fmt(q.offer)} (5 fois sa valeur de ${fmt(q.value)}) : ${fmt(q.net)} nets après ${fmt(q.tax)} de flat tax, mais ${fmt(q.cashflow)} de dividendes mensuels en moins.`, p.id, 'good');
  toast(s, 'Start-up vendue !', `${p.name} encaisse ${fmt(q.net)} nets.`, p.id);
  bumpStat(p, 'Vente de la start-up', q.net - q.invested);
}

/** Chaque nouvelle année, la start-up grandit (valorisation et dividendes), sauf une année difficile sur six. */
export function growStartups(s: GameState) {
  for (const p of active(s)) {
    const b = startupOf(p);
    if (!b) continue;
    const st = (b.startup ??= { value: b.invested, years: 0 });
    st.years++;
    const before = b.cashflow;
    if (next(s) < 1 / 6) {
      st.value = round(st.value * 0.85);
      b.cashflow = round(b.cashflow * 0.9);
      log(s, `📉 Année difficile pour la start-up de ${p.name} : elle vaut ${fmt(st.value)}, dividendes ${fmt(b.cashflow)} par mois.`, p.id, 'bad');
    } else {
      const g = 0.2 + next(s) * 0.2;
      st.value = round(st.value * (1 + g));
      b.cashflow = round(b.cashflow * (1 + g / 2));
      log(s, `📈 La start-up de ${p.name} grandit (+${Math.round(g * 100)} %) : elle vaut ${fmt(st.value)}, dividendes ${fmt(b.cashflow)} par mois.`, p.id, 'good');
    }
    if (p.ring === 'large') p.largeIncome = round(p.largeIncome + b.cashflow - before);
  }
}

// ---------------------------------------------------------------- casino d'Angers

/** Le casino ouvre dès qu'un joueur y a investi. */
export const casinoOpen = (s: GameState) => s.players.some((p) => p.casino);
export const casinoInvestors = (s: GameState) => s.players.filter((p) => p.casino && !p.eliminated);

function buyCasino(s: GameState, p: Player) {
  if (casinoOpen(s)) fail('Le casino a déjà trouvé son investisseur.');
  if (p.cash < CASINO_COST) fail(`Il faut ${fmt(CASINO_COST)}.`);
  p.cash -= CASINO_COST;
  p.casino = { paid: CASINO_COST, earned: 0, since: s.month };
  s.casino ??= { rounds: 0, wagered: 0, returned: 0, toInvestors: 0 };
  log(s, `🎰 ${p.name} prend des parts du casino d'Angers pour ${fmt(CASINO_COST)} : ${Math.round(CASINO_SHARE * 100)} % de chaque mise perdue lui reviendra. Le casino ouvre ses portes : onglet Casino, à côté de la Bourse.`, p.id, 'good');
  toast(s, 'Le casino ouvre !', 'Machine à sous, black jack et roulette : onglet Casino.');
}

function checkBet(p: Player, bet: number | undefined): number {
  if (typeof bet !== 'number' || !Number.isInteger(bet) || bet < BET_MIN || bet > BET_MAX) fail(`Mise entre ${fmt(BET_MIN)} et ${fmt(BET_MAX)}, en euros entiers.`);
  if (p.cash < bet!) fail('Pas assez de trésorerie pour cette mise.');
  return bet!;
}

const casinoName = {
  mines: 'au démineur', dragon: 'au Dragon d\'Or', bonanza: 'à l\'Avalanche Sucrée', mega: 'au Millionnaire d\'Angers', roulette: 'à la roulette', blackjack: 'au black jack',
} as const;

/** Jackpots partagés du Millionnaire d'Angers (créés à leur montant de départ). */
export function casinoPots(s: GameState): Record<Pot, number> {
  const c = (s.casino ??= { rounds: 0, wagered: 0, returned: 0, toInvestors: 0 });
  return (c.pots ??= { ...POT_SEED });
}

/** Fin d'un coup : comptes du casino, 10 % des mises perdues à chaque investisseur, journal pour les gros coups. */
function settleCasino(s: GameState, p: Player, game: keyof typeof casinoName, stake: number, ret: number, lost: number, extra: Partial<NonNullable<Player['casinoLast']>>) {
  ret = cents(ret);
  p.cash += ret;
  const c = (s.casino ??= { rounds: 0, wagered: 0, returned: 0, toInvestors: 0 });
  c.rounds++;
  c.wagered += stake;
  c.returned += ret;
  if (lost > 0) {
    const cut = Math.round(lost * CASINO_SHARE * 100) / 100;
    for (const inv of casinoInvestors(s)) {
      inv.cash += cut;
      inv.casino!.earned = Math.round((inv.casino!.earned + cut) * 100) / 100;
      c.toInvestors = Math.round((c.toInvestors + cut) * 100) / 100;
    }
  }
  p.casinoLast = { n: (p.casinoLast?.n ?? 0) + 1, game, bet: stake, ret, ...extra };
  const net = ret - stake;
  if (net >= 2000) {
    log(s, `🎰 ${p.name} gagne ${fmt(net)} ${casinoName[game]} (mise ${fmt(stake)}).`, p.id, 'good');
    const announced = extra.dragon?.hold?.grand || extra.mega?.coins?.pot === 'major' || extra.mega?.coins?.pot === 'mega'; // déjà annoncé par la machine
    if (net >= 10000 && !announced) toast(s, 'Jackpot au casino !', `${p.name} gagne ${fmt(net)} ${casinoName[game]}.`, p.id);
  } else if (net <= -2000) log(s, `🎰 ${p.name} perd ${fmt(-net)} ${casinoName[game]}.`, p.id, 'bad');
  if (net !== 0) bumpStat(p, `Casino (${casinoName[game]})`, net);
}

function playCasino(s: GameState, p: Player, a: Extract<Action, { type: 'casino' }>) {
  if (!casinoOpen(s)) fail('Le casino n\'est pas encore construit : il faut qu\'un joueur y investisse.');
  const rand = () => next(s);
  if (a.game === 'mines') return playMines(s, p, a, rand);
  if (a.game === 'dragon') {
    const bet = checkBet(p, a.bet);
    p.cash -= bet;
    const d = spinDragon(rand);
    const ret = bet * d.mult;
    if (d.hold?.grand) {
      log(s, `🐉 GRAND JACKPOT ! ${p.name} remplit l'écran du Dragon d'Or : ${fmt(cents(ret))}.`, p.id, 'good');
      toast(s, '🐉 GRAND JACKPOT !', `${p.name} remplit l'écran du Dragon d'Or et gagne ${fmt(cents(ret))}.`, p.id);
    }
    return settleCasino(s, p, 'dragon', bet, ret, Math.max(0, bet - ret), { dragon: d });
  }
  if (a.game === 'bonanza') {
    const bet = checkBet(p, a.bet);
    const stake = a.buy ? bet * BZ_BUY : bet;
    if (p.cash < stake) fail(`L'achat du bonus coûte ${fmt(stake)} (${BZ_BUY} fois la mise).`);
    p.cash -= stake;
    const b = spinBonanza(rand, !!a.buy);
    const ret = bet * b.mult;
    return settleCasino(s, p, 'bonanza', stake, ret, Math.max(0, stake - ret), { bonanza: b });
  }
  if (a.game === 'mega') {
    const bet = checkBet(p, a.bet);
    p.cash -= bet;
    const pots = casinoPots(s);
    for (const k of POTS) pots[k] = cents(pots[k] + bet * POT_RATE[k]);
    const m = spinMega(rand, bet);
    let won = 0;
    if (m.coins) {
      const k = m.coins.pot;
      won = pots[k];
      pots[k] = POT_SEED[k];
      log(s, `🦁 ${p.name} décroche le jackpot ${POT_LABEL[k]} du Millionnaire d'Angers : ${fmt(won)} !`, p.id, 'good');
      if (k === 'major' || k === 'mega') toast(s, `🦁 Jackpot ${POT_LABEL[k]} !`, `${p.name} remporte ${fmt(won)} au Millionnaire d'Angers.`, p.id);
    }
    const ret = bet * m.ways + won;
    return settleCasino(s, p, 'mega', bet, ret, Math.max(0, bet - ret), { mega: { ...m, won: won || undefined } });
  }
  if (a.game === 'roulette') {
    if (!validRouletteBet(a.on)) fail('Choisissez sur quoi miser.');
    const bet = checkBet(p, a.bet);
    p.cash -= bet;
    const n = spinRoulette(rand);
    const ret = bet * rouletteMult(a.on as RouletteBet, n);
    return settleCasino(s, p, 'roulette', bet, ret, ret === 0 ? bet : 0, { num: n, on: a.on });
  }
  if (a.game !== 'blackjack') fail('Jeu inconnu.');
  const move = a.move ?? 'deal';
  if (move === 'deal') {
    if (p.bj) fail('Finissez d\'abord la main en cours.');
    const bet = checkBet(p, a.bet);
    p.cash -= bet;
    p.bj = bjDeal(rand, bet);
  } else {
    const g = p.bj ?? fail('Aucune main en cours : distribuez d\'abord.');
    const h = g.hands[g.i];
    if (move === 'hit') bjHit(rand, g);
    else if (move === 'stand') bjStand(g);
    else if (move === 'double') {
      if (!canDouble(g)) fail('On ne double que sur les deux premières cartes.');
      if (p.cash < h.bet) fail('Pas assez de trésorerie pour doubler.');
      p.cash -= h.bet;
      bjDouble(rand, g);
    } else if (move === 'split') {
      if (!canSplit(g)) fail('On ne sépare que deux cartes de même valeur, une seule fois.');
      if (p.cash < h.bet) fail('Pas assez de trésorerie pour séparer.');
      p.cash -= h.bet;
      bjSplit(g);
    } else fail('Coup inconnu.');
  }
  const g = p.bj!;
  if (bjAdvance(rand, g)) {
    const stake = g.hands.reduce((x, h) => x + h.bet, 0);
    const r = bjSettle(rand, g);
    delete p.bj;
    settleCasino(s, p, 'blackjack', stake, r.ret, r.lost, { bj: g });
  }
}

/** Démineur : la mise part au début, chaque diamant fait monter le gain, une bombe fait tout perdre. */
function playMines(s: GameState, p: Player, a: Extract<Action, { type: 'casino' }>, rand: () => number) {
  const move = a.move ?? 'start';
  if (move === 'start') {
    if (p.mines) fail('Finissez d\'abord la partie en cours.');
    const mines = a.mines;
    if (typeof mines !== 'number' || !Number.isInteger(mines) || mines < MINES_MIN || mines > MINES_MAX) fail(`Choisissez entre ${MINES_MIN} et ${MINES_MAX} bombes.`);
    const bet = checkBet(p, a.bet);
    p.cash -= bet;
    p.mines = { bet, mines: mines!, picks: [] };
    return;
  }
  const g = p.mines ?? fail('Aucune partie en cours : misez d\'abord.');
  if (move === 'reveal') {
    const t = a.tile;
    if (typeof t !== 'number' || !Number.isInteger(t) || t < 0 || t >= MINES_CELLS) fail('Case inconnue.');
    if (g.picks.includes(t!)) fail('Cette case est déjà retournée.');
    if (!minesReveal(rand, g, t!)) {
      minesFinish(rand, g);
      delete p.mines;
      return settleCasino(s, p, 'mines', g.bet, 0, g.bet, { mines: g });
    }
    if (!minesDone(g)) return;
  } else if (move !== 'cashout') fail('Coup inconnu.');
  if (!g.picks.length) fail('Retournez au moins une case avant d\'encaisser.');
  minesFinish(rand, g);
  delete p.mines;
  const ret = g.bet * minesMult(g.mines, g.picks.length);
  settleCasino(s, p, 'mines', g.bet, ret, Math.max(0, g.bet - ret), { mines: g });
}

/** Un robot fait parfois une petite partie au casino (une fin de tour sur quatre), avec 0,5 à 1,5 % de sa trésorerie. */
function botCasino(s: GameState, p: Player, tryRun: (a: Action) => boolean) {
  if (!casinoOpen(s) || p.cash < 3000 || next(s) > 0.25) return;
  const bet = Math.max(BET_MIN, Math.min(BET_MAX, Math.round((p.cash * (0.005 + next(s) * 0.01)) / 10) * 10));
  const r = next(s);
  if (r < 0.35) {
    const game = (['mines', 'dragon', 'bonanza', 'mega'] as const)[Math.floor(next(s) * 4)];
    if (game !== 'mines') { tryRun({ type: 'casino', game, bet }); return; }
    // Démineur : 3 bombes, 1 à 4 diamants puis on encaisse.
    if (!tryRun({ type: 'casino', game, move: 'start', bet, mines: 3 })) return;
    const want = 1 + Math.floor(next(s) * 4);
    while (p.mines && p.mines.picks.length < want) {
      const hidden = [...Array(MINES_CELLS).keys()].filter((i) => !p.mines!.picks.includes(i));
      if (!tryRun({ type: 'casino', game, move: 'reveal', tile: hidden[Math.floor(next(s) * hidden.length)] })) break;
    }
    if (p.mines) tryRun({ type: 'casino', game, move: 'cashout' });
    return;
  }
  if (r < 0.7) {
    const on: RouletteBet = next(s) < 0.8 ? { kind: next(s) < 0.5 ? 'red' : 'black' } : { kind: 'number', n: Math.floor(next(s) * 37) };
    tryRun({ type: 'casino', game: 'roulette', bet, on });
    return;
  }
  if (!tryRun({ type: 'casino', game: 'blackjack', move: 'deal', bet })) return;
  for (let i = 0; i < 12 && p.bj; i++) if (!tryRun({ type: 'casino', game: 'blackjack', move: bjBotMove(p.bj) })) tryRun({ type: 'casino', game: 'blackjack', move: 'stand' });
}

function passDeal(s: GameState, p: Player) {
  const pd = s.pending as Extract<GameState['pending'], { kind: 'deal' }>;
  const card = dealById(pd.cardId);
  const bidders = active(s).filter((x) => x.id !== p.id && x.ring === 'manege').map((x) => x.id);
  if (!pd.fromAuction && (card.type === 'property' || card.type === 'business') && bidders.length > 0) {
    s.pending = { kind: 'auction', cardId: card.id, seller: p.id, bidders, bids: {} };
    log(s, `🔨 ${p.name} met « ${card.title} » aux enchères : les autres joueurs peuvent racheter le droit d'acheter.`, p.id);
    return;
  }
  log(s, `${p.name} laisse passer « ${card.title} ».`, p.id);
  s.pending = { kind: 'end' };
}

function bid(s: GameState, p: Player, amount: number | null) {
  const pd = s.pending as Extract<GameState['pending'], { kind: 'auction' }>;
  if (amount !== null) {
    amount = Math.round(amount);
    if (!(amount >= 0)) fail('Montant invalide.');
    if (amount > p.cash) fail('Vous n\'avez pas assez de trésorerie pour cette offre.');
  }
  pd.bids[p.id] = amount;
  if (pd.bidders.every((b) => b in pd.bids)) {
    let best: string | null = null;
    for (const b of pd.bidders) {
      const v = pd.bids[b];
      if (v !== null && (best === null || v > (pd.bids[best] as number))) best = b;
    }
    const card = dealById(pd.cardId);
    if (!best) {
      log(s, `Personne ne veut de « ${card.title} ».`);
      s.pending = { kind: 'end' };
      return;
    }
    const price = pd.bids[best] as number;
    const w = playerById(s, best)!;
    const seller = playerById(s, pd.seller)!;
    w.cash -= price;
    seller.cash += price;
    log(s, `🔨 ${w.name} remporte l'enchère pour ${fmt(price)} (payés à ${seller.name}) et peut acheter « ${card.title} ».`, w.id);
    s.pending = { kind: 'deal', cardId: card.id, size: card.size, buyer: best, fromAuction: true };
  }
}

// ---------------------------------------------------------------- marché

/** Fin du message d'une carte bourse : choc amorti, suite attendue. */
function cardTail(sh: { damped: boolean; rest: number }) {
  return `${sh.damped ? ' (choc amorti : le titre était déjà très bas)' : ''}${Math.abs(sh.rest) >= 0.01 ? `, et le mouvement devrait se prolonger les prochains mois` : ''}`;
}

function drawMarket(s: GameState, p: Player) {
  const c = marketById(draw(s, 'market'));
  const e = s.economy;
  const fx = c.effect;
  log(s, `📈 Marché : ${c.title}. ${c.text}`, p.id, 'info');
  toast(s, c.title, c.text, p.id);
  s.pending = { kind: 'end' };
  const owners = active(s).filter((x) => x.ring === 'manege');
  switch (fx.type) {
    case 'sell_property':
    case 'sell_business': {
      const waiting = owners.filter((o) => marketEligible(s, o, c.id).length > 0).map((o) => o.id);
      if (waiting.length === 0) { log(s, 'Personne ne possède ce type d\'actif.'); return; }
      s.pending = { kind: 'market', cardId: c.id, waiting };
      return;
    }
    case 'stock': {
      const sh = shockStock(e, fx.symbol, fx.mult);
      if (sh) log(s, `📊 ${c.title} : le cours passe de ${sh.before.toLocaleString('fr-FR')} € à ${sh.after.toLocaleString('fr-FR')} €${cardTail(sh)}.`, p.id, 'info');
      if (c.id === 'm-banq-scandale') e.dividends.BANQ = round(e.dividends.BANQ * 50) / 100;
      return;
    }
    case 'all_stocks':
      shockMarket(e, fx.mult, fx.crypto);
      if (fx.mult < 1) scare(e, 0.6);
      return;
    case 'factor': {
      const what = shockFactor(e, fx);
      if (what) log(s, `📊 En bourse : ${what}.`, p.id, 'info');
      return;
    }
    case 'dividend':
      e.dividends[fx.symbol] = round(e.dividends[fx.symbol] * fx.mult * 1000) / 1000;
      return;
    case 'rate': {
      const what = shockRate(e, fx.delta);
      if (what) log(s, `📊 En bourse : ${what}.`, p.id, 'info');
      return;
    }
    case 'dpe_law':
      for (const o of owners) for (const pr of o.properties) {
        if (pr.dpe !== 'G' || pr.banned || pr.works) continue;
        if (o.cash >= fx.cost) {
          o.cash -= fx.cost; pr.dpe = 'D'; pr.rent = round(pr.rent * 1.05);
          log(s, `${o.name} rénove « ${pr.name} » (${fmt(fx.cost)}) : DPE G → D, loyer +5 %.`, o.id);
        } else {
          pr.banned = true;
          log(s, `${o.name} ne peut pas rénover « ${pr.name} » : le logement est interdit à la location.`, o.id, 'bad');
        }
      }
      return;
    case 'impayes':
      for (const o of owners) {
        const target = o.properties.filter((x) => !x.banned).sort((a, b) => b.rent - a.rent)[0];
        if (!target) continue;
        if (target.insured) { log(s, `${o.name} est couvert·e par sa GLI : aucun impayé.`, o.id, 'good'); continue; }
        o.cash -= target.rent;
        log(s, `${o.name} subit un impayé de ${fmt(target.rent)} sur « ${target.name} ».`, o.id, 'bad');
        coverShortfall(s, o);
      }
      return;
    case 'irl':
      for (const o of active(s)) {
        o.housingRent = round(o.housingRent * (1 + fx.pct));
        for (const pr of o.properties) pr.rent = round(pr.rent * (1 + fx.pct));
      }
      return;
    case 'taxe_fonciere':
      for (const o of owners) {
        const cost = o.properties.reduce((a, pr) => a + pr.charges, 0);
        if (!cost) continue;
        o.cash -= cost;
        log(s, `${o.name} paie ${fmt(cost)} de taxe foncière supplémentaire.`, o.id, 'bad');
        coverShortfall(s, o);
      }
      return;
    case 'degat_eaux':
      for (const o of owners) {
        const n = o.properties.filter((pr) => fx.kinds.includes(pr.kind)).length;
        if (!n) continue;
        o.cash -= n * fx.cost;
        log(s, `${o.name} paie ${fmt(n * fx.cost)} de franchise.`, o.id, 'bad');
        coverShortfall(s, o);
      }
      return;
    case 'vacance':
      for (const o of owners) for (const pr of o.properties) if (fx.kinds.includes(pr.kind)) pr.vacantMonths = Math.max(pr.vacantMonths, 1);
      return;
  }
}

/** Actifs qu'un joueur peut vendre grâce à une carte Marché. */
export function marketEligible(s: GameState, p: Player, cardId: string): { id: string; label: string; offer: number; net: number }[] {
  const fx = marketById(cardId).effect;
  const out: { id: string; label: string; offer: number; net: number }[] = [];
  if (fx.type === 'sell_property') {
    for (const pr of p.properties) {
      if (!fx.kinds.includes(pr.kind)) continue;
      const q = quoteSale(s, pr, fx.factor);
      out.push({ id: pr.id, label: pr.name, offer: q.offer, net: q.net });
    }
  } else if (fx.type === 'sell_business') {
    for (const b of p.businesses) {
      if (b.ring !== 'manege' || (fx.maxInvested && b.invested > fx.maxInvested)) continue;
      const offer = round(b.invested * fx.factor);
      out.push({ id: b.id, label: b.name, offer, net: round(offer - Math.max(0, offer - b.invested) * PFU) });
    }
  }
  return out;
}

export function quoteSale(s: GameState, pr: Property, factor: number) {
  const offer = round(propertyValue(pr, s.economy.reIndex) * factor);
  const ira = round(Math.min(pr.loanBalance * 0.03, pr.loanBalance * pr.loanRate / 2));
  const gain = offer - pr.price * (1 + NOTAIRE) - (pr.worksCost ?? 0);
  const tax = round(Math.max(0, gain) * PV_IMMO);
  return { offer, ira, tax, net: round(offer - pr.loanBalance - ira - tax) };
}

function marketSell(s: GameState, p: Player, ids: string[]) {
  const pd = s.pending as Extract<GameState['pending'], { kind: 'market' }>;
  const fx = marketById(pd.cardId).effect;
  const eligible = marketEligible(s, p, pd.cardId);
  for (const id of ids) {
    const it = eligible.find((e) => e.id === id);
    if (!it) continue;
    if (fx.type === 'sell_property') {
      const pr = p.properties.find((x) => x.id === id)!;
      const q = quoteSale(s, pr, fx.factor);
      p.cash += q.net;
      p.properties = p.properties.filter((x) => x !== pr);
      log(s, `💰 ${p.name} vend « ${pr.name} » ${fmt(q.offer)} : après remboursement du crédit${q.tax ? ' et impôt sur la plus-value' : ''}, il lui reste ${fmt(q.net)}.`, p.id, 'good');
      bumpStat(p, `Revente : ${pr.name}`, q.net);
    } else {
      const b = p.businesses.find((x) => x.id === id)!;
      p.cash += it.net;
      p.businesses = p.businesses.filter((x) => x !== b);
      log(s, `💰 ${p.name} revend « ${b.name} » ${fmt(it.offer)} (net après flat tax : ${fmt(it.net)}).`, p.id, 'good');
      bumpStat(p, `Revente : ${b.name}`, it.net - b.invested);
    }
  }
  pd.waiting = pd.waiting.filter((w) => w !== p.id);
  if (pd.waiting.length === 0) s.pending = { kind: 'end' };
}

// ---------------------------------------------------------------- choix et effets

function choose(s: GameState, p: Player, option: number) {
  const pd = s.pending as Extract<GameState['pending'], { kind: 'choice' }>;
  const card = choiceById(pd.cardId);
  const opt = card.options[option] ?? fail('Option inconnue.');
  const prev = s.pending;
  s.pending = { kind: 'end' };
  try {
    applyEffects(s, p, opt.effects);
  } catch (e) {
    s.pending = prev;
    throw e;
  }
  log(s, `${p.name} choisit : ${opt.label}.`, p.id);
}

function remainingMonths(bal: number, pay: number, rate: number) {
  const r = rate / 12;
  if (pay <= bal * r) return 360;
  return Math.ceil(-Math.log(1 - (r * bal) / pay) / Math.log(1 + r));
}

function applyEffects(s: GameState, p: Player, effects: Effect[]) {
  // Vérifications de trésorerie avant d'appliquer quoi que ce soit.
  for (const ef of effects) {
    if ('donate' in ef && p.cash < round(computeSheet(p, s).totalIncome * 0.1)) fail('Pas assez de trésorerie pour ce don.');
    if ('formation' in ef && p.cash < formationCost(p)) fail(`La formation coûte ${fmt(formationCost(p))} après prise en charge du CPF.`);
    if ('largeDonate' in ef && p.cash < round(p.largeIncome * 0.1)) fail('Pas assez de trésorerie.');
  }
  for (const ef of effects) {
    if ('cash' in ef) { p.cash += ef.cash; bumpStat(p, 'Événement de vie', ef.cash); }
    else if ('cashSalaryMonths' in ef) p.cash += round(p.salary * ef.cashSalaryMonths);
    else if ('salaryPct' in ef) { p.salary = round(p.salary * (1 + ef.salaryPct)); log(s, `${p.name} gagne désormais ${fmt(p.salary)} nets par mois.`, p.id, 'good'); }
    else if ('extraCost' in ef) p.extraCost += ef.extraCost;
    else if ('housingRent' in ef) p.housingRent += ef.housingRent;
    else if ('debt' in ef) p.debts.push({ id: `d${s.seq}-${p.debts.length}`, label: ef.debt.label, kind: ef.debt.kind, balance: ef.debt.balance, payment: ef.debt.payment, annualRate: ef.debt.rate });
    else if ('unemployed' in ef) p.unemployedTurns = Math.max(p.unemployedTurns, ef.unemployed);
    else if ('skip' in ef) p.skipTurns += ef.skip;
    else if ('gamble' in ef) {
      if (next(s) < ef.gamble.chance) { log(s, `🎉 ${ef.gamble.text}`, p.id, 'good'); toast(s, 'Pari gagnant !', ef.gamble.text, p.id); applyEffects(s, p, ef.gamble.win); }
      else { log(s, `Le pari de ${p.name} échoue : la mise est perdue.`, p.id, 'bad'); toast(s, 'Pari perdu', 'L\'entreprise a fait faillite : la mise est perdue.', p.id); }
    } else if ('etf' in ef) {
      const price = s.economy.prices.MONDE;
      const qty = Math.floor(ef.etf / price);
      addHolding(s, p, 'MONDE', qty, price);
      p.cash += ef.etf - qty * price;
    } else if ('drawDeal' in ef) pickDeal(s, p, ef.drawDeal);
    else if ('donate' in ef) {
      const gift = round(computeSheet(p, s).totalIncome * 0.1);
      p.cash -= gift;
      p.taxCredit += round(gift * 0.66);
      p.charityTurns = 3;
      log(s, `🤝 ${p.name} donne ${fmt(gift)} : ${fmt(gift * 0.66)} lui reviendront en fin d'année (dans la limite de son impôt), et il ou elle choisira 1 ou 2 dés pendant 3 tours.`, p.id, 'good');
    } else if ('renegotiate' in ef) renegotiate(s, p);
    else if ('formation' in ef) {
      const cost = formationCost(p);
      p.cash -= cost;
      p.salary = round(p.salary * 1.07);
      log(s, `🎓 ${p.name} se forme (${fmt(cost)}) : salaire porté à ${fmt(p.salary)}.`, p.id, 'good');
    } else if ('largeDonate' in ef) {
      const gift = round(p.largeIncome * 0.1);
      p.cash -= gift;
      p.largeDice = 0;
      log(s, `🤝 ${p.name} fait un don de ${fmt(gift)} et choisira désormais 1, 2 ou 3 dés.`, p.id, 'good');
    } else if ('business' in ef) {
      p.businesses.push({ id: `biz${s.seq}`, name: ef.business.name, invested: ef.business.invested, cashflow: ef.business.cashflow, ring: p.ring,
        ...(ef.business.startup ? { startup: { value: ef.business.invested, years: 0 } } : {}) });
    }
  }
  coverShortfall(s, p);
}

export const formationCost = (p: Player) => Math.max(500, round(p.salary) - 1500);

function renegotiate(s: GameState, p: Player) {
  const rate = s.economy.mortgageRate;
  let saved = 0;
  let fees = 0;
  const loans: { bal: number; pay: number; rate: number; set: (pay: number, rate: number) => void }[] = [];
  for (const d of p.debts) if (d.kind === 'immo_rp') loans.push({ bal: d.balance, pay: d.payment, rate: d.annualRate, set: (pay, r) => { d.payment = pay; d.annualRate = r; } });
  for (const pr of p.properties) if (pr.loanBalance > 0) loans.push({ bal: pr.loanBalance, pay: pr.loanPayment, rate: pr.loanRate, set: (pay, r) => { pr.loanPayment = pay; pr.loanRate = r; } });
  for (const l of loans) {
    if (l.rate - rate < 0.007) continue;
    const n = remainingMonths(l.bal, l.pay, l.rate);
    const np = round(payment(l.bal, rate, n));
    saved += l.pay - np;
    fees += round(l.bal * 0.01);
    l.set(np, rate);
  }
  if (!saved) { log(s, `${p.name} : vos taux sont déjà compétitifs (marché à ${(rate * 100).toFixed(2)} %).`, p.id); return; }
  p.cash -= fees;
  log(s, `🏦 ${p.name} renégocie ses crédits à ${(rate * 100).toFixed(2)} % : −${fmt(saved)} par mois (frais ${fmt(fees)}).`, p.id, 'good');
}

// ---------------------------------------------------------------- Grand Large

export function resolveLarge(s: GameState, p: Player) {
  const cell = LARGE[p.pos];
  s.pending = { kind: 'end' };
  if (cell.kind === 'business') {
    // À chaque case entreprise, une petite affaire est aussi proposée : on choisit l'une ou l'autre.
    const alt = pick(s, LARGE_SMALL).id;
    const owner = s.largeOwners[p.pos];
    if (owner === p.id) {
      if (shareOf(s, p.pos) < 1) { s.pending = { kind: 'large_business', cell: p.pos, alt }; return; }
      log(s, `${p.name} visite « ${cell.name} », son entreprise.`, p.id);
      s.pending = { kind: 'large_business', cell: p.pos, alt, closed: true };
      return;
    }
    if (owner) {
      const o = playerById(s, owner);
      if (cell.cashWin || !o || o.eliminated) {
        log(s, `« ${cell.name} » n'est plus à vendre.`, p.id);
        s.pending = { kind: 'large_business', cell: p.pos, alt, closed: true };
        return;
      }
      s.pending = { kind: 'large_business', cell: p.pos, owner, price: opaPrice(cell, shareOf(s, p.pos)), alt };
      return;
    }
    s.pending = { kind: 'large_business', cell: p.pos, alt };
    return;
  }
  if (cell.kind === 'dream') {
    const dream = DREAMS.find((d) => d.id === cell.dreamId)!;
    if (p.dreamId === cell.dreamId && !p.dreamBought) {
      if (!dreamReady(p)) {
        log(s, `${dream.icon} ${p.name} passe devant « ${dream.name} », mais le projet n'est pas mûr : études, permis et montage financier demandent un tour complet du Grand Large.`, p.id);
        return;
      }
      s.pending = { kind: 'large_dream', cell: p.pos };
      return;
    }
    const targets = s.players.filter((x) => x.id !== p.id && x.dreamId === cell.dreamId && !x.eliminated);
    if (targets.length) {
      const marks = (s.dreamMarks[cell.dreamId] ??= []);
      if (marks.includes(p.id)) { log(s, `${p.name} a déjà posé son jeton sur « ${dream.name} ».`, p.id); return; }
      marks.push(p.id);
      log(s, `😈 ${p.name} pose un jeton sur « ${dream.name} » : son prix augmente de ${fmt(dream.cost)} pour ${targets.map((t) => t.name).join(', ')}.`, p.id);
    }
    return;
  }
  if (cell.kind === 'don') { s.pending = { kind: 'choice', cardId: 'c-large-don', source: 'cell' }; return; }
  if (cell.kind === 'krach') {
    const e = s.economy;
    shockMarket(e, 0.8, 0.6);
    scare(e, 0.6);
    log(s, `📉 Krach boursier déclenché par ${p.name} : toutes les actions perdent 20 %, les cryptos 40 %, pour tout le monde. L'or et les obligations d'État montent.`, p.id, 'bad');
    toast(s, 'Krach boursier', 'Toutes les actions perdent 20 % et les cryptos 40 %, pour tous les joueurs. L\'or et les obligations d\'État montent.', p.id);
    return;
  }
  const label = { controle: 'Contrôle fiscal', proces: 'Procès', divorce: 'Divorce' }[cell.kind];
  if (cell.kind === 'divorce') {
    if (p.divorced) { log(s, `💔 ${p.name} a déjà divorcé une fois : cette fois, la vie de couple tient bon.`, p.id); return; }
    p.divorced = true;
  }
  const months = LARGE_HITS[cell.kind];
  const amount = round(p.largeStartIncome * months);
  const why = { controle: 'redressement et pénalités', proces: 'dommages et intérêts', divorce: 'prestation compensatoire' }[cell.kind];
  log(s, `${label} : ${p.name} doit ${fmt(amount)} (${why}, ${months} mois de rente de départ).`, p.id, 'bad');
  toast(s, label, `${p.name} doit ${fmt(amount)}.`, p.id);
  bumpStat(p, label, -amount);
  largeCharge(s, p, amount, label);
}

/** Le projet de vie se débloque après un premier tour complet du Grand Large. */
export function dreamReady(p: Player): boolean {
  return (p.largeLaps ?? 1) > 0;
}

/**
 * Une dépense sur le Grand Large, prise sur la trésorerie. Si elle ne suffit pas, le joueur est à découvert :
 * il a jusqu'à la fin de son tour pour vendre (titres, biens, entreprises), sinon `settleLarge` vend pour lui.
 */
function largeCharge(s: GameState, p: Player, amount: number, label: string) {
  if (amount <= 0 || p.ring !== 'large') return;
  const before = p.cash;
  p.cash = round(p.cash - amount);
  if (p.cash >= 0 || before < 0) return;
  log(s, `⚠️ ${label} : ${p.name} est à découvert de ${fmt(-p.cash)}. Il lui reste jusqu'à la fin de son tour pour vendre de quoi payer (titres, livret, biens, entreprises) ; sinon, vente forcée.`, p.id, 'bad');
  toast(s, 'À découvert', `${p.name} doit trouver ${fmt(-p.cash)} avant la fin de son tour.`, p.id);
}

/**
 * Fin de tour à découvert sur le Grand Large : livret A et titres, puis vente forcée (immobilier à 80 %,
 * petites affaires et entreprises à moitié prix, les moins chères d'abord). Si cela ne suffit pas, retour au Manège.
 */
export function settleLarge(s: GameState, p: Player) {
  if (p.ring !== 'large' || p.cash >= 0) return;
  const need = -p.cash;
  p.cash = 0;
  const liq = liquidWealth(s, p);
  const taken = liq > 0 ? takeLiquid(s, p, Math.min(1, need / liq)) : 0;
  p.cash = round(taken - need + p.cash);
  if (p.cash < 0) emergencyDraw(s, p);
  if (p.cash >= 0) return;
  type Sale = { price: number; run: () => void };
  const sales: Sale[] = [];
  for (const pr of p.properties) {
    const net = quoteSale(s, pr, PROPERTY_FIRE_SALE).net;
    if (net > 0) sales.push({ price: net, run: () => sellLargeAsset(s, p, 'property', pr.id, true) });
  }
  for (const b of p.businesses) sales.push({ price: round(b.invested * FIRE_SALE), run: () => sellLargeAsset(s, p, 'company', b.id, true) });
  for (const a of p.largeSmall ?? []) sales.push({ price: round(a.cost * FIRE_SALE), run: () => sellLargeAsset(s, p, 'small', a.uid, true) });
  for (const [i, o] of Object.entries(s.largeOwners)) {
    const cell = LARGE[+i] as LargeBusiness;
    if (o !== p.id || cell.cashWin) continue;
    sales.push({ price: round(cell.cost * shareOf(s, +i) * FIRE_SALE), run: () => sellLargeAsset(s, p, 'business', i, true) });
  }
  for (const st of p.sciStakes ?? []) {
    const q = largeAssetQuote(s, p, 'stake', st.owner, true);
    if (q) sales.push({ price: q.price, run: () => sellLargeAsset(s, p, 'stake', st.owner, true) });
  }
  sales.sort((a, b) => a.price - b.price);
  for (const sale of sales) {
    if (p.cash >= 0) break;
    sale.run();
    emergencyDraw(s, p);
  }
  if (p.cash < 0) relapse(s, p, 'Découvert');
}

/** Prix de revente d'un actif depuis le Grand Large (forcée ou non) et la rente qu'il rapporte. */
export function largeAssetQuote(s: GameState, p: Player, what: LargeAssetKind, id: string, forced = false): { name: string; price: number; flow: number } | null {
  // Revente volontaire : le prix suit la conjoncture (de 63 % en récession à 108 % en surchauffe). Vente forcée : moitié prix.
  const f = forced ? FIRE_SALE : valueFactor(s);
  if (what === 'property') {
    const pr = p.properties.find((x) => x.id === id);
    if (!pr) return null;
    const factor = forced ? PROPERTY_FIRE_SALE : 1 - PROPERTY_SALE_FEES;
    return { name: pr.name, price: p.sci ? sciPropertyQuote(s, p, pr, factor).net : quoteSale(s, pr, factor).net, flow: propFlow(pr) };
  }
  if (what === 'company') {
    const b = p.businesses.find((x) => x.id === id);
    if (!b) return null;
    return { name: b.name, price: round(b.invested * f), flow: companyFlow(b.cashflow) };
  }
  if (what === 'small') {
    const a = (p.largeSmall ?? []).find((x) => x.uid === id);
    if (!a) return null;
    return { name: a.name, price: round(a.cost * f), flow: a.cashflow };
  }
  if (what === 'stake') {
    const st = (p.sciStakes ?? []).find((x) => x.owner === id);
    const o = playerById(s, id);
    if (!st || !o) return null;
    return { name: `Parts de la SCI de ${o.name}`, price: Math.max(0, round(stakePrice(s, o, st.share) * (forced ? FIRE_SALE : RESALE_STAKE))), flow: st.flow };
  }
  const i = +id;
  if (s.largeOwners[i] !== p.id) return null;
  const cell = LARGE[i] as LargeBusiness;
  if (cell.cashWin) return null;
  const share = shareOf(s, i);
  return { name: cell.name, price: round(cell.cost * share * f), flow: round(cell.cashflow * share) };
}

/** Revend un actif depuis le Grand Large : le prix va en trésorerie, la rente qu'il rapportait disparaît. */
function sellLargeAsset(s: GameState, p: Player, what: LargeAssetKind, id: string, forced = false) {
  if (p.ring !== 'large') fail('La revente de patrimoine se fait depuis le Grand Large.');
  const q = largeAssetQuote(s, p, what, id, forced) ?? fail('Bien introuvable.');
  if (what === 'property' && p.sci) {
    // Bien de la SCI : le produit est partagé entre les associés, la part du joueur reste dans la SCI.
    const sci = p.sci;
    if (!forced && q.price < 0 && sci.cash + p.cash < -q.price) fail(`Le crédit dépasse le prix de vente : il manque ${fmt(-q.price)} pour solder.`);
    const before = sciOutside(s, p);
    p.properties = p.properties.filter((x) => x.id !== id);
    let mine = q.price;
    if (q.price > 0) {
      for (const o of s.players) for (const st of o.sciStakes ?? []) {
        if (st.owner !== p.id) continue;
        const part = round(q.price * st.share);
        ensureHolding(s, o).cash += part;
        mine -= part;
      }
      mine -= round(q.price * sci.ext);
    }
    sci.cash = round(sci.cash + mine);
    if (sci.cash < 0) { p.cash += sci.cash; sci.cash = 0; }
    sciFlowChanged(s, p, -q.flow);
    if (!forced) emergencyDraw(s, p);
    log(s, `${forced ? '🔨' : '💼'} ${p.name} ${forced ? 'vend en urgence' : 'revend'} « ${q.name} » : ${fmt(mine)} pour sa SCI${before > 0 ? ` (le reste aux associés)` : ''}, −${fmt(round(q.flow * (1 - before)))} de rente par mois.`, p.id, forced ? 'bad' : undefined);
    return;
  }
  if (what === 'stake') {
    // Les parts sont reprises par un investisseur extérieur.
    const st = (p.sciStakes ?? []).find((x) => x.owner === id)!;
    const o = playerById(s, id)!;
    p.sciStakes = (p.sciStakes ?? []).filter((x) => x !== st);
    if (o.sci) o.sci.ext = Math.min(1, o.sci.ext + st.share);
  } else if (what === 'property') {
    if (!forced && q.price < 0 && p.cash < -q.price) fail(`Le crédit dépasse le prix de vente : il manque ${fmt(-q.price)} pour solder.`);
    p.properties = p.properties.filter((x) => x.id !== id);
  } else if (what === 'company') p.businesses = p.businesses.filter((x) => x.id !== id);
  else if (what === 'small') p.largeSmall = (p.largeSmall ?? []).filter((x) => x.uid !== id);
  else { delete s.largeOwners[+id]; if (s.largeShares) delete s.largeShares[+id]; }
  if (what === 'property') p.cash = round(p.cash + q.price);
  else ensureHolding(s, p).cash += q.price;
  p.largeIncome = round(p.largeIncome - q.flow);
  const where = what === 'property' ? '' : ' (versés à la holding)';
  log(s, forced
    ? `🔨 ${p.name} vend « ${q.name} » en urgence pour ${fmt(q.price)}${where} : −${fmt(q.flow)} de rente par mois.`
    : `💼 ${p.name} revend « ${q.name} » pour ${fmt(q.price)}${where} : −${fmt(q.flow)} de rente par mois.`, p.id, forced ? 'bad' : undefined);
  if (!forced) emergencyDraw(s, p);
}

/** Retour au Manège : le joueur reprend son métier, avec ce qui lui reste (immobilier, dettes). */
function relapse(s: GameState, p: Player, label: string) {
  dissolveStructures(s, p);
  p.ring = 'manege';
  p.pos = 0;
  p.cash = 0;
  p.largeIncome = 0;
  p.largeStartIncome = 0;
  p.largeLifestyle = 0;
  p.largeDice = 2;
  if (s.pending.kind !== 'end' && s.order[s.current] === p.id) s.pending = { kind: 'end' };
  log(s, `⛓️ ${label} de trop : ${p.name} ne peut plus payer et retourne au Manège. Il ou elle reprend son métier de ${professionById(p.professionId).name.toLowerCase()}.`, p.id, 'bad');
  toast(s, 'Retour au Manège', `${p.name} n'a pas pu payer et reprend le travail.`, p.id);
}

/** Patrimoine liquide : trésorerie, livret A et titres (valeur nette de revente). */
export function liquidWealth(s: GameState, p: Player): number {
  return p.cash + p.livretA + p.holdings.reduce((a, h) => a + quoteHoldingSale(s, p, h.symbol, h.qty).net, 0);
}

/** Prélève une part du patrimoine liquide : trésorerie, puis livret A, puis vente de titres. */
export function takeLiquid(s: GameState, p: Player, share: number): number {
  const target = round(Math.max(0, liquidWealth(s, p)) * share);
  let left = target;
  const fromCash = () => { const x = Math.min(Math.max(0, p.cash), left); p.cash -= x; left -= x; };
  fromCash();
  if (left > 0) { const x = Math.min(p.livretA, left); p.livretA -= x; left -= x; }
  for (const h of p.holdings.slice()) {
    if (left <= 0) break;
    const unit = quoteHoldingSale(s, p, h.symbol, 1).net;
    const qty = unit > 0 ? Math.min(h.qty, Math.ceil(left / unit)) : h.qty;
    sellHolding(s, p, h.symbol, qty, true);
    fromCash();
  }
  return target - left;
}

export function dreamCost(s: GameState, p: Player): number {
  const d = DREAMS.find((x) => x.id === p.dreamId)!;
  const marks = (s.dreamMarks[d.id] ?? []).filter((m) => m !== p.id).length;
  return d.cost * (1 + marks);
}

function buyLargeBusiness(s: GameState, p: Player, cellIdx: number, wanted?: number) {
  const cell = LARGE[cellIdx] as LargeBusiness;
  const pd = s.pending as Extract<GameState['pending'], { kind: 'large_business' }>;
  if (pd.closed) fail('Cette entreprise n\'est pas à vendre : seule la petite affaire l\'est.');
  if (pd.owner) {
    // OPA : le propriétaire ne peut pas refuser, il encaisse le prix et perd la rente de sa part.
    const share = shareOf(s, cellIdx);
    const price = pd.price ?? opaPrice(cell, share);
    const o = playerById(s, pd.owner)!;
    const flow = round(cell.cashflow * share);
    payInvest(s, p, price);
    ensureHolding(s, o).cash += price;
    o.largeIncome -= flow;
    p.largeIncome += flow;
    s.largeOwners[cellIdx] = p.id;
    s.pending = { kind: 'end' };
    log(s, `🦈 OPA : ${p.name} rachète ${share < 1 ? `${Math.round(share * 100)} % de ` : ''}« ${cell.name} » à ${o.name} pour ${fmt(price)}. La rente de ${fmt(flow)} par mois change de mains.`, p.id, 'good');
    toast(s, 'OPA !', `${p.name} rachète « ${cell.name} » à ${o.name} pour ${fmt(price)}.`, p.id);
    checkLargeWin(s, p);
    return;
  }
  const current = s.largeOwners[cellIdx] === p.id ? shareOf(s, cellIdx) : 0;
  const target = cell.dice ? 1 : wanted ?? 1;
  if (!LARGE_SHARES.includes(target as never) || target <= current) fail('Part invalide.');
  const part = target - current;
  const cost = round(cell.cost * part);
  payInvest(s, p, cost);
  s.pending = { kind: 'end' };
  const setShare = () => {
    s.largeOwners[cellIdx] = p.id;
    s.largeShares ??= {};
    if (target < 1) s.largeShares[cellIdx] = target; else delete s.largeShares[cellIdx];
  };
  if (cell.dice) {
    const d = die(s);
    s.lastRoll = [d];
    if (!cell.dice.includes(d)) {
      log(s, `🎲 ${p.name} tente « ${cell.name} » et fait ${d} : échec, ${fmt(cell.cost)} perdus.`, p.id, 'bad');
      toast(s, 'Pari raté', `${p.name} a fait ${d}.`, p.id);
      return;
    }
    setShare();
    if (cell.cashWin) {
      ensureHolding(s, p).cash += cell.cashWin;
      log(s, `🎲 ${p.name} fait ${d} : la start-up est rachetée, +${fmt(cell.cashWin)} !`, p.id, 'good');
    } else {
      p.largeIncome += cell.cashflow;
      log(s, `🎲 ${p.name} fait ${d} : réussite ! +${fmt(cell.cashflow)} par mois.`, p.id, 'good');
    }
    toast(s, 'Pari réussi !', `${p.name} a fait ${d}.`, p.id);
  } else {
    setShare();
    const flow = round(cell.cashflow * part);
    p.largeIncome += flow;
    log(s, target < 1 || current > 0
      ? `🏢 ${p.name} ${current > 0 ? 'monte' : 'prend une participation'} à ${Math.round(target * 100)} % dans « ${cell.name} » pour ${fmt(cost)} : +${fmt(flow)} par mois.`
      : `🏢 ${p.name} achète « ${cell.name} » : +${fmt(cell.cashflow)} par mois.`, p.id, 'good');
  }
  checkLargeWin(s, p);
}

/** Achète la petite affaire proposée en alternative sur une case entreprise du Grand Large. */
function buySmallAffair(s: GameState, p: Player) {
  const pd = s.pending as Extract<GameState['pending'], { kind: 'large_business' }>;
  const a = LARGE_SMALL.find((x) => x.id === pd.alt) ?? fail('Pas de petite affaire proposée.');
  payInvest(s, p, a.cost);
  p.largeSmall = [...(p.largeSmall ?? []), { uid: `sa${s.seq}`, ...a }];
  p.largeIncome += a.cashflow;
  s.pending = { kind: 'end' };
  log(s, `${a.icon} ${p.name} achète « ${a.name} » pour ${fmt(a.cost)} : +${fmt(a.cashflow)} par mois.`, p.id, 'good');
  checkLargeWin(s, p);
}

function buyDream(s: GameState, p: Player, cellIdx: number) {
  const cell = LARGE[cellIdx] as LargeDreamCell;
  const cost = dreamCost(s, p);
  if (p.cash + structNet(p) < cost) fail(`Votre projet coûte ${fmt(cost)}.`);
  if (p.cash < cost) drawFromStructures(s, p, cost - p.cash, 'pour financer son projet de vie');
  if (p.cash < cost) fail(`Votre projet coûte ${fmt(cost)}.`);
  p.cash -= cost;
  p.dreamBought = true;
  const d = DREAMS.find((x) => x.id === cell.dreamId)!;
  endGame(s, p.id, `${p.name} réalise son projet de vie : ${d.icon} ${d.name} !`);
}

/** Prêt professionnel du Grand Large : mensualités plafonnées à 40 % de la rente, déduites de la progression. */
function borrowPro(s: GameState, p: Player, amount: number) {
  const amt = Math.round(amount / 1000) * 1000;
  if (amt <= 0) fail('Empruntez par tranches de 1 000 €.');
  let d = p.debts.find((x) => x.id === 'pret-pro');
  const newBal = (d?.balance ?? 0) + amt;
  const newPay = round(payment(newBal, PRO_RATE, PRO_MONTHS));
  if (newPay - (d?.payment ?? 0) > proCapacity(p)) fail(`La banque refuse : vos mensualités dépasseraient ${Math.round(proRatio(p) * 100)} % de votre rente (encore ${fmt(proCapacity(p))} par mois possibles). Plus de salaire rassure la banque.`);
  if (!d) { d = { id: 'pret-pro', label: 'Prêt professionnel (holding)', kind: 'pro', balance: 0, payment: 0, annualRate: PRO_RATE, large: true }; p.debts.push(d); }
  d.balance = newBal;
  d.payment = newPay;
  ensureHolding(s, p).cash += amt;
  log(s, `🏦 La holding de ${p.name} emprunte ${fmt(amt)} (prêt professionnel à 6 % sur 7 ans, ${fmt(newPay)} par mois au total, remboursés par la holding).`, p.id);
}

// ---------------------------------------------------------------- holding et SCI du Grand Large

export type LargeAssetKind = 'property' | 'company' | 'business' | 'small' | 'stake';
/** Revente volontaire de parts de SCI à un investisseur extérieur : 90 % de leur valeur. */
export const RESALE_STAKE = 0.9;

/** Crée la holding au besoin (au premier actif ou au premier prêt). */
export function ensureHolding(s: GameState, p: Player) {
  if (!p.holdingCo) {
    p.holdingCo = newHolding();
    if (p.ring === 'large') log(s, `🏛️ ${p.name} crée sa holding : elle détient les entreprises et lui verse un salaire et des dividendes (réglages dans l'onglet Holding).`, p.id, 'info');
  }
  return p.holdingCo;
}

/** À l'arrivée sur le Grand Large (et à chaque paie) : holding si le joueur a des entreprises, SCI s'il a de l'immobilier. */
function ensureStructures(s: GameState, p: Player) {
  if (hasHoldingAssets(s, p)) ensureHolding(s, p);
  if (!p.sci && p.properties.length) {
    p.sci = newSci();
    log(s, `🏠 ${p.name} loge son immobilier dans une SCI à l'impôt sur le revenu : elle encaisse les loyers et lui en verse ${p.sci.payout} %.`, p.id, 'info');
  }
}

/** Retour au Manège : la holding et la SCI sont dissoutes, les parts croisées rachetées par des investisseurs. */
function dissolveStructures(s: GameState, p: Player) {
  for (const st of p.sciStakes ?? []) {
    const o = playerById(s, st.owner);
    if (o?.sci) o.sci.ext = Math.min(1, o.sci.ext + st.share);
  }
  p.sciStakes = undefined;
  // Les associés de sa SCI sont remboursés par un investisseur, au prix du marché.
  for (const q of s.players) {
    const st = (q.sciStakes ?? []).find((x) => x.owner === p.id);
    if (!st) continue;
    const price = Math.max(0, round(stakePrice(s, p, st.share) * RESALE_STAKE));
    q.sciStakes = q.sciStakes!.filter((x) => x !== st);
    q.largeIncome = round(q.largeIncome - st.flow);
    if (q.ring === 'large') ensureHolding(s, q).cash += price; else q.cash += price;
    log(s, `🔑 La SCI de ${p.name} est dissoute : ${q.name} revend ses parts ${fmt(price)} à un investisseur (−${fmt(st.flow)} de rente par mois).`, q.id);
  }
  p.holdingCo = undefined;
  p.sci = undefined;
}

/**
 * Paie un investissement : la trésorerie de la holding d'abord, puis celle du joueur, apportée en compte courant
 * (il la reprendra sans impôt).
 */
function payInvest(s: GameState, p: Player, cost: number) {
  const h = ensureHolding(s, p);
  const fromH = Math.min(Math.max(0, h.cash), cost);
  // Trésorerie de groupe : la SCI avance ses liquidités à la holding, sans impôt.
  const fromSci = Math.min(Math.max(0, p.sci?.cash ?? 0), cost - fromH);
  const rest = cost - fromH - fromSci;
  if (rest > Math.max(0, p.cash)) fail(`Il faut ${fmt(cost)} : vos sociétés ont ${fmt(fromH + fromSci)} et votre trésorerie ${fmt(Math.max(0, p.cash))}.`);
  h.cash = round(h.cash - fromH);
  if (p.sci && fromSci) p.sci.cash = round(p.sci.cash - fromSci);
  p.cash = round(p.cash - rest);
  h.cca = round(h.cca + rest);
}

/** Sort de l'argent d'une structure : compte courant d'abord (sans impôt), puis dividende (imposé). Renvoie le net reçu. */
function drawFrom(p: Player, from: 'holding' | 'sci', wantedNet: number): { net: number; tax: number } {
  const st = from === 'holding' ? p.holdingCo : p.sci;
  if (!st || st.cash <= 0 || wantedNet <= 0) return { net: 0, tax: 0 };
  const free = Math.min(st.cca, st.cash, wantedNet);
  st.cash -= free; st.cca -= free;
  const rate = drawRate(p, from);
  const taxedNet = Math.min(wantedNet - free, st.cash * (1 - rate));
  const gross = rate > 0 ? taxedNet / (1 - rate) : taxedNet;
  st.cash = round(st.cash - gross);
  st.cca = round(st.cca);
  const net = round(free + taxedNet);
  p.cash = round(p.cash + net);
  return { net, tax: round(gross - taxedNet) };
}

/** Tire de quoi payer sur la holding puis la SCI. */
function drawFromStructures(s: GameState, p: Player, need: number, why: string) {
  let net = 0, tax = 0;
  for (const from of ['holding', 'sci'] as const) {
    if (net >= need) break;
    const r = drawFrom(p, from, need - net);
    net += r.net; tax += r.tax;
  }
  if (net > 0) log(s, `🏛️ ${p.name} se verse ${fmt(net)} depuis ses sociétés ${why}${tax > 0 ? ` (impôt ${fmt(tax)})` : ' (compte courant, sans impôt)'}.`, p.id);
}

/** Découvert sur le Grand Large : les sociétés renflouent le joueur avant toute vente forcée. */
function emergencyDraw(s: GameState, p: Player) {
  if (p.cash < 0) drawFromStructures(s, p, -p.cash, 'pour couvrir son découvert');
}

/** Les loyers nets de la SCI changent : la rente du joueur et celle de ses associés suivent leurs parts. */
function sciFlowChanged(s: GameState, owner: Player, delta: number) {
  owner.largeIncome = round(owner.largeIncome + delta * (1 - (owner.sci?.ext ?? 0)));
  const gross = sciGross(owner);
  for (const q of s.players) for (const st of q.sciStakes ?? []) {
    if (st.owner !== owner.id) continue;
    const nf = round(st.share * gross);
    const d = nf - st.flow;
    st.flow = nf;
    q.largeIncome = round(q.largeIncome + d);
    owner.largeIncome = round(owner.largeIncome - d);
  }
}

function structAction(s: GameState, p: Player, a: Extract<Action, { type: 'holding_mix' | 'struct_cash' | 'sci_config' | 'sci_repay' | 'sci_buy' }>) {
  if (p.ring !== 'large') fail('La holding et la SCI se gèrent sur le Grand Large.');
  switch (a.type) {
    case 'holding_mix': {
      const h = p.holdingCo ?? fail('Vous n\'avez pas encore de holding.');
      const sal = Math.round(a.salary), div = Math.round(a.dividends);
      if (!(sal >= 0 && div >= 0 && sal + div <= 100)) fail('Répartition invalide : le salaire et les dividendes ne dépassent pas 100 %.');
      h.salary = sal; h.dividends = div;
      log(s, `🏛️ ${p.name} se rémunère désormais à ${sal} % en salaire, ${div} % en dividendes, et garde ${100 - sal - div} % en réserve.`, p.id);
      return;
    }
    case 'struct_cash': {
      const st = (a.from === 'holding' ? p.holdingCo : p.sci) ?? fail('Cette société n\'existe pas.');
      const label = a.from === 'holding' ? 'sa holding' : 'sa SCI';
      const amt = Math.round(a.amount);
      if (amt === 0) fail('Montant invalide.');
      if (amt < 0) {
        if (-amt > p.cash) fail('Pas assez de trésorerie personnelle.');
        p.cash -= -amt; st.cash += -amt; st.cca += -amt;
        log(s, `${p.name} apporte ${fmt(-amt)} à ${label} en compte courant (récupérables sans impôt).`, p.id);
        return;
      }
      if (amt > st.cash) fail(`La trésorerie de ${label.slice(3)} n'a que ${fmt(st.cash)}.`);
      const free = Math.min(st.cca, amt);
      const rate = drawRate(p, a.from);
      const tax = round((amt - free) * rate);
      st.cash -= amt; st.cca -= free;
      p.cash += amt - tax;
      log(s, `${p.name} se verse ${fmt(amt - tax)} depuis ${label}${free > 0 ? ` (dont ${fmt(free)} de compte courant, sans impôt)` : ''}${tax > 0 ? `, impôt ${fmt(tax)}` : ''}.`, p.id);
      return;
    }
    case 'sci_config': {
      const sci = p.sci ?? fail('Vous n\'avez pas de SCI.');
      if (a.regime === 'is' && sci.regime !== 'is') {
        sci.regime = 'is';
        log(s, `🏠 ${p.name} fait opter sa SCI pour l'impôt sur les sociétés (irrévocable) : presque plus d'impôt sur les loyers, mais versements et plus-values taxés.`, p.id);
      }
      if (a.payout !== undefined) {
        const v = Math.round(a.payout);
        if (!(v >= 0 && v <= 100)) fail('Versement entre 0 et 100 %.');
        sci.payout = v;
      }
      if (a.forSale !== undefined) {
        const v = Math.round(a.forSale);
        if (!(v >= 0 && v <= SCI_MAX_OPEN)) fail(`Vous pouvez ouvrir au plus ${SCI_MAX_OPEN} % de votre SCI.`);
        if (v / 100 < sciOutside(s, p) - 1e-9) fail('Des associés détiennent déjà plus que cela.');
        if (v !== sci.forSale) log(s, v > 0 ? `🔑 ${p.name} ouvre ${v} % de sa SCI aux autres joueurs.` : `🔑 ${p.name} ferme sa SCI aux nouveaux associés.`, p.id);
        sci.forSale = v;
      }
      return;
    }
    case 'sci_repay': {
      const sci = p.sci ?? fail('Vous n\'avez pas de SCI.');
      const pr = p.properties.find((x) => x.id === a.propertyId) ?? fail('Bien inconnu.');
      if (pr.loanBalance <= 0) fail('Ce bien n\'a plus de crédit.');
      const cost = round(pr.loanBalance * 1.03);
      const fromSci = Math.min(Math.max(0, sci.cash), cost);
      const rest = cost - fromSci;
      if (rest > Math.max(0, p.cash)) fail(`Il faut ${fmt(cost)} (pénalités de 3 % incluses) : la SCI a ${fmt(Math.max(0, sci.cash))} et vous ${fmt(Math.max(0, p.cash))}.`);
      sci.cash -= fromSci; p.cash -= rest; sci.cca += rest;
      const before = propFlow(pr);
      pr.loanBalance = 0; pr.loanPayment = 0;
      const gain = propFlow(pr) - before;
      sciFlowChanged(s, p, gain);
      log(s, `🏠 La SCI de ${p.name} solde le crédit de « ${pr.name} » (${fmt(cost)}) : +${fmt(gain)} de loyers nets par mois.`, p.id, 'good');
      return;
    }
    case 'sci_buy': {
      const o = playerById(s, a.owner) ?? fail('Joueur inconnu.');
      if (o.id === p.id) fail('C\'est déjà votre SCI.');
      const osci = o.ring === 'large' && o.properties.length ? o.sci : undefined;
      if (!osci) return fail(`${o.name} n'a pas de SCI sur le Grand Large.`);
      if (!SCI_STEPS.includes(a.share as never)) fail('Part invalide.');
      if (sciOutside(s, o) + a.share > osci.forSale / 100 + 1e-9) fail(`${o.name} n'ouvre que ${osci.forSale} % de sa SCI, et il n'en reste pas autant.`);
      const price = stakePrice(s, o, a.share);
      if (price <= 0) fail('Les crédits dépassent la valeur des biens : ces parts ne valent rien.');
      const fees = round(price * STRUCT_TAX.cession);
      payInvest(s, p, price + fees);
      o.cash += price;
      const flow = round(sciGross(o) * a.share);
      const st = (p.sciStakes ??= []).find((x) => x.owner === o.id);
      if (st) { st.share = round((st.share + a.share) * 100) / 100; st.flow += flow; st.paid += price + fees; }
      else p.sciStakes.push({ owner: o.id, share: a.share, flow, paid: price + fees });
      p.largeIncome += flow;
      o.largeIncome -= flow;
      log(s, `🔑 La holding de ${p.name} achète ${Math.round(a.share * 100)} % de la SCI de ${o.name} pour ${fmt(price)} (+${fmt(fees)} de droits) : +${fmt(flow)} de loyers par mois. ${o.name} encaisse ${fmt(price)}.`, p.id, 'good');
      return;
    }
  }
}

// ---------------------------------------------------------------- actions libres

/** Registre de la bourse du joueur, créé au besoin (anciennes sauvegardes : il repart des lignes détenues, au prix moyen). */
export function marketLedger(s: GameState, p: Player): MarketLedger {
  if (!p.market) {
    const basis = round(p.holdings.reduce((a, h) => a + h.qty * h.avgPrice, 0));
    p.market = { bought: basis, sold: 0, realized: 0, dividends: 0, fees: 0, taxes: 0, since: basis > 0 ? s.month : null, ...(basis > 0 ? { partial: true } : {}) };
  }
  return p.market;
}

/** Dividendes et loyers de SCPI bruts d'un mois. */
export function holdingDividends(s: GameState, p: Player): number {
  return p.holdings.reduce((a, h) => a + (s.economy.dividends[h.symbol] ?? 0) * h.qty, 0);
}

function addHolding(s: GameState, p: Player, symbol: string, qty: number, price: number) {
  if (qty <= 0) return;
  const L = marketLedger(s, p);
  L.bought = round(L.bought + qty * price);
  if (L.since === null) L.since = s.month;
  const h = p.holdings.find((x) => x.symbol === symbol);
  if (h) { h.avgPrice = (h.avgPrice * h.qty + price * qty) / (h.qty + qty); h.qty += qty; }
  else p.holdings.push({ symbol, qty, avgPrice: price });
}

export const FEE = 0.005;

function tradeBuy(s: GameState, p: Player, sym: string, qty: number) {
  const price = s.economy.prices[sym];
  const cost = round(qty * price * (sym === 'SCPI' ? 1 : 1 + FEE));
  if (cost > p.cash) fail(`Il faut ${fmt(cost)}.`);
  p.cash -= cost;
  addHolding(s, p, sym, qty, price);
  const L = marketLedger(s, p);
  L.bought += cost - round(qty * price);
  L.fees += cost - round(qty * price);
  log(s, `📊 ${p.name} achète ${qty} × ${instrument(sym).name} à ${price.toLocaleString('fr-FR')} € (${fmt(cost)}).`, p.id);
}

export function quoteHoldingSale(s: GameState, p: Player, sym: string, qty: number) {
  const h = p.holdings.find((x) => x.symbol === sym);
  const inst = instrument(sym);
  const price = s.economy.prices[sym] * (inst.saleFactor ?? 1);
  const gross = qty * price * (inst.saleFactor ? 1 : 1 - FEE);
  const gain = h ? gross - qty * h.avgPrice : 0;
  const rate = inst.pea ? PS : PFU;
  const tax = round(Math.max(0, gain) * rate);
  return { gross: round(gross), gain: round(gain), tax, net: round(gross - tax), rate };
}

function sellHolding(s: GameState, p: Player, sym: string, qty: number, silent = false) {
  const h = p.holdings.find((x) => x.symbol === sym);
  if (!h || h.qty < qty) fail('Vous ne possédez pas autant de titres.');
  const q = quoteHoldingSale(s, p, sym, qty);
  p.cash += q.net;
  const L = marketLedger(s, p);
  L.sold += q.gross;
  L.realized += q.gain;
  L.taxes += q.tax;
  L.fees += round(qty * s.economy.prices[sym]) - q.gross;
  h!.qty -= qty;
  if (h!.qty === 0) p.holdings = p.holdings.filter((x) => x !== h);
  if (!silent) log(s, `📊 ${p.name} vend ${qty} × ${instrument(sym).name} : ${fmt(q.net)}${q.tax ? ` après ${fmt(q.tax)} d'impôt sur la plus-value` : ''}.`, p.id, q.gain >= 0 ? 'good' : 'bad');
  bumpStat(p, `Vente de ${instrument(sym).name}`, q.gain);
}

function freeAction(s: GameState, p: Player, a: Action) {
  switch (a.type) {
    case 'trade': {
      if (!s.economy.prices[a.symbol]) fail('Titre inconnu.');
      if (!Number.isInteger(a.qty) || a.qty === 0) fail('Quantité invalide.');
      const lock = s.stockLocks?.[a.symbol];
      if (a.qty > 0 && lock && lock !== p.id) fail(`Seul·e ${playerById(s, lock)?.name ?? 'le joueur qui a pioché la carte'} peut acheter ce titre jusqu'à son prochain tour. Vous pouvez vendre.`);
      return a.qty > 0 ? tradeBuy(s, p, a.symbol, a.qty) : sellHolding(s, p, a.symbol, -a.qty);
    }
    case 'livret': {
      const amt = Math.round(a.amount);
      if (amt > 0) {
        if (amt > p.cash) fail('Pas assez de trésorerie.');
        if (p.livretA + amt > LIVRET_CAP) fail(`Le livret A est plafonné à ${fmt(LIVRET_CAP)}.`);
      } else if (-amt > p.livretA) fail('Le livret n\'en contient pas autant.');
      p.cash -= amt;
      p.livretA += amt;
      return;
    }
    case 'borrow': {
      if (p.ring === 'large') return borrowPro(s, p, a.amount);
      const amt = Math.round(a.amount / 1000) * 1000;
      if (amt <= 0) fail('Empruntez par tranches de 1 000 €.');
      if (p.unemployedTurns > 0) fail('Sans emploi, la banque refuse le crédit.');
      let d = p.debts.find((x) => x.id === 'pret-banque');
      const newBal = (d?.balance ?? 0) + amt;
      const newPay = round(payment(newBal, CONSO_RATE, CONSO_MONTHS));
      const ratio = debtRatio(p, newPay - (d?.payment ?? 0), 0);
      if (ratio > HCSF_MAX) fail(`La banque refuse : votre taux d'endettement atteindrait ${Math.round(ratio * 100)} % (maximum 35 %).`);
      if (!d) { d = { id: 'pret-banque', label: 'Prêt personnel', kind: 'conso', balance: 0, payment: 0, annualRate: CONSO_RATE }; p.debts.push(d); }
      d.balance = newBal;
      d.payment = newPay;
      p.cash += amt;
      log(s, `🏦 ${p.name} emprunte ${fmt(amt)} (prêt personnel à 8 % sur 3 ans).`, p.id);
      return;
    }
    case 'repay': {
      const amt = Math.round(a.amount);
      if (amt <= 0 || (amt > p.cash && !(a.debtId === 'pret-pro' && p.holdingCo))) fail('Montant invalide.');
      if (a.debtId.startsWith('prop:')) {
        const pr = p.properties.find((x) => x.id === a.debtId.slice(5)) ?? fail('Bien inconnu.');
        const pay = Math.min(amt, pr.loanBalance);
        const ira = round(pay * 0.03);
        if (pay + ira > p.cash) fail('Pas assez de trésorerie (pénalités de 3 % incluses).');
        const ratio = (pr.loanBalance - pay) / pr.loanBalance;
        p.cash -= pay + ira;
        pr.loanBalance -= pay;
        pr.loanPayment = round(pr.loanPayment * ratio);
        log(s, `${p.name} rembourse ${fmt(pay)} du crédit de « ${pr.name} » (pénalités ${fmt(ira)}).`, p.id);
        return;
      }
      const d = p.debts.find((x) => x.id === a.debtId) ?? fail('Dette inconnue.');
      if (d.id === 'pret-pro' && p.holdingCo) {
        // Le prêt de la holding se rembourse avec sa trésorerie, complétée par un apport du joueur.
        const pay = Math.min(Math.round(a.amount), d.balance);
        if (pay <= 0) fail('Montant invalide.');
        const wasPay = d.payment;
        payInvest(s, p, pay);
        p.cash += pay; // payDebt reprend le montant sur la trésorerie
        payDebt(s, p, d, pay);
        log(s, `La holding de ${p.name} rembourse ${fmt(pay)} de son prêt (${fmt(wasPay - (p.debts.includes(d) ? d.payment : 0))} de mensualité en moins).`, p.id);
        return;
      }
      const pay = Math.min(amt, d.balance);
      const ira = d.kind === 'immo_rp' ? round(pay * 0.03) : 0;
      if (pay + ira > p.cash) fail('Pas assez de trésorerie.');
      p.cash -= ira;
      payDebt(s, p, d, pay);
      log(s, `${p.name} rembourse ${fmt(pay)} sur « ${d.label} ».`, p.id);
      return;
    }
    case 'large_sell':
      return sellLargeAsset(s, p, a.what, a.id);
    case 'holding_mix':
    case 'struct_cash':
    case 'sci_config':
    case 'sci_repay':
    case 'sci_buy':
      return structAction(s, p, a);
    case 'toggle_insurance':
      p.insurance = !p.insurance;
      log(s, `${p.name} ${p.insurance ? 'souscrit' : 'résilie'} la prévoyance.`, p.id);
      return;
    case 'toggle_gli': {
      const pr = p.properties.find((x) => x.id === a.propertyId) ?? fail('Bien inconnu.');
      pr.insured = !pr.insured;
      return;
    }
    case 'renovate':
      return startWorks(s, p, a.propertyId);
    case 'casino':
      return playCasino(s, p, a);
    case 'offer_loan': {
      const to = playerById(s, a.to) ?? fail('Joueur inconnu.');
      if (to.id === p.id) fail('On ne se prête pas à soi-même.');
      const amt = Math.round(a.amount);
      if (amt <= 0 || amt > p.cash) fail('Montant invalide.');
      if (!(a.annualRate >= 0 && a.annualRate <= 0.3)) fail('Taux entre 0 et 30 %.');
      const months = Math.round(a.months);
      if (months < 2 || months > 48) fail('Durée entre 2 et 48 mois.');
      s.offers = s.offers.filter((o) => !(o.from === p.id && o.to === to.id));
      s.offers.push({ id: `o${s.seq}`, type: 'loan', from: p.id, to: to.id, amount: amt, annualRate: a.annualRate, months });
      log(s, `🤝 ${p.name} propose de prêter ${fmt(amt)} à ${to.name} (${(a.annualRate * 100).toFixed(1)} %, ${months} mois).`, p.id);
      return;
    }
    case 'answer_offer': {
      const o = s.offers.find((x) => x.id === a.offerId) ?? fail('Offre expirée.');
      if (o.to !== p.id) fail('Cette offre ne vous est pas destinée.');
      s.offers = s.offers.filter((x) => x !== o);
      if (!a.accept) { log(s, `${p.name} décline le prêt.`, p.id); return; }
      const lender = playerById(s, o.from)!;
      if (lender.cash < o.amount) fail(`${lender.name} n'a plus assez de trésorerie.`);
      lender.cash -= o.amount;
      p.cash += o.amount;
      p.debts.push({ id: `pj${s.seq}`, label: `Prêt de ${lender.name}`, kind: 'joueur', balance: o.amount, payment: round(payment(o.amount, o.annualRate, o.months)), annualRate: o.annualRate, creditorId: lender.id, ...(p.ring === 'large' ? { large: true } : {}) });
      log(s, `🤝 ${p.name} accepte le prêt de ${fmt(o.amount)} de ${lender.name}.`, p.id, 'good');
      return;
    }
  }
}

// ---------------------------------------------------------------- automate (robots et délais dépassés)

/** Joue à la place d'un joueur : stratégie simple pour un robot, choix prudent pour un humain absent. */
export function autoPlay(s: GameState, pid: string, smart: boolean) {
  const p = playerById(s, pid)!;
  const pd = s.pending;
  const tryRun = (a: Action) => { try { dispatchAs(s, p, a); return true; } catch (e) { if (e instanceof GameError) return false; throw e; } };
  switch (pd.kind) {
    case 'roll': return tryRun({ type: 'roll', dice: 2 });
    case 'choose_deal': return tryRun({ type: 'pick_deal', size: smart && p.cash > 25000 ? 'big' : 'small' });
    case 'deal': {
      if (smart) {
        const choice = botDeal(s, p, dealById(pd.cardId));
        if (choice && tryRun(choice)) return true;
      }
      return tryRun({ type: 'pass' });
    }
    case 'auction': {
      let amount: number | null = null;
      if (smart && botDeal(s, p, dealById(pd.cardId))) amount = Math.min(500, Math.floor(p.cash * 0.03));
      return tryRun({ type: 'bid', amount });
    }
    case 'market': {
      const ids = smart ? marketEligible(s, p, pd.cardId).filter((e) => e.net > 60000).map((e) => e.id) : [];
      return tryRun({ type: 'market_sell', ids });
    }
    case 'choice': {
      const card = choiceById(pd.cardId);
      const order = [card.botPick ?? 0, ...card.options.map((_, i) => i)];
      for (const o of smart ? order : [card.options.length - 1, ...order]) if (tryRun({ type: 'choose', option: o })) return true;
      return false;
    }
    case 'large_business': {
      const cell = LARGE[pd.cell] as LargeBusiness;
      if (pd.owner) {
        if (smart && investable(p) >= (pd.price ?? opaPrice(cell)) * 1.2) return tryRun({ type: 'buy' });
        if (smart && pd.alt && investable(p) - (p.largeLifestyle ?? 0) * 6 >= LARGE_SMALL.find((x) => x.id === pd.alt)!.cost) return tryRun({ type: 'buy', alt: true });
        return tryRun({ type: 'pass' });
      }
      if (!smart) return tryRun({ type: 'pass' });
      const reserve = (p.largeLifestyle ?? 0) * 6;
      const free = () => investable(p) - reserve;
      if (!pd.closed) {
        const current = s.largeOwners[pd.cell] === p.id ? shareOf(s, pd.cell) : 0;
        if (cell.dice) {
          if (current === 0 && free() >= cell.cost && p.cash > 3 * cell.cost) return tryRun({ type: 'buy' });
        } else {
          if (free() >= cell.cost * (1 - current)) return tryRun({ type: 'buy', share: 1 });
          // Revendre l'immobilier du Manège, qui rapporte bien moins qu'une entreprise.
          const props = p.properties.map((pr) => ({ pr, q: largeAssetQuote(s, p, 'property', pr.id)! })).filter((x) => x.q.price > 0);
          const gap = cell.cost * (1 - current) - free();
          if (props.reduce((a, x) => a + x.q.price, 0) >= gap) {
            props.sort((a, b) => a.q.flow / a.q.price - b.q.flow / b.q.price);
            for (const x of props) { if (free() >= cell.cost * (1 - current)) break; tryRun({ type: 'large_sell', what: 'property', id: x.pr.id }); }
            if (free() >= cell.cost * (1 - current)) return tryRun({ type: 'buy', share: 1 });
          }
          // Emprunter le reste, jusqu'à 70 % du prix.
          const need = Math.ceil((cell.cost * (1 - current) - Math.max(0, free())) / 1000) * 1000;
          if (current === 0 && need <= cell.cost * 0.7 && payment(need, PRO_RATE, PRO_MONTHS) <= proCapacity(p) && tryRun({ type: 'borrow', amount: need })) {
            return tryRun({ type: 'buy', share: 1 });
          }
          for (const sh of [0.5, 0.25]) if (sh > current && free() >= cell.cost * (sh - current)) return tryRun({ type: 'buy', share: sh });
        }
      }
      if (pd.alt && free() >= LARGE_SMALL.find((x) => x.id === pd.alt)!.cost) return tryRun({ type: 'buy', alt: true });
      return tryRun({ type: 'pass' });
    }
    case 'large_dream':
      if (p.cash + structNet(p) >= dreamCost(s, p)) return tryRun({ type: 'buy' });
      return tryRun({ type: 'pass' });
    case 'end': {
      if (smart) {
        const rev = p.debts.find((d) => d.kind === 'revolving');
        if (rev && p.cash > rev.balance + 1500) tryRun({ type: 'repay', debtId: rev.id, amount: rev.balance });
        for (const h of p.holdings.slice()) {
          if (h.symbol !== 'SCPI' && s.economy.prices[h.symbol] >= h.avgPrice * 1.6) tryRun({ type: 'trade', symbol: h.symbol, qty: -h.qty });
        }
        // Rénovation des passoires (E, F, G) quand la trésorerie le permet largement, dépassement compris.
        if (p.ring === 'manege') {
          for (const pr of p.properties) {
            if (!canRenovate(pr) || !['E', 'F', 'G'].includes(pr.dpe)) continue;
            const q = worksQuote(pr);
            if (p.cash - q.cost - q.overrunMax >= 8000) tryRun({ type: 'renovate', propertyId: pr.id });
          }
        }
        // Grand Large à découvert : revendre l'immobilier plutôt que subir la vente forcée.
        if (p.ring === 'large' && p.cash < 0) {
          const props = p.properties.map((pr) => ({ pr, q: largeAssetQuote(s, p, 'property', pr.id)! })).filter((x) => x.q.price > 0)
            .sort((a, b) => a.q.flow / a.q.price - b.q.flow / b.q.price);
          for (const x of props) { if (p.cash >= 0) break; tryRun({ type: 'large_sell', what: 'property', id: x.pr.id }); }
        }
        if (p.ring === 'large') botStructures(s, p, tryRun);
        botCasino(s, p, tryRun);
        // Valeurs refuges : quand la récession est là ou s'annonce, une partie de la trésorerie part en or et en obligations,
        // revendue quand la reprise arrive.
        const eco = s.economy;
        const gloomy = eco.phase === 'recession' || (!!eco.hint && eco.next === 'recession');
        if (p.ring === 'manege' && gloomy && p.cash > 25000) {
          for (const sym of ['OR', 'OBLIG']) {
            const qty = Math.floor(((p.cash - 15000) * 0.2) / s.economy.prices[sym]);
            if (qty > 0 && !p.holdings.some((h) => h.symbol === sym)) tryRun({ type: 'trade', symbol: sym, qty });
          }
        }
        if (eco.phase === 'reprise' || eco.phase === 'expansion') {
          for (const h of p.holdings.slice()) if (h.symbol === 'OR' || h.symbol === 'OBLIG') tryRun({ type: 'trade', symbol: h.symbol, qty: -h.qty });
        }
        // Trésorerie qui dort : une partie part en SCPI.
        if (p.ring === 'manege' && p.cash > 25000) {
          const qty = Math.floor(((p.cash - 15000) * 0.5) / s.economy.prices.SCPI);
          if (qty > 0) tryRun({ type: 'trade', symbol: 'SCPI', qty });
        }
      }
      return tryRun({ type: 'end_turn' });
    }
  }
}

/** Robot du Grand Large : se verse de quoi vivre, investit dans les SCI ouvertes des autres. */
function botStructures(s: GameState, p: Player, tryRun: (a: Action) => boolean) {
  const life = (p.largeLifestyle ?? 0) * MONTHS_PER_TURN;
  // Rémunération au plus juste : de quoi couvrir le train de vie, le reste dort dans la holding (peu imposée) pour investir.
  const h = p.holdingCo;
  if (h) {
    const plan = payPlan(s, p);
    if (plan.profit > 0) {
      const salaryNet = plan.salaryGross - plan.salaryTax;
      const need = (p.largeLifestyle ?? 0) * 1.1 - (plan.personal - salaryNet - (plan.divGross - plan.divTax));
      const div = Math.min(100 - h.salary, Math.max(0, Math.ceil(((need - salaryNet) / (plan.profit * (1 - STRUCT_TAX.dividends))) * 20) * 5));
      if (div !== h.dividends) tryRun({ type: 'holding_mix', salary: h.salary, dividends: div });
    }
  }
  // Trésorerie personnelle trop juste pour le prochain trimestre : on se verse le manque.
  if (p.cash < life && p.holdingCo && p.holdingCo.cash > 0) tryRun({ type: 'struct_cash', from: 'holding', amount: Math.min(p.holdingCo.cash, Math.ceil(life - p.cash)) });
  if (p.cash < 0 && p.sci && p.sci.cash > 0) tryRun({ type: 'struct_cash', from: 'sci', amount: Math.min(p.sci.cash, -p.cash) });
  // Parts de SCI d'un autre joueur, si elles rapportent au moins 6 % par an.
  for (const o of s.players) {
    if (o.id === p.id || o.ring !== 'large' || !o.sci || !o.sci.forSale) continue;
    for (const sh of [0.25, 0.1]) {
      const price = stakePrice(s, o, sh) * (1 + STRUCT_TAX.cession);
      if (price > 0 && (sciGross(o) * sh * 12) / price >= 0.06 && investable(p) - life * 2 >= price && tryRun({ type: 'sci_buy', owner: o.id, share: sh })) break;
    }
  }
}

function dispatchAs(s: GameState, p: Player, a: Action) {
  if (isFreeAction(a)) freeAction(s, p, a);
  else turnAction(s, p, a);
}

function botDeal(s: GameState, p: Player, card: DealCard): Action | null {
  const reserve = 1000;
  if (card.type === 'property') {
    for (const ch of ['min', 'moitie', 'comptant'] as ApportChoice[]) {
      const q = quoteProperty(s, p, card, ch);
      const taxedFlow = q.flow - (card.property!.regime === 'lmnp' ? 0 : card.property!.rent * 0.7 * 0.3);
      if (q.allowed && p.cash - q.cashNeeded >= reserve && taxedFlow > 40) return { type: 'buy', apport: ch };
    }
    return null;
  }
  if (card.type === 'business') {
    const b = card.business!;
    return p.cash - b.cost >= reserve && b.cashflow / b.cost >= 0.015 ? { type: 'buy' } : null;
  }
  if (card.type === 'startup_sale') return startupQuote(p) ? { type: 'buy' } : null;
  if (card.type === 'casino') return !p.casino && p.cash - CASINO_COST >= 20000 ? { type: 'buy' } : null; // placement de riche : peu de joueurs à table
  const sym = card.stock!.symbol;
  const price = s.economy.prices[sym];
  if (card.type === 'scpi') {
    const qty = Math.floor(((p.cash - 8000) * 0.5) / price);
    return qty > 0 ? { type: 'buy', qty } : null;
  }
  const base = basePrice(s.economy, sym);
  if (sym !== 'CRYPTO' && price <= base * 0.75) {
    const qty = Math.floor((p.cash * 0.3) / price);
    return qty > 0 ? { type: 'buy', qty } : null;
  }
  return null;
}

export { PHASES };
