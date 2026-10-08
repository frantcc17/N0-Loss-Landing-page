// La API vive en el mismo despliegue de Vercel (/api). En local (Live Server)
// apunta al backend arrancado con `npm run dev`.
const API_BASE = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:3000/api'
  : '/api';

const state = {
  waitlistCount: 0,
  cookieAccepted: false,
};

/* =======================================================
   LOADER / INTRO ANIMATION
   ======================================================= */
function initLoader() {
  const loader = document.getElementById('loader');
  const ringFill = document.getElementById('loader-ring-fill');
  const pctLabel = document.getElementById('loader-pct');
  if (!loader) return;

  document.body.classList.add('loading');

  const finish = () => {
    if (loader.classList.contains('hide')) return; // ya lo retiró la red de seguridad inline
    loader.classList.add('hide');
    document.body.classList.remove('loading');
    setTimeout(() => loader.remove(), 950);
  };

  let reduceMotion = false;
  try {
    reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (_err) {
    reduceMotion = false;
  }

  // Si faltan los elementos del anillo (por ejemplo, un desajuste de
  // versiones entre HTML y JS), no animamos, pero tampoco bloqueamos:
  // retiramos el loader tras una pausa corta y fija.
  if (reduceMotion || !ringFill || !pctLabel) {
    setTimeout(finish, reduceMotion ? 0 : 900);
    return;
  }

  const CIRCUMFERENCE = 389.6;
  let progress = 0;
  const duration = 1400;
  const start = performance.now();

  function tick(now) {
    const elapsed = now - start;
    progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    ringFill.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - eased));
    pctLabel.textContent = `${Math.round(eased * 100)}%`;
    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      setTimeout(finish, 380);
    }
  }
  requestAnimationFrame(tick);
}

/* =======================================================
   ACCORDION / FAQ / SCROLL / MODALS / COOKIES
   ======================================================= */
function initAccordions() {
  document.querySelectorAll('.acc-h').forEach(button => {
    button.addEventListener('click', () => {
      const isOpen = button.classList.contains('open');
      document.querySelectorAll('.acc-h').forEach(item => {
        item.classList.remove('open');
        item.nextElementSibling.classList.remove('open');
        item.setAttribute('aria-expanded', 'false');
      });
      if (!isOpen) {
        button.classList.add('open');
        button.nextElementSibling.classList.add('open');
        button.setAttribute('aria-expanded', 'true');
      }
    });
  });
}

function initFaq() {
  document.querySelectorAll('.faq-q').forEach(button => {
    button.addEventListener('click', () => {
      const answer = button.nextElementSibling;
      const isOpen = button.classList.contains('open');
      button.classList.toggle('open', !isOpen);
      answer.classList.toggle('open', !isOpen);
    });
  });
}

