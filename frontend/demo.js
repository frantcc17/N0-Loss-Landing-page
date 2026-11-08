'use strict';

const DEMO_API_BASE = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:3000/api'
  : '/api';
const DEMO_STORAGE_KEY = 'n0loss_demo_scenario_v1';
const euro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });
const clamp = (value, min, max) => Math.min(Math.max(Number(value) || 0, min), max);
const freshDemoState = () => ({
  onboarded: false,
  initialBalance: 250,
  contribution: 50,
  goal: 1000,
  apr: 4.5,
  horizon: 12,
  participating: true,
  balance: 250,
  month: 0,
  grossYield: 0,
  userYield: 0,
  poolYield: 0,
  opsYield: 0,
  totalAllocations: 0,
  monthsWithoutWithdrawal: 0,
  streak: 0,
  monthsSinceAllocation: null,
  emergencyUsed: false,
  contributions: [],
  history: [],
  ledger: [],
  badges: [],
  emblems: 0,
  redemptions: 0,
  pendingAllocation: null,
  lastClosedMonth: 0,
});

function loadDemoState() {
  try {
    const stored = JSON.parse(localStorage.getItem(DEMO_STORAGE_KEY) || 'null');
    if (!stored || typeof stored !== 'object') return freshDemoState();
    const state = { ...freshDemoState(), ...stored };
    state.initialBalance = clamp(state.initialBalance, 0, 1000);
    state.contribution = clamp(state.contribution, 0, 1000);
    state.goal = clamp(state.goal, 50, 10000);
    state.apr = clamp(state.apr, 0, 20);
    state.horizon = clamp(state.horizon, 3, 36);
    state.month = clamp(state.month, 0, state.horizon);
    state.balance = clamp(state.balance, 0, 1000000);
    state.emblems = clamp(state.emblems, 0, 10000);
    state.redemptions = clamp(state.redemptions, 0, 10000);
    state.lastClosedMonth = clamp(state.lastClosedMonth, 0, 36);
    state.participating = Boolean(state.participating);
    state.onboarded = Boolean(state.onboarded);
    state.contributions = Array.isArray(state.contributions) ? state.contributions.slice(-36).map(v => clamp(v, 0, 1000)) : [];
    state.history = Array.isArray(state.history) ? state.history.slice(-36).map(v => clamp(v, 0, 1000000)) : [];
    state.ledger = Array.isArray(state.ledger) ? state.ledger.slice(-100) : [];
    state.badges = Array.isArray(state.badges) ? state.badges.filter(v => typeof v === 'string') : [];
    return state;
  } catch (err) {
    console.error('[N0Loss demo] No se pudo recuperar el escenario local:', err);
    return freshDemoState();
  }
}

let demoState = loadDemoState();
let activeAccount = null;
let onboardingStep = 0;
let lastCycleMessage = '';
let currentEstimate = null;

const byId = id => document.getElementById(id);
const formatEuro = value => euro.format(Number.isFinite(value) ? value : 0);
const formatPercent = value => `${Math.round(value * 100)}%`;

