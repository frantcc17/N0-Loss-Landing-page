'use strict';

// Demo privada: ensayo local del reto de testnet de 30 días (1 día = 1 mes de las
// reglas). Reglas v4.2: objetivo elegido, todo en neto, "a tope = cumplido",
// empates repartidos, sin cooldown y una sola retirada de emergencia en el reto.

const DEMO_API_BASE = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:3000/api'
  : '/api';
const DEMO_STORAGE_KEY = 'n0loss_demo_challenge_v2';
const CHALLENGE_DAYS = 30;
const PAYSLIP = 100;
const CAP = 1000;
const MIN_SAVE = 30;
const MIN_LEAGUE_BALANCE = 50;
const GOAL_CHANGE_EVERY = 7;
const EMBLEM_COST = 5;

// Catálogo de emblemas (mismo que /ligas#emblemas y emblems/tools/generate.mjs).
// En el reto, cada día equivale a un mes. Cada emblema conseguido suma 1 al saldo.
// `levels`: de menor a mayor. `demo: false` = no se puede calcular en esta simulación.
const EMBLEM_GROUPS = [
  { group: 'orbita', title: 'Órbita', kind: 'Mensual', levels: ['orbita-75', 'orbita-100'],
    description: 'Cumple tu plan del día al 75 % o al 100 % sin bajar de tu saldo medio.' },
  { group: 'ascenso', title: 'Ascenso', kind: 'Mensual', levels: ['ascenso-10', 'ascenso-25'],
    description: 'Ahorra en neto un 10 % o un 25 % más que tu mejor día de los 3 anteriores, sin retiradas netas en esos días ni hoy.' },
  { group: 'constelacion', title: 'Constelación', kind: 'Hito', levels: ['constelacion-3', 'constelacion-6', 'constelacion-12', 'constelacion-24'],
    description: '3, 6, 12 o 24 días seguidos con el plan cumplido a nivel Órbita. Cada 6 días seguidos ganas un comodín que salva un día sin Órbita (si no retiras).' },
  { group: 'punto-de-partida', title: 'Punto de partida', kind: 'Hito', levels: ['punto-de-partida'],
    description: 'Tu primer día completo ahorrando al menos 30 nEUR netos.' },
  { group: 'fundador', title: 'Fundador', kind: 'Especial', levels: ['fundador'],
    description: 'Por cerrar tu primer día del reto de testnet. Tu número de edición es el orden en que llegaste; se asigna una vez y no cambia.' },
  { group: 'temporada', title: 'Temporada · Reto de testnet', kind: 'Especial', levels: ['temporada-reto-testnet'],
    description: 'Termina el reto de 30 días cumpliendo tu objetivo al menos 20 días.' },
  { group: 'a-un-paso', title: 'A un paso', kind: 'Mensual', levels: ['a-un-paso-1', 'a-un-paso-2', 'a-un-paso-3'], demo: false,
    description: 'Para quien queda justo detrás de quienes clasifican; es el único emblema que no recibe quien clasifica. Necesita un ranking real: no se calcula en esta simulación.' },
  { group: 'enlace', title: 'Enlace', kind: 'Mensual', levels: ['enlace-101', 'enlace-11-100', 'enlace-2-10', 'enlace-1'], demo: false,
    description: 'Según tu puesto en el ranking mensual de invitaciones válidas. Se calcula en el servidor, no en esta simulación.' },
  { group: 'salto', title: 'Salto', kind: 'Hito', levels: ['salto'], demo: false,
    description: 'Subir de liga por primera vez. El reto tiene una sola liga.' },
];
const EMBLEM_NAMES = {
  'orbita-75': 'Órbita 75 %', 'orbita-100': 'Órbita 100 %', 'ascenso-10': 'Ascenso +10 %', 'ascenso-25': 'Ascenso +25 %',
  'constelacion-3': 'Constelación 3', 'constelacion-6': 'Constelación 6', 'constelacion-12': 'Constelación 12', 'constelacion-24': 'Constelación 24',
  'punto-de-partida': 'Punto de partida', fundador: 'Fundador', 'temporada-reto-testnet': 'Temporada · Reto de testnet',
};
const HITOS = new Set(['constelacion-3', 'constelacion-6', 'constelacion-12', 'constelacion-24', 'punto-de-partida', 'fundador', 'temporada-reto-testnet']);
const CHALLENGE_DAYS_TO_COMPLETE = 20;

const fmt = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const clamp = (value, min, max) => Math.min(Math.max(Number(value) || 0, min), max);
const round2 = value => Math.round(value * 100) / 100;
const freshDemoState = () => ({
  onboarded: false,
  goal: 40,
  target: 1000,
  apr: 4.5,
  participating: true,
  day: 1,
  finished: false,
  wallet: 0,
  balance: 0,
  loggedInToday: false,
  dayDeposits: 0,
  dayWithdrawals: 0,
  recoverTo: 0,
  emergencyUsed: false,
  streak: 0,
  periodsWithoutNetWithdrawal: 0,
  daysClosed: 0,
  daysMet: 0,
  history: [],
  grossYield: 0,
  userYield: 0,
  poolYield: 0,
  opsYield: 0,
  pendingGoal: null,
  goalChangedDay: -GOAL_CHANGE_EVERY,
  pendingClaims: 0,
  claimedTotal: 0,
  lastScore: null,
  ledger: [],
  collection: {},
  nets: [],
  orbitaStreak: 0,
  orbitaSinceWildcard: 0,
  wildcards: 0,
  emblems: 0,
  redemptions: 0,
});