function initScrollButtons() {
  document.querySelectorAll('[data-scroll]').forEach(button => {
    button.addEventListener('click', () => {
      const target = document.querySelector(button.dataset.scroll);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

function initModals() {
  document.querySelectorAll('[data-modal-target]').forEach(button => {
    button.addEventListener('click', () => openModal(button.dataset.modalTarget));
  });
  document.querySelectorAll('[data-modal-close]').forEach(button => {
    button.addEventListener('click', () => closeModal(button.closest('.modal-bg')));
  });
  document.querySelectorAll('.modal-bg').forEach(overlay => {
    overlay.addEventListener('click', event => {
      if (event.target === overlay) closeModal(overlay);
    });
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      document.querySelectorAll('.modal-bg.open').forEach(closeModal);
    }
  });
}

function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
}

function closeModal(modal) {
  if (!modal) return;
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
}

function initCookieBanner() {
  const banner      = document.getElementById('cookie-banner');
  const acceptBtn   = document.getElementById('accept-cookies');
  const configBtn   = document.getElementById('config-cookies');
  const closeConfig = document.getElementById('close-cookie-config');
  const configPanel = document.getElementById('cookie-config-panel');

  state.cookieAccepted = localStorage.getItem('n0loss_cookie_consent') === 'true';
  if (state.cookieAccepted) { banner.classList.add('hidden'); return; }

  acceptBtn.addEventListener('click', () => {
    localStorage.setItem('n0loss_cookie_consent', 'true');
    banner.classList.add('hidden');
  });
  configBtn.addEventListener('click', () => configPanel.classList.toggle('hidden'));
  closeConfig.addEventListener('click', () => configPanel.classList.add('hidden'));
}

function initWaitlistForm() {
  const form = document.getElementById('waitlist-form');
  if (!form) return;

  form.addEventListener('submit', async event => {
    event.preventDefault();

    const submitBtn  = form.querySelector('button[type="submit"]');
    const emailInput = form.querySelector('input[name="email"]');
    const country    = form.querySelector('select[name="country"]');
    const size       = form.querySelector('select[name="size"]');

    submitBtn.disabled = true;
    submitBtn.textContent = 'Enviando...';

    try {
      const result = await submitWaitlist({
        email:   emailInput.value,
        country: country.value,
        size:    size.value,
        source:  'landing_waitlist',
      });

      submitBtn.textContent = '¡Gracias! 🎉';
      submitBtn.classList.add('btn-success');

      if (typeof result.waitlist_count === 'number') {
        state.waitlistCount = result.waitlist_count;
        renderWaitlistCount();
      }

      form.reset();

      setTimeout(() => {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Únete →';
        submitBtn.classList.remove('btn-success');
      }, 4000);
    } catch (error) {
      submitBtn.textContent = error.message || 'Error. Reintenta';
      setTimeout(() => {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Únete →';
      }, 2500);
    }
  });
}

async function submitWaitlist(data) {
  const response = await fetch(`${API_BASE}/waitlist`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify(data),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result.message || 'No se pudo guardar tu solicitud');
  }

  return result;
}

async function refreshWaitlistCount() {
  try {
    const response = await fetch(`${API_BASE}/waitlist/count`);
    const result   = await response.json().catch(() => ({}));
    if (response.ok && typeof result.count === 'number') {
      state.waitlistCount = result.count;
      renderWaitlistCount();
    }
  } catch (_err) {
    console.warn('[N0Loss] Backend no disponible');
  }
}

function renderWaitlistCount() {
  const counter = document.getElementById('waitlist-count');
  if (!counter) return;
  // Solo mostramos el número cuando hay tracción real que comunicar.
  // Con 0 (o backend no disponible) mantenemos un mensaje honesto en vez de "0 personas".
  if (state.waitlistCount > 0) {
    counter.textContent = `⚡ ${state.waitlistCount.toLocaleString('es-ES')} personas ya están en la lista de espera`;
  } else {
    counter.textContent = 'Sé de los primeros en apuntarte';
  }
}

/* =======================================================
   COLABORA — proveedores de liquidez, patrocinadores, inversores
   El formulario sigue abriendo el cliente de correo del visitante
   (mailto) con un mensaje pre-rellenado hacia la cuenta corporativa,
   y ADEMÁS guarda una copia en la base de datos (tabla "investors",
   separada de "waitlist") de forma best-effort: si falla el guardado
   en BD, no afecta al mailto ni se muestra error al usuario.
   ======================================================= */
const COLLAB_EMAIL = 'n0loss@hotmail.com';

async function submitInvestor(data) {
  const response = await fetch(`${API_BASE}/investors`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify(data),
    // keepalive: permite que la petición termine aunque la página
    // navegue justo después (window.location.href = mailtoUrl la
    // cancelaría si no). Igual que usa sendBeacon por debajo.
    keepalive: true,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.message || 'No se pudo guardar la solicitud');
  }
  return result;
}

function initCollabForm() {
  const form = document.getElementById('collab-form');
  if (!form) return;

  form.addEventListener('submit', event => {
    event.preventDefault();

    const submitBtn = form.querySelector('button[type="submit"]');
    const email    = form.querySelector('#collab-email').value.trim();
    const reason   = form.querySelector('#collab-reason').value;
    const country  = form.querySelector('#collab-country');
    const countryValue = country.value;
    const countryLabel = country.options[country.selectedIndex]?.text || '';
    const amount   = form.querySelector('#collab-amount').value.trim();
    const message  = form.querySelector('#collab-message').value.trim();

    // Guardado en BD: best-effort, no bloquea ni condiciona el mailto.
    submitInvestor({
      email,
      reason,
      country: countryValue,
      amount,
      message,
    }).catch(err => console.warn('[N0Loss] No se pudo guardar en BD:', err.message));

    const subject = `Solicitud de colaboración — ${reason}`;
    const body =
      `Motivo: ${reason}\n` +
      `País: ${countryLabel}\n` +
      `Cantidad a aportar: ${amount}\n` +
      `Correo de contacto: ${email}\n\n` +
      `Mensaje:\n${message}`;

    const mailtoUrl = `mailto:${COLLAB_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    window.location.href = mailtoUrl;

    const originalLabel = submitBtn.textContent;
    submitBtn.textContent = 'Abriendo tu correo…';
    setTimeout(() => { submitBtn.textContent = originalLabel; }, 3000);
  });
}

/* =======================================================
   CALCULADORA DE PROBABILIDAD Y PREMIO (v2)
   Dos resultados independientes: probabilidad de ganar
   y premio estimado. No se mezclan entre sí.
   ======================================================= */

// Referencia de comparación: lotería tradicional 6 aciertos de 49
// números (combinatoria estándar C(49,6) = 13.983.816). Es un dato
// matemático genérico, no ligado a ninguna marca ni operador concreto.
const TICKET_PRICE = 10;
const LOTTERY_TYPICAL_PROB = 1 / 13983816;

function initCalculator() {
  const els = {
    userTickets: document.getElementById('calc-user-tickets'),
    totalTickets: document.getElementById('calc-total-tickets'),
    participants: document.getElementById('calc-participants'),
    consecutive: document.getElementById('calc-consecutive'),
    totalCycles: document.getElementById('calc-total-cycles'),
    interest: document.getElementById('calc-interest'),
  };
  if (!els.userTickets) return;

  const out = {
    userTicketsVal: document.getElementById('calc-user-tickets-val'),
    totalTicketsVal: document.getElementById('calc-total-tickets-val'),
    participantsVal: document.getElementById('calc-participants-val'),
    consecutiveVal: document.getElementById('calc-consecutive-val'),
    totalCyclesVal: document.getElementById('calc-total-cycles-val'),
    interestVal: document.getElementById('calc-interest-val'),

    // Bloque 1 — Probabilidad
    probability: document.getElementById('calc-probability'),
    odds: document.getElementById('calc-odds'),
    probBase: document.getElementById('calc-prob-base'),
    multiplier: document.getElementById('calc-multiplier'),
    fidelityScore: document.getElementById('calc-fidelity-score'),
    lotteryCompareText: document.getElementById('lottery-compare-text'),

    // Bloque 2 — Premio
    tvlOut: document.getElementById('calc-tvl-out'),
    yieldOut: document.getElementById('calc-yield-out'),
    prizeWeekly: document.getElementById('calc-prize-weekly'),
    prizeAnnualSub: document.getElementById('calc-prize-annual-sub'),
  };

  const cb = {
    probBase: document.getElementById('cb-prob-base'),
    factorTickets: document.getElementById('cb-factor-tickets'),
    factorCC: document.getElementById('cb-factor-cc'),
    factorCT: document.getElementById('cb-factor-ct'),
    score: document.getElementById('cb-score'),
    multiplier: document.getElementById('cb-multiplier'),
    final: document.getElementById('cb-final'),
  };

  const fmtInt = n => Math.round(n).toLocaleString('es-ES');
  const fmtUsd = n => `$${Math.round(n).toLocaleString('es-ES')}`;
  const fmtPct = (n, d = 2) => `${n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })}%`;

  function compute() {
    const userTickets = parseFloat(els.userTickets.value);
    const totalTickets = Math.max(parseFloat(els.totalTickets.value), userTickets);
    const participants = parseFloat(els.participants.value);
    const totalCycles = parseFloat(els.totalCycles.value);
    const consecutive = Math.min(parseFloat(els.consecutive.value), 52);
    const interestPct = parseFloat(els.interest.value);

    // Reflejar inputs
    out.userTicketsVal.textContent = fmtInt(userTickets);
    out.totalTicketsVal.textContent = fmtInt(totalTickets);
    out.participantsVal.textContent = fmtInt(participants);
    out.consecutiveVal.textContent = fmtInt(consecutive);
    out.totalCyclesVal.textContent = fmtInt(totalCycles);
    out.interestVal.textContent = fmtPct(interestPct, 1);

    /* ---------- 1. PROBABILIDAD DE GANAR ---------- */
    const probBase = totalTickets > 0 ? userTickets / totalTickets : 0;

    const avgTicketsPerParticipant = participants > 0 ? totalTickets / participants : 0;
    const factorTickets = avgTicketsPerParticipant > 0 ? userTickets / avgTicketsPerParticipant : 0;
    const factorCC = Math.min(consecutive / 52, 1);
    const factorCT = Math.min(totalCycles / 260, 1);

    const score = (factorTickets * 0.70) + (factorCC * 0.20) + (factorCT * 0.10);
    const multiplier = 1 + (score * 0.20);

    const probFinal = Math.min(probBase * multiplier, 1);

    // Score de fidelidad visual (0–100): el score suele moverse entre 0 y 2,
    // así que lo escalamos a esa referencia para mostrarlo como "puntuación".
    const fidelityDisplay = Math.min(Math.round((score / 2) * 100), 100);

    out.probability.textContent = fmtPct(probFinal * 100, probFinal * 100 < 0.01 ? 4 : 2);
    out.odds.textContent = probFinal > 0 ? `1 entre ${fmtInt(1 / probFinal)}` : '1 entre —';
    out.probBase.textContent = fmtPct(probBase * 100, probBase * 100 < 0.01 ? 4 : 2);
    out.multiplier.textContent = `${multiplier.toFixed(2)}x`;
    out.fidelityScore.textContent = `${fidelityDisplay}/100`;

    // Comparación con lotería tradicional (6/49)
    if (probFinal > 0) {
      const ratio = probFinal / LOTTERY_TYPICAL_PROB;
      if (ratio >= 1) {
        out.lotteryCompareText.textContent = `Tu probabilidad es ${fmtInt(ratio)}× mayor que ganar el premio de una lotería tradicional de 6 aciertos (1 entre 13.983.816).`;
      } else {
        out.lotteryCompareText.textContent = `Aun así, sigue siendo ${fmtInt(1 / ratio)}× menos probable que un cara o cruz — pero muy por encima de una lotería tradicional de 6 aciertos (1 entre 13.983.816).`;
      }
    } else {
      out.lotteryCompareText.textContent = 'Introduce al menos 1 ticket para calcular la comparación.';
    }

    if (cb.probBase) {
      cb.probBase.textContent = fmtPct(probBase * 100, 4);
      cb.factorTickets.textContent = factorTickets.toFixed(2);
      cb.factorCC.textContent = factorCC.toFixed(2);
      cb.factorCT.textContent = factorCT.toFixed(2);
      cb.score.textContent = score.toFixed(2);
      cb.multiplier.textContent = `${multiplier.toFixed(2)}x`;
      cb.final.textContent = fmtPct(probFinal * 100, 4);
    }

    /* ---------- 2. PREMIO ESTIMADO ---------- */
    const tvl = totalTickets * TICKET_PRICE;
    const annualYield = tvl * (interestPct / 100);
    const annualPrizeFund = annualYield * 0.70;
    const weeklyPrize = annualPrizeFund / 52;

    out.tvlOut.textContent = fmtUsd(tvl);
    out.yieldOut.textContent = fmtUsd(annualYield);
    out.prizeWeekly.textContent = fmtUsd(weeklyPrize);
    out.prizeAnnualSub.textContent = fmtUsd(annualPrizeFund);
  }

  Object.values(els).forEach(input => input.addEventListener('input', compute));
  compute();

  const toggle = document.getElementById('calc-breakdown-toggle');
  const breakdown = document.getElementById('calc-breakdown');
  if (toggle && breakdown) {
    toggle.addEventListener('click', () => {
      const isOpen = breakdown.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(isOpen));
      toggle.firstChild.textContent = isOpen ? 'Ocultar cálculo ' : 'Ver cómo se calcula la probabilidad ';
    });
  }
}

/* =======================================================
   TOOLTIPS DE PARÁMETRO ("ⓘ" junto a cada input)
   ======================================================= */
function initParamInfoToggles() {
  document.querySelectorAll('.info-btn').forEach(button => {
    const target = document.getElementById(button.dataset.infoTarget);
    if (!target) return;
    button.addEventListener('click', () => {
      const isOpen = target.classList.toggle('open');
      button.setAttribute('aria-expanded', String(isOpen));
    });
  });
}

/* =======================================================
   INIT
   ======================================================= */
async function initPage() {
  // Cada paso va aislado: si uno falla (p. ej. por un elemento que no
  // existe en esta versión del HTML), no debe impedir que el resto de
  // la página — y sobre todo el loader — se inicialice con normalidad.
  const steps = [
    initLoader,
    initAccordions,
    initFaq,
    initScrollButtons,
    initModals,
    initCookieBanner,
    initWaitlistForm,
    initCollabForm,
    initCalculator,
    initParamInfoToggles,
    renderWaitlistCount,
  ];

  for (const step of steps) {
    try {
      step();
    } catch (err) {
      console.error(`[N0Loss] Error en ${step.name}:`, err);
    }
  }

  try {
    await refreshWaitlistCount();
  } catch (err) {
    console.error('[N0Loss] Error en refreshWaitlistCount:', err);
  }
}

document.addEventListener('DOMContentLoaded', initPage);