function saveDemoState() {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(demoState));
    return true;
  } catch (err) {
    console.error('[N0Loss demo] No se pudo guardar el escenario local:', err);
    setStatus(byId('demo-auth-status'), 'El navegador no pudo guardar este escenario. Podrás continuar, pero el progreso podría perderse al cerrar la página.', true);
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

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computeScore() {
  if (!demoState.month) return { consistency: 0, saving: 0, streak: 0, base: 0, adjusted: 0, factor: 1 };
  const consistency = Math.min(demoState.monthsWithoutWithdrawal / Math.min(demoState.month, 12), 1);
  const priorContributions = demoState.contributions.slice(-7, -1);
  const target = Math.max(median(priorContributions), 30);
  const latest = demoState.contributions[demoState.contributions.length - 1] || 0;
  const saving = Math.min(latest / target, 1);
  const streak = Math.min(demoState.streak, 24) / 24;
  const base = 0.5 * consistency + 0.35 * saving + 0.15 * streak;
  const factor = demoState.monthsSinceAllocation === 1 ? 0.3
    : demoState.monthsSinceAllocation === 2 ? 0.6 : 1;
  return { consistency, saving, streak, base, adjusted: base * factor, factor };
}

function eligibleForLeague() {
  const average = averageLast(demoState.history, 3);
  return demoState.participating && demoState.month >= 3 && average >= 50 && average <= 1000;
}

function unlockBadge(id, label) {
  if (demoState.badges.includes(id)) return '';
  demoState.badges.push(id);
  demoState.emblems += 1;
  return `Has desbloqueado el emblema de ejemplo «${label}».`;
}

function addLedger(type, amount) {
  demoState.ledger.unshift({
    month: demoState.month,
    type,
    amount: Math.round(amount * 100) / 100,
    balance: Math.round(demoState.balance * 100) / 100,
  });
  demoState.ledger = demoState.ledger.slice(0, 100);
}

function simulateMonth() {
  if (demoState.month >= demoState.horizon) {
    lastCycleMessage = `Has llegado a los ${demoState.horizon} meses elegidos. Reinicia el onboarding para probar otro escenario.`;
    renderDemo();
    return;
  }
  const before = demoState.balance;
  const generated = before * (demoState.apr / 100) * 0.95 / 12;
  const userPart = generated * 0.60;
  const leaguePart = generated * 0.30;
  const opsPart = generated * 0.10;
  const paidIn = Math.min(demoState.contribution, Math.max(1000 - before, 0));
  demoState.balance = before + userPart + paidIn;
  demoState.grossYield += generated;
  demoState.userYield += userPart;
  demoState.poolYield += leaguePart;
  demoState.opsYield += opsPart;
  demoState.month += 1;
  demoState.contributions.push(paidIn);
  demoState.streak = paidIn >= 30 ? demoState.streak + 1 : 0;
  demoState.monthsWithoutWithdrawal += 1;
  if (demoState.monthsSinceAllocation !== null) demoState.monthsSinceAllocation = Math.min(demoState.monthsSinceAllocation + 1, 3);
  if (demoState.month % 12 === 0) demoState.emergencyUsed = false;
  demoState.history.push(demoState.balance);
  addLedger('Aportación simulada', paidIn);
  addLedger('Tu parte hipotética de lo generado', userPart);
  if (paidIn < demoState.contribution) {
    lastCycleMessage = `El saldo inicial más la aportación alcanza el tope propuesto de 1.000 €; en este ejemplo solo se han añadido ${formatEuro(paidIn)}.`;
  } else {
    lastCycleMessage = `Mes ${demoState.month} simulado: se han añadido ${formatEuro(paidIn)} y tu parte hipotética del rendimiento es ${formatEuro(userPart)}.`;
  }
  if (demoState.month === 1) lastCycleMessage += ` ${unlockBadge('first-month', 'Primer paso')}`;
  if (demoState.streak >= 3) lastCycleMessage += ` ${unlockBadge('streak-3', 'Racha de 3 meses')}`;
  if (demoState.streak >= 6) lastCycleMessage += ` ${unlockBadge('streak-6', 'Racha de 6 meses')}`;
  if (demoState.streak >= 12) lastCycleMessage += ` ${unlockBadge('streak-12', 'Racha de 12 meses')}`;
  if (demoState.balance >= demoState.goal) lastCycleMessage += ` ${unlockBadge('goal', 'Objetivo alcanzado')}`;
  demoState.pendingAllocation = null;
  saveDemoState();
  renderDemo();
}

function estimateAllocation() {
  const users = clamp(byId('league-users').value, 1, 100000);
  const average = clamp(byId('league-average').value, 50, 1000);
  const winners = Math.ceil(users * 0.20);
  const position = clamp(byId('league-position').value, 1, winners);
  byId('league-position').max = String(winners);
  byId('league-position').value = String(position);
  const monthlyPool = users * average * (demoState.apr / 100) * 0.95 / 12 * 0.30;
  let weightSum = 0;
  for (let rank = 1; rank <= winners; rank += 1) {
    weightSum += winners === 1 ? 5 : 5 - 4 * (rank - 1) / (winners - 1);
  }
  const weight = winners === 1 ? 5 : 5 - 4 * (position - 1) / (winners - 1);
  const raw = monthlyPool * weight / weightSum;
  const allocation = Math.min(Math.max(raw, 0), demoState.balance);
  return { users, average, winners, position, monthlyPool, raw, allocation, reserve: raw - allocation };
}

function renderScore() {
  const score = computeScore();
  byId('score-consistency').textContent = formatPercent(score.consistency);
  byId('score-saving').textContent = formatPercent(score.saving);
  byId('score-streak').textContent = formatPercent(score.streak);
  byId('score-total').textContent = `${score.adjusted.toFixed(2).replace('.', ',')} / 1`;
  const note = score.factor < 1
    ? `Cooldown: reducción del ${formatPercent(1 - score.factor)} en la puntuación competitiva de este mes. No reduce la asignación estimada.`
    : 'Sin reducción por cooldown en este mes. El cooldown solo afecta a la puntuación competitiva, no al importe estimado.';
  byId('demo-cooldown-note').textContent = note;
}

function renderEstimate() {
  currentEstimate = estimateAllocation();
  byId('league-winners').textContent = `${currentEstimate.winners} de ${currentEstimate.users} (20%)`;
  byId('league-pool').textContent = formatEuro(currentEstimate.monthlyPool);
  byId('league-allocation').textContent = formatEuro(currentEstimate.allocation);
  byId('league-reserve').textContent = formatEuro(currentEstimate.reserve);
  const eligible = eligibleForLeague();
  const apply = byId('demo-apply-allocation');
  apply.disabled = !eligible || currentEstimate.allocation <= 0 ||
    !demoState.participating || demoState.pendingAllocation === null;
  apply.textContent = demoState.pendingAllocation !== null
    ? `Aplicar ${formatEuro(demoState.pendingAllocation)} al saldo simulado`
    : 'Simula el cierre mensual antes de aplicar';
  byId('demo-join-league').textContent = demoState.participating ? 'Pausar participación' : 'Reanudar participación';
}

function renderBadges() {
  const badges = [
    { id: 'first-month', title: 'Primer paso', description: 'Avanza el primer mes de simulación.' },
    { id: 'streak-3', title: 'Racha de 3 meses', description: 'Mantén tres meses seguidos una aportación de al menos 30 €.' },
    { id: 'streak-6', title: 'Racha de 6 meses', description: 'Mantén seis meses seguidos una aportación de al menos 30 €.' },
    { id: 'streak-12', title: 'Racha de 12 meses', description: 'Mantén doce meses seguidos una aportación de al menos 30 €.' },
    { id: 'goal', title: 'Objetivo alcanzado', description: 'Llega al objetivo que elegiste en el onboarding.' },
    { id: 'first-close', title: 'Primer cierre', description: 'Simula el cierre de una liga elegible.' },
  ];
  byId('demo-badges').replaceChildren(...badges.map(badge => {
    const unlocked = demoState.badges.includes(badge.id);
    const card = document.createElement('article');
    card.className = `demo-badge-card${unlocked ? ' is-unlocked' : ''}`;
    const mark = document.createElement('span');
    mark.className = 'demo-badge-mark';
    mark.textContent = unlocked ? '✓' : '·';
    const title = document.createElement('strong');
    title.textContent = badge.title;
    const description = document.createElement('span');
    description.textContent = badge.description;
    const state = document.createElement('small');
    state.textContent = unlocked ? 'Desbloqueado en esta simulación' : 'Pendiente';
    card.append(mark, title, description, state);
    return card;
  }));
}

function renderChart() {
  const chart = byId('demo-chart');
  const values = demoState.history.slice(-12);
  if (!values.length) {
    chart.replaceChildren();
    const empty = document.createElement('p');
    empty.className = 'demo-chart-empty';
    empty.textContent = 'El gráfico aparecerá al simular el primer mes.';
    chart.append(empty);
    return;
  }
  const max = Math.max(...values, 1);
  chart.replaceChildren(...values.map((value, index) => {
    const column = document.createElement('div');
    column.className = 'demo-chart-column';
    const bar = document.createElement('span');
    bar.className = 'demo-chart-bar';
    bar.style.setProperty('--bar-height', `${Math.max(4, value / max * 100)}%`);
    bar.title = `Mes ${demoState.month - values.length + index + 1}: ${formatEuro(value)}`;
    const month = document.createElement('small');
    month.textContent = String(demoState.month - values.length + index + 1);
    column.append(bar, month);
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
    [String(item.month), item.type, formatEuro(item.amount), formatEuro(item.balance)].forEach(value => {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    });
    return row;
  }));
}

function renderDemo() {
  byId('demo-balance').textContent = formatEuro(demoState.balance);
  byId('demo-user-yield').textContent = formatEuro(demoState.userYield);
  byId('demo-gross-yield').textContent = `Generación bruta estimada: ${formatEuro(demoState.grossYield)}`;
  byId('demo-month').textContent = String(demoState.month);
  byId('demo-streak').textContent = `Racha: ${demoState.streak} ${demoState.streak === 1 ? 'mes' : 'meses'}`;
  byId('demo-emblem-count').textContent = String(demoState.emblems);
  byId('demo-cycle-title').textContent = demoState.month < demoState.horizon ? `Mes ${demoState.month + 1} de ${demoState.horizon}` : 'Escenario completado';
  byId('demo-cycle-description').textContent =
    `Aportación mensual elegida: ${formatEuro(demoState.contribution)} · rendimiento anual supuesto: ${demoState.apr}% · saldo medio aproximado de los últimos meses: ${formatEuro(averageLast(demoState.history, 3))}.`;
  byId('demo-compound-summary').textContent =
    `Saldo inicial de ${formatEuro(demoState.initialBalance)} y ${demoState.month} meses simulados. Las aportaciones y tu parte hipotética de lo generado se mantienen en el saldo del ejemplo.`;
  byId('demo-split-user').textContent = formatEuro(demoState.userYield);
  byId('demo-split-pool').textContent = formatEuro(demoState.poolYield);
  byId('demo-split-ops').textContent = formatEuro(demoState.opsYield);
  byId('demo-advance').disabled = demoState.month >= demoState.horizon;
  byId('demo-close-cycle').disabled = !eligibleForLeague() ||
    !demoState.participating || demoState.lastClosedMonth === demoState.month;
  byId('demo-join-league').disabled = false;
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
    renderDemo();
  }
}