function loadDemoState() {
  try {
    const stored = JSON.parse(localStorage.getItem(DEMO_STORAGE_KEY) || 'null');
    if (!stored || typeof stored !== 'object') return freshDemoState();
    const state = { ...freshDemoState(), ...stored };
    state.goal = clamp(state.goal, MIN_SAVE, PAYSLIP);
    state.target = clamp(state.target, 100, CAP);
    state.apr = clamp(state.apr, 0, 20);
    state.day = clamp(state.day, 1, CHALLENGE_DAYS);
    state.daysClosed = clamp(state.daysClosed, 0, CHALLENGE_DAYS);
    state.daysMet = clamp(state.daysMet, 0, CHALLENGE_DAYS);
    state.wallet = clamp(state.wallet, 0, PAYSLIP * CHALLENGE_DAYS * 2);
    state.balance = clamp(state.balance, 0, CAP * 3);
    state.streak = clamp(state.streak, 0, CHALLENGE_DAYS);
    state.pendingClaims = clamp(state.pendingClaims, 0, CAP * 3);
    state.emblems = clamp(state.emblems, 0, 10000);
    state.redemptions = clamp(state.redemptions, 0, 10000);
    state.pendingGoal = state.pendingGoal === null ? null : clamp(state.pendingGoal, MIN_SAVE, PAYSLIP);
    ['participating', 'onboarded', 'finished', 'loggedInToday', 'emergencyUsed'].forEach(key => { state[key] = Boolean(state[key]); });
    state.history = Array.isArray(state.history) ? state.history.slice(-CHALLENGE_DAYS).map(v => clamp(v, 0, CAP * 3)) : [];
    state.ledger = Array.isArray(state.ledger) ? state.ledger.slice(0, 150) : [];
    const collection = state.collection && typeof state.collection === 'object' ? state.collection : {};
    state.collection = Object.fromEntries(Object.entries(collection)
      .filter(([id]) => EMBLEM_NAMES[id])
      .map(([id, count]) => [id, clamp(count, 0, CHALLENGE_DAYS)]));
    state.nets = Array.isArray(state.nets) ? state.nets.slice(-CHALLENGE_DAYS).map(v => clamp(v, 0, CAP)) : [];
    state.orbitaStreak = clamp(state.orbitaStreak, 0, CHALLENGE_DAYS);
    state.orbitaSinceWildcard = clamp(state.orbitaSinceWildcard, 0, 6);
    state.wildcards = clamp(state.wildcards, 0, 1);
    delete state.badges;
    return state;
  } catch (err) {
    console.error('[N0Loss demo] No se pudo recuperar el reto local:', err);
    return freshDemoState();
  }
}

let demoState = loadDemoState();
let activeAccount = null;
let onboardingStep = 0;
let lastCycleMessage = '';

const byId = id => document.getElementById(id);
const nEUR = value => `${fmt.format(Number.isFinite(value) ? value : 0)} nEUR`;
const formatPercent = value => `${Math.round(value * 100)}%`;

function saveDemoState() {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(demoState));
    return true;
  } catch (err) {
    console.error('[N0Loss demo] No se pudo guardar el reto local:', err);
    setStatus(byId('demo-auth-status'), 'El navegador no pudo guardar el reto. Podrás continuar, pero el progreso podría perderse al cerrar la página.', true);
    return false;
  }
}

function setStatus(element, message, isError = false) {
  if (!element) return;
  element.textContent = message;
  element.classList.toggle('is-error', isError);
  element.hidden = !message;
}

function averageLast(values, count) {
  const recent = values.slice(-count);
  return recent.length ? recent.reduce((sum, value) => sum + value, 0) / recent.length : 0;
}

function addLedger(type, amount) {
  demoState.ledger.unshift({ day: demoState.day, type, amount: round2(amount), balance: round2(demoState.balance) });
  demoState.ledger = demoState.ledger.slice(0, 150);
}

// Suma un emblema a la colección y al saldo. Los hitos solo se conceden una vez.
function awardEmblem(id) {
  if (!EMBLEM_NAMES[id]) return false;
  if (HITOS.has(id) && demoState.collection[id]) return false;
  demoState.collection[id] = (demoState.collection[id] || 0) + 1;
  demoState.emblems += 1;
  return true;
}

// ---------------------------------------------------------------------------
// Estimador de la liga: quienes cumplen su objetivo empatan arriba y se reparten
// a partes iguales el peso de los puestos que ocupan (los puestos fuera del 20%
// pesan 0; si son más que el corte, entran todos y comparten la bolsa completa).
// ---------------------------------------------------------------------------
function estimateLeague() {
  const users = clamp(byId('league-users').value, 1, 100000);
  const average = clamp(byId('league-average').value, MIN_LEAGUE_BALANCE, CAP);
  const compliersPct = clamp(byId('league-compliers').value, 1, 100);
  const winners = Math.ceil(users * 0.20);
  const compliers = Math.max(1, Math.round(users * compliersPct / 100));
  const monthlyPool = users * average * (demoState.apr / 100) * 0.95 / 12 * 0.30;
  const weight = rank => (winners === 1 ? 5 : 5 - 4 * (rank - 1) / (winners - 1));
  let totalWeight = 0;
  for (let rank = 1; rank <= winners; rank += 1) totalWeight += weight(rank);
  let tiedWeight = 0;
  for (let rank = 1; rank <= Math.min(compliers, winners); rank += 1) tiedWeight += weight(rank);
  const raw = monthlyPool * tiedWeight / totalWeight / compliers;
  const ownAverage = averageLast(demoState.history, 3);
  const limit = ownAverage || average;
  const allocation = Math.min(raw, limit);
  return { users, winners, compliers, monthlyPool, raw, allocation, reserve: Math.max(raw - allocation, 0) };
}