function updateOnboarding() {
  document.querySelectorAll('[data-onboarding-step]').forEach(step => {
    step.hidden = Number(step.dataset.onboardingStep) !== onboardingStep;
  });
  byId('onboarding-step-label').textContent = `Paso ${onboardingStep + 1} de 3`;
  byId('onboarding-progress-fill').style.width = `${(onboardingStep + 1) / 3 * 100}%`;
  byId('onboarding-title').textContent = onboardingStep === 2 ? 'Tu escenario está listo' : 'Prepara tu simulación';
  byId('onboarding-description').textContent = onboardingStep === 2
    ? 'Revisa los supuestos y empieza cuando quieras.'
    : 'Explora el recorrido de N0Loss con cifras hipotéticas que puedes cambiar.';
  byId('onboarding-back').disabled = onboardingStep === 0;
  byId('onboarding-next').textContent = onboardingStep === 2 ? 'Empezar onboarding →' : 'Continuar →';
  if (onboardingStep === 2) {
    const starting = clamp(byId('setup-balance').value, 0, 1000);
    const monthly = clamp(byId('setup-contribution').value, 0, 1000);
    const goal = clamp(byId('setup-goal').value, 50, 10000);
    const apr = clamp(byId('setup-apr').value, 0, 20);
    const months = clamp(byId('setup-months').value, 3, 36);
    byId('onboarding-summary').textContent =
      `Inicio: ${formatEuro(starting)} · aportación mensual: ${formatEuro(monthly)} · objetivo: ${formatEuro(goal)} · supuesto anual: ${apr}% · duración: ${months} meses.`;
  }
  setStatus(byId('onboarding-status'), '');
}