function isEligible() {
  return demoState.participating && demoState.daysClosed >= 3 &&
    averageLast(demoState.history, 3) >= MIN_LEAGUE_BALANCE;
}

// ---------------------------------------------------------------------------
// Acciones del día
// ---------------------------------------------------------------------------
function requireOpenChallenge() {
  if (!demoState.finished) return true;
  lastCycleMessage = 'El reto ha terminado. Reclama tus asignaciones o reinícialo para probar otra estrategia.';
  renderDemo();
  return false;
}

function loginDay() {
  if (!requireOpenChallenge()) return;
  if (demoState.loggedInToday) {
    lastCycleMessage = 'Ya has cobrado la nómina de hoy.';
  } else {
    demoState.loggedInToday = true;
    demoState.wallet += PAYSLIP;
    addLedger('Nómina de prueba', PAYSLIP);
    lastCycleMessage = `Has entrado el día ${demoState.day}: +${nEUR(PAYSLIP)} en tu wallet. Tu objetivo de hoy es ahorrar ${nEUR(demoState.goal)} netos.`;
  }
  saveDemoState();
  renderDemo();
}

function deposit() {
  if (!requireOpenChallenge()) return;
  const wanted = clamp(byId('demo-deposit-amount').value, 0, PAYSLIP * CHALLENGE_DAYS);
  const room = Math.max(CAP - demoState.balance, 0);
  const amount = round2(Math.min(wanted, demoState.wallet, room));
  if (amount <= 0) {
    lastCycleMessage = room <= 0
      ? 'Tu ahorro está en el tope de 1.000 nEUR. Mientras no retires, cada día cuenta como cumplido.'
      : demoState.wallet <= 0
        ? 'No tienes nEUR en tu wallet. Entra hoy para cobrar la nómina.'
        : 'Introduce una cantidad mayor que cero.';
    renderDemo();
    return;
  }
  demoState.wallet -= amount;
  demoState.balance += amount;
  demoState.dayDeposits += amount;
  addLedger('Aportación a tu ahorro', amount);
  lastCycleMessage = `Has pasado ${nEUR(amount)} a tu ahorro.${amount < wanted && room <= amount ? ' Has llegado al tope.' : ''}`;
  saveDemoState();
  renderDemo();
}

function withdraw(emergency) {
  if (!requireOpenChallenge()) return;
  if (emergency && demoState.emergencyUsed) {
    lastCycleMessage = 'Ya has usado la única retirada de emergencia del reto.';
    renderDemo();
    return;
  }
  const amount = round2(emergency ? demoState.balance * 0.25 : Math.min(100, demoState.balance));
  if (amount <= 0) {
    lastCycleMessage = 'No tienes ahorro que retirar.';
    renderDemo();
    return;
  }
  if (emergency) {
    demoState.recoverTo = Math.max(demoState.recoverTo, demoState.balance);
    demoState.emergencyUsed = true;
  } else {
    demoState.dayWithdrawals += amount;
  }
  demoState.balance -= amount;
  demoState.wallet += amount;
  addLedger(emergency ? 'Retirada de emergencia' : 'Retirada normal', -amount);
  lastCycleMessage = emergency
    ? `Retirada de emergencia de ${nEUR(amount)}. No rompe tu constancia, pero lo que reingreses no contará como ahorro nuevo hasta volver a ${nEUR(demoState.recoverTo)}.`
    : `Retirada de ${nEUR(amount)}. Se descuenta de tu ahorro neto de hoy y, si el neto queda negativo, reinicia la constancia.`;
  saveDemoState();
  renderDemo();
}

function closeDay(skipped = false) {
  if (!requireOpenChallenge()) return;
  const s = demoState;
  if (skipped && s.loggedInToday) {
    lastCycleMessage = 'Hoy ya has entrado. Cierra el día normalmente.';
    renderDemo();
    return;
  }
  const net = s.dayDeposits - s.dayWithdrawals;
  const netWithdrawal = net < 0;
  // Tras una emergencia, lo reingresado no cuenta hasta recuperar el saldo previo.
  let counted = net;
  if (s.recoverTo > 0) {
    counted = Math.max(0, Math.min(net, s.balance - s.recoverTo));
    if (s.balance >= s.recoverTo) s.recoverTo = 0;
  }
  const atCap = s.balance >= CAP - MIN_SAVE && !netWithdrawal;
  s.periodsWithoutNetWithdrawal = netWithdrawal ? 0 : s.periodsWithoutNetWithdrawal + 1;
  const met = counted >= MIN_SAVE || atCap;
  s.streak = met ? s.streak + 1 : 0;
  const goalMet = atCap || counted >= s.goal;
  if (goalMet) s.daysMet += 1;

  const tenure = s.daysClosed + 1;
  const C = Math.min(s.periodsWithoutNetWithdrawal / Math.min(tenure, 12), 1);
  const A = atCap ? 1 : Math.max(0, Math.min(counted / s.goal, 1));
  const R = Math.min(s.streak, 24) / 24;
  s.lastScore = { C, A, R, total: 0.5 * C + 0.35 * A + 0.15 * R, atCap, counted, goal: s.goal };

  // Datos para los emblemas, antes de sumar el rendimiento del día.
  const planPct = atCap ? 100 : counted / s.goal * 100;
  const previousAverage = averageLast(s.history, 3);
  const noDrop = !s.history.length || s.balance >= previousAverage;
  const orbitaLevel = !noDrop ? null : planPct >= 100 ? 'orbita-100' : planPct >= 75 ? 'orbita-75' : null;
  // Ascenso: frente al MEJOR de los 3 periodos anteriores y sin retiradas netas en
  // esa ventana ni hoy, para que no se pueda provocar una «mejora» retirando antes.
  const priorNets = s.nets.slice(-3);
  const priorBest = priorNets.length === 3 ? Math.max(...priorNets) : 0;
  const cleanWindow = s.periodsWithoutNetWithdrawal >= 4;
  const ascensoLevel = priorBest > 0 && cleanWindow
    ? (counted >= priorBest * 1.25 ? 'ascenso-25' : counted >= priorBest * 1.10 ? 'ascenso-10' : null)
    : null;
  s.nets.push(Math.max(counted, 0));
  s.nets = s.nets.slice(-CHALLENGE_DAYS);
  // Constelación: días seguidos a nivel Órbita. Cada 6 seguidos ganas 1 comodín
  // (máximo 1 guardado). Un día sin Órbita y sin retirada neta lo gasta
  // automáticamente: la racha sigue y ese día queda como estrella hueca.
  let usedWildcard = false;
  if (orbitaLevel) {
    s.orbitaStreak += 1;
    s.orbitaSinceWildcard += 1;
    if (s.orbitaSinceWildcard >= 6) {
      s.wildcards = 1;
      s.orbitaSinceWildcard = 0;
    }
  } else if (s.wildcards > 0 && !netWithdrawal && s.orbitaStreak > 0) {
    s.wildcards = 0;
    s.orbitaStreak += 1;
    usedWildcard = true;
  } else {
    s.orbitaStreak = 0;
    s.orbitaSinceWildcard = 0;
  }

  // Rendimiento simulado del "mes" (se reinvierte; puede superar el tope).
  const generated = s.balance * (s.apr / 100) * 0.95 / 12;
  const userPart = generated * 0.60;
  s.balance += userPart;
  s.grossYield += generated;
  s.userYield += userPart;
  s.poolYield += generated * 0.30;
  s.opsYield += generated * 0.10;
  if (userPart > 0) addLedger('Tu parte de lo generado', userPart);
  s.history.push(s.balance);
  s.daysClosed += 1;

  let message = skipped
    ? `Día ${s.day} cerrado sin entrar: no has cobrado la nómina y tu racha se corta.`
    : `Día ${s.day} cerrado: ahorro neto contado ${nEUR(counted)}${atCap ? ' (a tope: día cumplido)' : ''}, puntuación ${s.lastScore.total.toFixed(2).replace('.', ',')}.`;
  // Cierre de liga: en una liga donde muchos cumplen, solo quien cumple su
  // objetivo sin retirar empata arriba y clasifica.
  if (isEligible()) {
    if (C === 1 && A === 1) {
      const estimate = estimateLeague();
      if (estimate.allocation > 0) {
        s.pendingClaims += estimate.allocation;
        addLedger('Asignación pendiente de reclamar', estimate.allocation);
        message += ` Clasificas en el empate de quienes cumplen: ${nEUR(estimate.allocation)} por reclamar.`;
      }
    } else {
      message += ' Hoy no cumples tu objetivo sin retirar: en este escenario no clasificas.';
    }
  } else if (s.participating && s.daysClosed < 3) {
    message += ` Podrás clasificar desde el tercer día (te ${3 - s.daysClosed === 1 ? 'falta 1' : `faltan ${3 - s.daysClosed}`}).`;
  }

  // Emblemas. Órbita y Ascenso los recibe todo el mundo, clasifique o no; solo
  // «A un paso» es exclusivo de quien no clasifica (no se calcula en esta demo).
  const earned = [];
  if (!skipped) earned.push('fundador');
  if (counted >= MIN_SAVE || atCap) earned.push('punto-de-partida');
  [3, 6, 12, 24].forEach(n => { if (s.orbitaStreak >= n) earned.push(`constelacion-${n}`); });
  if (orbitaLevel) earned.push(orbitaLevel);
  if (ascensoLevel) earned.push(ascensoLevel);
  const awarded = earned.filter(awardEmblem);
  if (awarded.length) message += ` Emblemas de ejemplo: ${awarded.map(id => `«${EMBLEM_NAMES[id]}»`).join(', ')} (+${awarded.length}).`;
  if (usedWildcard) message += ' Hoy no llegas a Órbita, pero usas tu comodín: tu Constelación sigue.';

  if (s.day >= CHALLENGE_DAYS) {
    s.finished = true;
    message += ` Reto terminado: has cumplido tu objetivo ${s.daysMet} de ${CHALLENGE_DAYS} días.`;
    if (s.daysMet >= CHALLENGE_DAYS_TO_COMPLETE && awardEmblem('temporada-reto-testnet')) {
      message += ' Consigues el emblema «Temporada · Reto de testnet» (+1).';
    } else if (s.daysMet < CHALLENGE_DAYS_TO_COMPLETE) {
      message += ` Para el emblema de Temporada hacían falta ${CHALLENGE_DAYS_TO_COMPLETE} días cumplidos.`;
    }
  } else {
    s.day += 1;
    if (s.pendingGoal !== null) {
      s.goal = s.pendingGoal;
      s.pendingGoal = null;
      message += ` Desde hoy tu objetivo es ${nEUR(s.goal)}.`;
    }
  }
  s.loggedInToday = false;
  s.dayDeposits = 0;
  s.dayWithdrawals = 0;
  lastCycleMessage = message;
  saveDemoState();
  renderDemo();
  if (!skipped) reportChallengeDay();
}