function startScenario() {
  demoState = freshDemoState();
  demoState.onboarded = true;
  demoState.initialBalance = clamp(byId('setup-balance').value, 0, 1000);
  demoState.balance = demoState.initialBalance;
  demoState.contribution = clamp(byId('setup-contribution').value, 0, 1000);
  demoState.goal = clamp(byId('setup-goal').value, 50, 10000);
  demoState.apr = clamp(byId('setup-apr').value, 0, 20);
  demoState.horizon = clamp(byId('setup-months').value, 3, 36);
  demoState.participating = byId('setup-participation').checked;
  onboardingStep = 0;
  saveDemoState();
  setAppMode(true);
}

function closeLeagueCycle() {
  if (!eligibleForLeague() || !demoState.participating) {
    lastCycleMessage = 'En este escenario hacen falta tres meses, 50 € de saldo medio mínimo y participación activa.';
    renderDemo();
    return;
  }
  if (demoState.lastClosedMonth === demoState.month) {
    lastCycleMessage = 'Este mes de simulación ya tiene un cierre. Avanza al mes siguiente para probar otro.';
    renderDemo();
    return;
  }
  currentEstimate = estimateAllocation();
  demoState.pendingAllocation = currentEstimate.allocation;
  demoState.lastClosedMonth = demoState.month;
  const unlock = unlockBadge('first-close', 'Primer cierre');
  lastCycleMessage = `Cierre hipotético del mes ${demoState.month}: en la posición de ejemplo ${currentEstimate.position} de ${currentEstimate.winners}, la asignación estimada sería ${formatEuro(currentEstimate.allocation)}. No es un resultado real ni garantizado.${unlock ? ` ${unlock}` : ''}`;
  saveDemoState();
  renderDemo();
  showTab('league');
}

function applyAllocation() {
  const amount = Math.min(Number(demoState.pendingAllocation) || 0, demoState.balance);
  if (!amount || !eligibleForLeague()) return;
  demoState.balance += amount;
  demoState.totalAllocations += amount;
  demoState.monthsSinceAllocation = 0;
  demoState.pendingAllocation = null;
  addLedger('Asignación de liga hipotética', amount);
  lastCycleMessage = `${formatEuro(amount)} añadidos al saldo de esta simulación. El cooldown reducirá solo la puntuación competitiva de los dos meses siguientes.`;
  saveDemoState();
  renderDemo();
}

function simulateWithdrawal(emergency) {
  if (emergency && demoState.emergencyUsed) {
    lastCycleMessage = 'Ya has usado la retirada de emergencia hipotética de este año de simulación.';
    renderDemo();
    return;
  }
  const amount = emergency ? demoState.balance * 0.25 : Math.min(100, demoState.balance);
  demoState.balance = Math.max(0, demoState.balance - amount);
  if (emergency) {
    demoState.emergencyUsed = true;
  } else {
    demoState.monthsWithoutWithdrawal = 0;
    demoState.streak = 0;
  }
  demoState.pendingAllocation = null;
  addLedger(emergency ? 'Retirada de emergencia simulada' : 'Retirada normal simulada', amount);
  lastCycleMessage = emergency
    ? `Retirada hipotética de ${formatEuro(amount)}. En este diseño de ejemplo, la excepción no reinicia la constancia.`
    : `Retirada hipotética de ${formatEuro(amount)}. En este ejemplo reinicia la constancia propuesta.`;
  saveDemoState();
  renderDemo();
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
    setStatus(status, `Invitaciones confirmadas: ${Number(result.invited).toLocaleString('es-ES')}. La clasificación de la lista de espera es independiente de esta simulación.`);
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
    updateOnboarding();
    byId('setup-balance').value = String(demoState.initialBalance);
    byId('setup-contribution').value = String(demoState.contribution);
    byId('setup-goal').value = String(demoState.goal);
    byId('setup-apr').value = String(demoState.apr);
    byId('setup-months').value = String(demoState.horizon);
    byId('setup-participation').checked = demoState.participating;
  }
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
      startScenario();
    }
  });
  ['setup-balance', 'setup-contribution', 'setup-goal', 'setup-apr', 'setup-months'].forEach(id =>
    byId(id).addEventListener('input', () => { if (onboardingStep === 2) updateOnboarding(); }));
  byId('demo-advance').addEventListener('click', simulateMonth);
  byId('demo-close-cycle').addEventListener('click', closeLeagueCycle);
  byId('demo-apply-allocation').addEventListener('click', applyAllocation);
  byId('demo-withdraw-100').addEventListener('click', () => simulateWithdrawal(false));
  byId('demo-withdraw-emergency').addEventListener('click', () => simulateWithdrawal(true));
  byId('demo-join-league').addEventListener('click', () => {
    demoState.participating = !demoState.participating;
    demoState.pendingAllocation = null;
    lastCycleMessage = demoState.participating
      ? 'Has reanudado la participación hipotética; la clasificación empezaría en el siguiente ciclo.'
      : 'Has pausado la participación hipotética; el saldo de ahorro de ejemplo no cambia.';
    saveDemoState();
    renderDemo();
  });
  byId('demo-reset').addEventListener('click', () => {
    demoState = freshDemoState();
    lastCycleMessage = '';
    saveDemoState();
    setAppMode(false);
    updateOnboarding();
  });
  ['league-users', 'league-average', 'league-position'].forEach(id =>
    byId(id).addEventListener('input', renderEstimate));
  byId('demo-redeem').addEventListener('click', () => {
    const status = byId('emblem-status');
    if (demoState.emblems < 5) {
      setStatus(status, `Te faltan ${5 - demoState.emblems} emblemas de ejemplo. Desbloquea más hitos en la simulación.`, true);
      return;
    }
    demoState.emblems -= 5;
    demoState.redemptions += 1;
    saveDemoState();
    renderDemo();
    setStatus(status, 'Canje simulado: se han restado 5 emblemas ficticios. No se ha generado ningún descuento ni beneficio real.');
  });
  document.querySelectorAll('[data-demo-tab]').forEach(tab => tab.addEventListener('click', event => {
    const name = event.currentTarget.dataset.demoTab;
    showTab(name);
    if (name === 'league') renderScore();
    if (name === 'emblems') renderBadges();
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
    activeAccount = { email: result.email, ref_code: result.ref_code };
    renderApp();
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