// Registra en el servidor que hoy has cerrado un periodo. El servidor cuenta como
// mucho un día natural por persona; a los 7 días, tu invitación cuenta para quien te invitó.
async function reportChallengeDay() {
  try {
    const response = await fetch(`${DEMO_API_BASE}/account/challenge/period`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: '{}',
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || 'No se pudo registrar el día del reto.');
    if (activeAccount) {
      activeAccount.challenge_days = result.challenge_days;
      activeAccount.challenge_days_required = result.challenge_days_required;
      activeAccount.founder_edition = result.founder_edition;
    }
    renderChallengeDays();
    renderBadges();
  } catch (err) {
    console.error('[N0Loss demo] No se pudo registrar el día del reto:', err);
  }
}

function renderChallengeDays() {
  const el = byId('demo-challenge-days');
  if (!el || !activeAccount) return;
  const days = Number(activeAccount.challenge_days) || 0;
  const required = Number(activeAccount.challenge_days_required) || 7;
  el.textContent = days >= required
    ? `Has completado ${days} días reales del reto: si alguien te invitó, tu invitación ya cuenta para esa persona.`
    : `Días reales del reto registrados: ${days} de ${required}. Al llegar a ${required}, tu invitación contará para quien te invitó. Solo cuenta un día por fecha, aunque cierres varios periodos seguidos en la demo.`;
}

function claimAllocations() {
  const amount = round2(demoState.pendingClaims);
  if (amount <= 0) return;
  demoState.balance += amount;
  demoState.claimedTotal += amount;
  demoState.pendingClaims = 0;
  addLedger('Asignación reclamada', amount);
  lastCycleMessage = `Has reclamado ${nEUR(amount)}. Se suman a tu ahorro, aunque superen el tope, y no reducen tu puntuación de los días siguientes.`;
  saveDemoState();
  renderDemo();
}

function changeGoal() {
  const status = byId('goal-status');
  const next = clamp(byId('demo-new-goal').value, MIN_SAVE, PAYSLIP);
  const daysSince = demoState.day - demoState.goalChangedDay;
  if (daysSince < GOAL_CHANGE_EVERY) {
    setStatus(status, `Podrás cambiar tu objetivo dentro de ${GOAL_CHANGE_EVERY - daysSince} ${GOAL_CHANGE_EVERY - daysSince === 1 ? 'día' : 'días'}.`, true);
    return;
  }
  if (next === demoState.goal) {
    setStatus(status, 'Ese ya es tu objetivo actual.', true);
    return;
  }
  demoState.pendingGoal = next;
  demoState.goalChangedDay = demoState.day;
  saveDemoState();
  setStatus(status, `Tu objetivo pasará a ${nEUR(next)} desde el día siguiente.`);
  renderDemo();
}

// ---------------------------------------------------------------------------
// Pintado
// ---------------------------------------------------------------------------
function renderScore() {
  const score = demoState.lastScore;
  byId('score-consistency').textContent = score ? formatPercent(score.C) : '—';
  byId('score-saving').textContent = score ? formatPercent(score.A) : '—';
  byId('score-streak').textContent = score ? formatPercent(score.R) : '—';
  byId('score-total').textContent = score ? `${score.total.toFixed(2).replace('.', ',')} / 1` : '—';
  byId('demo-score-note').textContent = !score
    ? 'Cierra tu primer día para ver tu puntuación.'
    : score.atCap
      ? 'Estás a tope: el día cuenta como cumplido y tu ahorro nuevo vale el 100%.'
      : `Ahorro neto contado: ${nEUR(score.counted)} frente a tu objetivo de ${nEUR(score.goal)}. Ahorrar por encima del objetivo no lo sube.`;
}

function renderEstimate() {
  const estimate = estimateLeague();
  byId('league-winners').textContent = `${estimate.winners.toLocaleString('es-ES')} de ${estimate.users.toLocaleString('es-ES')}`;
  byId('league-pool').textContent = nEUR(estimate.monthlyPool);
  byId('league-allocation').textContent = `${nEUR(estimate.allocation)} (${estimate.compliers.toLocaleString('es-ES')} empatados)`;
  byId('league-reserve').textContent = nEUR(estimate.reserve);
  byId('demo-join-league').textContent = demoState.participating ? 'Pausar participación' : 'Reanudar participación';
}

// Fundador con número de edición: se parte de la plantilla y se cambian la fase,
// el número y el id del arco de texto. Se pinta como imagen (data URL), sin innerHTML.
let founderTemplate = null;
async function loadFounderTemplate() {
  try {
    const response = await fetch('/emblemas/fundador-edicion-ejemplo.svg');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    founderTemplate = await response.text();
    renderBadges();
  } catch (err) {
    console.error('[N0Loss demo] No se pudo cargar el emblema Fundador con edición:', err);
  }
}

function founderEditionUrl(edition) {
  if (!founderTemplate || !Number.isInteger(edition) || edition < 1) return null;
  const number = String(edition).padStart(4, '0');
  const svg = founderTemplate
    .split('fundador-arco-ejemplo').join('fundador-arco-demo')
    .split('FUNDADOR · BETA').join('FUNDADOR · TESTNET')
    .split('Nº 0042').join(`Nº ${number}`)
    .split('Fundador BETA, edición 0042').join(`Fundador TESTNET, edición ${number}`);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Una tarjeta por emblema: muestra el nivel más alto conseguido o la variante bloqueada.
function renderBadges() {
  const collection = demoState.collection;
  byId('demo-badges').replaceChildren(...EMBLEM_GROUPS.map(group => {
    const owned = group.levels.filter(id => collection[id]);
    const best = owned[owned.length - 1] || null;
    const total = owned.reduce((sum, id) => sum + collection[id], 0);
    const card = document.createElement('article');
    card.className = `demo-badge-card${best ? ' is-unlocked' : ''}`;
    const img = document.createElement('img');
    const editionUrl = group.group === 'fundador' && best ? founderEditionUrl(activeAccount?.founder_edition) : null;
    img.src = editionUrl || `/emblemas/${best || `${group.group}-bloqueado`}.svg`;
    img.width = 56;
    img.height = 56;
    img.alt = '';
    img.loading = 'lazy';
    const title = document.createElement('strong');
    title.textContent = editionUrl
      ? `Fundador · Testnet Nº ${String(activeAccount.founder_edition).padStart(4, '0')}`
      : best ? `${EMBLEM_NAMES[best]} · ${group.kind.toLowerCase()}` : `${group.title} · ${group.kind.toLowerCase()}`;
    const description = document.createElement('span');
    description.textContent = group.description;
    const state = document.createElement('small');
    state.textContent = group.demo === false
      ? 'No disponible en esta simulación'
      : best
        ? (group.kind === 'Mensual' ? `Conseguido ${total} ${total === 1 ? 'vez' : 'veces'} en esta simulación` : 'Conseguido en esta simulación')
        : 'Pendiente';
    card.append(img, title, description, state);
    return card;
  }));
}

function renderChart() {
  const chart = byId('demo-chart');
  const values = demoState.history;
  if (!values.length) {
    const empty = document.createElement('p');
    empty.className = 'demo-chart-empty';
    empty.textContent = 'El gráfico aparecerá al cerrar el primer día.';
    chart.replaceChildren(empty);
    return;
  }
  const max = Math.max(...values, 1);
  chart.replaceChildren(...values.map((value, index) => {
    const column = document.createElement('div');
    column.className = 'demo-chart-column';
    const bar = document.createElement('span');
    bar.className = 'demo-chart-bar';
    bar.style.setProperty('--bar-height', `${Math.max(4, value / max * 100)}%`);
    bar.title = `Día ${index + 1}: ${nEUR(value)}`;
    const label = document.createElement('small');
    label.textContent = String(index + 1);
    column.append(bar, label);
    return column;
  }));
}

function renderLedger() {
  const body = byId('demo-ledger');
  if (!demoState.ledger.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 4;
    cell.textContent = 'Todavía no hay movimientos simulados.';
    row.append(cell);
    body.replaceChildren(row);
    return;
  }
  body.replaceChildren(...demoState.ledger.map(item => {
    const row = document.createElement('tr');
    [String(item.day), item.type, nEUR(item.amount), nEUR(item.balance)].forEach(value => {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    });
    return row;
  }));
}

function renderDemo() {
  const s = demoState;
  byId('demo-balance').textContent = nEUR(s.balance);
  byId('demo-cap-note').textContent = s.balance >= CAP - MIN_SAVE ? 'a tope: cada día cuenta como cumplido' : `tope de ${nEUR(CAP)}`;
  byId('demo-wallet').textContent = nEUR(s.wallet);
  byId('demo-day').textContent = s.finished ? 'Terminado' : `${s.day} / ${CHALLENGE_DAYS}`;
  byId('demo-streak').textContent = `Racha: ${s.streak} ${s.streak === 1 ? 'día' : 'días'} · cumplidos: ${s.daysMet}`;
  byId('demo-emblem-count').textContent = String(s.emblems);
  byId('demo-cycle-title').textContent = s.finished ? 'Reto terminado' : `Día ${s.day} · equivale al mes ${s.day}`;
  byId('demo-goal-pill').textContent = `Objetivo: ${nEUR(s.goal)}${s.pendingGoal !== null ? ` → ${nEUR(s.pendingGoal)} mañana` : ''}`;
  byId('demo-cycle-description').textContent = s.finished
    ? `Has terminado el reto con ${nEUR(s.balance)} ahorrados y ${s.daysMet} días cumplidos.`
    : s.loggedInToday
      ? `Has cobrado la nómina de hoy. Pasa al menos ${nEUR(s.goal)} a tu ahorro y cierra el día.`
      : 'Entra para cobrar la nómina de prueba del día. Si no entras, no la recibes y la racha se corta.';
  const net = s.dayDeposits - s.dayWithdrawals;
  byId('demo-today-net').textContent = nEUR(net);
  byId('demo-pending-claim').textContent = nEUR(s.pendingClaims);
  byId('demo-split-user').textContent = nEUR(s.userYield);
  byId('demo-split-pool').textContent = nEUR(s.poolYield);
  byId('demo-split-ops').textContent = nEUR(s.opsYield);
  byId('demo-claim').disabled = s.pendingClaims <= 0;
  byId('demo-login-day').disabled = s.finished || s.loggedInToday;
  byId('demo-skip-day').disabled = s.finished || s.loggedInToday;
  byId('demo-deposit').disabled = s.finished || s.wallet <= 0 || s.balance >= CAP;
  byId('demo-close-day').disabled = s.finished || !s.loggedInToday;
  byId('demo-withdraw-100').disabled = s.finished || s.balance <= 0;
  byId('demo-withdraw-emergency').disabled = s.finished || s.balance <= 0 || s.emergencyUsed;
  byId('demo-withdraw-emergency').textContent = s.emergencyUsed ? 'Emergencia ya usada' : 'Simular emergencia (25%)';
  setStatus(byId('demo-cycle-status'), lastCycleMessage);
  renderChart();
  renderLedger();
  renderScore();
  renderEstimate();
  renderBadges();
}

function showTab(name) {
  document.querySelectorAll('[data-demo-panel]').forEach(panel => {
    panel.hidden = panel.dataset.demoPanel !== name;
  });
  document.querySelectorAll('[data-demo-tab]').forEach(tab => {
    const selected = tab.dataset.demoTab === name;
    tab.classList.toggle('is-active', selected);
    if (tab.classList.contains('demo-tab')) tab.setAttribute('aria-current', selected ? 'page' : 'false');
  });
}

function setAppMode(onboarded) {
  byId('demo-onboarding').hidden = onboarded;
  byId('demo-dashboard').hidden = !onboarded;
  if (onboarded) {
    showTab('overview');
    byId('demo-deposit-amount').value = String(demoState.goal);
    byId('demo-new-goal').value = String(demoState.goal);
    renderDemo();
  }
}

function updateOnboarding() {
  document.querySelectorAll('[data-onboarding-step]').forEach(step => {
    step.hidden = Number(step.dataset.onboardingStep) !== onboardingStep;
  });
  byId('onboarding-step-label').textContent = `Paso ${onboardingStep + 1} de 3`;
  byId('onboarding-progress-fill').style.width = `${(onboardingStep + 1) / 3 * 100}%`;
  byId('onboarding-title').textContent = onboardingStep === 2 ? 'Tu reto está listo' : 'Prepara tu reto de 30 días';
  byId('onboarding-back').disabled = onboardingStep === 0;
  byId('onboarding-next').textContent = onboardingStep === 2 ? 'Empezar el reto →' : 'Continuar →';
  if (onboardingStep === 2) {
    const goal = clamp(byId('setup-goal-daily').value, MIN_SAVE, PAYSLIP);
    const target = clamp(byId('setup-target').value, 100, CAP);
    const apr = clamp(byId('setup-apr').value, 0, 20);
    const participating = byId('setup-participation').checked;
    byId('onboarding-summary').textContent =
      `Objetivo diario: ${nEUR(goal)} · meta total: ${nEUR(target)} · rendimiento supuesto: ${apr}% anual · liga: ${participating ? 'participas' : 'no participas'} · duración: ${CHALLENGE_DAYS} días.`;
  }
  setStatus(byId('onboarding-status'), '');
}

function startChallenge() {
  demoState = freshDemoState();
  demoState.onboarded = true;
  demoState.goal = clamp(byId('setup-goal-daily').value, MIN_SAVE, PAYSLIP);
  demoState.target = clamp(byId('setup-target').value, 100, CAP);
  demoState.apr = clamp(byId('setup-apr').value, 0, 20);
  demoState.participating = byId('setup-participation').checked;
  onboardingStep = 0;
  lastCycleMessage = 'Reto iniciado. Entra hoy para cobrar tu primera nómina de prueba.';
  saveDemoState();
  setAppMode(true);
}

async function loadReferrals() {
  const codeEl = byId('demo-ref-code');
  const status = byId('demo-referral-status');
  const copy = byId('demo-copy-referral');
  const code = activeAccount?.ref_code;
  if (!code) {
    codeEl.textContent = 'No disponible todavía';
    setStatus(status, 'No pudimos cargar tu código. Recarga la página para volver a intentarlo.', true);
    copy.disabled = true;
    return;
  }
  codeEl.textContent = code;
  copy.disabled = false;
  copy.addEventListener('click', async () => {
    const link = `${location.origin}/?invita=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(link);
      setStatus(status, 'Enlace de invitación copiado.');
    } catch (err) {
      console.error('[N0Loss demo] No se pudo copiar el enlace:', err);
      setStatus(status, `Copia este enlace: ${link}`);
    }
  }, { once: true });

  try {
    const response = await fetch(`${DEMO_API_BASE}/waitlist/referral?code=${encodeURIComponent(code)}`);
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || 'No se pudo consultar la actividad de invitación.');
    setStatus(status, `Invitaciones válidas: ${Number(result.invited).toLocaleString('es-ES')}. Cuenta cada persona que se registra con tu código, confirma su email y completa 7 días reales del reto.`);
  } catch (err) {
    console.error('[N0Loss demo] No se pudo consultar el código de invitación:', err);
    setStatus(status, `Tu código está listo, pero no se pudo cargar su actividad: ${err.message}`, true);
  }
}

function renderApp() {
  byId('demo-user-email').textContent = activeAccount.email;
  byId('demo-app').hidden = false;
  byId('demo-auth-status').hidden = true;
  if (demoState.onboarded) {
    setAppMode(true);
  } else {
    setAppMode(false);
    byId('setup-goal-daily').value = String(demoState.goal);
    byId('setup-target').value = String(demoState.target);
    byId('setup-apr').value = String(demoState.apr);
    byId('setup-participation').checked = demoState.participating;
    updateOnboarding();
  }
  renderChallengeDays();
  loadReferrals();
}

function wireDemo() {
  byId('onboarding-back').addEventListener('click', () => {
    onboardingStep = Math.max(0, onboardingStep - 1);
    updateOnboarding();
  });
  byId('onboarding-next').addEventListener('click', () => {
    const activeStep = document.querySelector(`[data-onboarding-step="${onboardingStep}"]`);
    const invalidInput = activeStep?.querySelector(':invalid');
    if (invalidInput) {
      invalidInput.reportValidity();
      return;
    }
    if (onboardingStep < 2) {
      onboardingStep += 1;
      updateOnboarding();
    } else {
      startChallenge();
    }
  });
  byId('demo-login-day').addEventListener('click', loginDay);
  byId('demo-skip-day').addEventListener('click', () => closeDay(true));
  byId('demo-deposit').addEventListener('click', deposit);
  byId('demo-close-day').addEventListener('click', () => closeDay(false));
  byId('demo-claim').addEventListener('click', claimAllocations);
  byId('demo-withdraw-100').addEventListener('click', () => withdraw(false));
  byId('demo-withdraw-emergency').addEventListener('click', () => withdraw(true));
  byId('demo-change-goal').addEventListener('click', changeGoal);
  byId('demo-join-league').addEventListener('click', () => {
    demoState.participating = !demoState.participating;
    setStatus(byId('league-status'), demoState.participating
      ? 'Has reanudado tu participación; cuenta desde el próximo cierre.'
      : 'Has pausado tu participación; tu ahorro y tu parte de lo generado no cambian.');
    saveDemoState();
    renderDemo();
  });
  byId('demo-reset').addEventListener('click', () => {
    demoState = freshDemoState();
    lastCycleMessage = '';
    onboardingStep = 0;
    saveDemoState();
    setAppMode(false);
    updateOnboarding();
  });
  ['league-users', 'league-average', 'league-compliers'].forEach(id =>
    byId(id).addEventListener('input', renderEstimate));
  byId('demo-redeem').addEventListener('click', () => {
    const status = byId('emblem-status');
    if (demoState.emblems < EMBLEM_COST) {
      setStatus(status, `Te faltan ${EMBLEM_COST - demoState.emblems} emblemas de ejemplo. Sigue ahorrando para desbloquear más hitos.`, true);
      return;
    }
    demoState.emblems -= EMBLEM_COST;
    demoState.redemptions += 1;
    saveDemoState();
    renderDemo();
    setStatus(status, `Canje simulado: se han restado ${EMBLEM_COST} emblemas ficticios. No se ha generado ningún descuento ni beneficio real.`);
  });
  document.querySelectorAll('[data-demo-tab]').forEach(tab => tab.addEventListener('click', event => {
    showTab(event.currentTarget.dataset.demoTab);
  }));
  byId('demo-logout').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const response = await fetch(`${DEMO_API_BASE}/account/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: '{}',
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'No se pudo cerrar la sesión.');
      location.replace('/cuenta?next=%2Fdemo');
    } catch (err) {
      console.error('[N0Loss demo] No se pudo cerrar la sesión en el servidor:', err);
      setStatus(byId('demo-auth-status'), 'No pudimos cerrar tu sesión. Comprueba tu conexión e inténtalo de nuevo.', true);
      button.disabled = false;
    }
  });
}

async function initProductDemo() {
  const root = byId('demo-app');
  if (!root) return;
  wireDemo();
  try {
    const response = await fetch(`${DEMO_API_BASE}/account/me`, { credentials: 'include' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || 'No se pudo comprobar la sesión.');
    if (!result.authenticated) {
      location.replace('/cuenta?next=%2Fdemo');
      return;
    }
    activeAccount = {
      email: result.email,
      ref_code: result.ref_code,
      challenge_days: result.challenge_days,
      challenge_days_required: result.challenge_days_required,
      founder_edition: result.founder_edition,
    };
    renderApp();
    loadFounderTemplate();
  } catch (err) {
    console.error('[N0Loss demo] No se pudo verificar el acceso:', err);
    setStatus(byId('demo-auth-status'), 'No pudimos verificar tu sesión. Comprueba tu conexión e inténtalo de nuevo o inicia sesión.', true);
    const link = document.createElement('a');
    link.href = '/cuenta?next=%2Fdemo';
    link.textContent = ' Iniciar sesión';
    byId('demo-auth-status').append(link);
  }
}

document.addEventListener('DOMContentLoaded', initProductDemo);
