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
   PATROCINADORES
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
    const company  = form.querySelector('#collab-company').value.trim();
    const contact  = form.querySelector('#collab-contact').value.trim();
    const email    = form.querySelector('#collab-email').value.trim();
    const reason   = form.querySelector('#collab-reason').value;
    const country  = form.querySelector('#collab-country');
    const countryValue = country.value;
    const countryLabel = country.options[country.selectedIndex]?.text || '';
    const amount   = form.querySelector('#collab-amount').value.trim();
    const message  = form.querySelector('#collab-message').value.trim();

    // Guardado en BD: best-effort, no bloquea ni condiciona el mailto.
    submitInvestor({
      company,
      contact,
      email,
      reason,
      country: countryValue,
      amount,
      message,
    }).catch(err => console.warn('[N0Loss] No se pudo guardar en BD:', err.message));

    const subject = `Solicitud de patrocinio — ${company} (${reason})`;
    const body =
      `Empresa: ${company}\n` +
      `Persona de contacto: ${contact}\n` +
      `Tipo de patrocinio: ${reason}\n` +
      `País: ${countryLabel}\n` +
      `Importe orientativo: ${amount}\n` +
      `Correo de contacto: ${email}\n\n` +
      `Mensaje:\n${message || '(sin mensaje)'}`;

    const mailtoUrl = `mailto:${COLLAB_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    window.location.href = mailtoUrl;

    const originalLabel = submitBtn.textContent;
    submitBtn.textContent = 'Abriendo tu correo…';
    setTimeout(() => { submitBtn.textContent = originalLabel; }, 3000);
  });
}

/* =======================================================
   CALCULADORA DE AHORRO
   Bloque principal: tu rendimiento (60% del rendimiento de tu saldo).
   Bloque secundario: estimación del sorteo promocional de una semana,
   financiado por la comisión de N0Loss (30 puntos) y patrocinadores.
   ======================================================= */

// Parámetros del modelo, en un único sitio.
// cap: tope de ahorro por persona en euros [PENDIENTE: confirmar importe definitivo].
const CFG = {
  cap: 10000,
  userShare: 0.60,
  promoShare: 0.30,
  opsShare: 0.10,
  investedRatio: 0.95,
  avgMultiplier: 1.25,
  budgetRatio: 0.90,
  loyaltyBonus: 0.5,
  loyaltyWeeks: 52,
  // Estructura de premios semanal (ver prizeStructure)
  prizes: {
    initialCount: 10,     // 1 premio grande + 9 pequeños
    mainShare: 0.50,      // parte del presupuesto para el grande mientras no llega al tope
    prizeCap: 10000,      // importe máximo de cada premio (€)
    minSmall: 10,         // importe mínimo de un premio pequeño (€)
    step: 5,              // premios nuevos que se añaden cada vez que todos llegan al tope
  },
};

const fmtEur = (n, d = 0) =>
  `${n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' })} €`;

// Reparte el presupuesto semanal de premios. Devuelve los importes, de mayor a menor.
// 1) 1 grande + 9 pequeños: el grande se lleva mainShare, los pequeños el resto
//    (cada uno de al menos minSmall; si no llega, hay menos pequeños).
// 2) El grande se queda en prizeCap; lo que sobra sube los 9 pequeños hasta prizeCap.
// 3) Con los 10 en prizeCap, se añaden `step` premios nuevos que suben hasta prizeCap,
//    y así sucesivamente.
function prizeStructure(budget) {
  const P = CFG.prizes;
  const nSmallMax = P.initialCount - 1;
  if (budget <= 0) return [];

  if (budget * P.mainShare <= P.prizeCap) {
    const rest = budget * (1 - P.mainShare);
    const nSmall = Math.min(nSmallMax, Math.floor(rest / P.minSmall));
    if (nSmall === 0) return [budget];
    return [budget * P.mainShare, ...Array(nSmall).fill(rest / nSmall)];
  }

  const rest = budget - P.prizeCap;
  if (rest <= nSmallMax * P.prizeCap) {
    return [P.prizeCap, ...Array(nSmallMax).fill(rest / nSmallMax)];
  }

  const extra = budget - P.initialCount * P.prizeCap;
  const fullGroups = Math.floor(extra / (P.step * P.prizeCap));
  const partial = extra - fullGroups * P.step * P.prizeCap;
  const prizes = Array(P.initialCount + fullGroups * P.step).fill(P.prizeCap);
  if (partial > 0) prizes.push(...Array(P.step).fill(partial / P.step));
  return prizes;
}

// Cálculo puro, separado del DOM para poder probarlo.
// S: aportación (€), weeks: semanas ahorrando, APR: rendimiento anual (0,045),
// TVL: ahorro total en N0Loss (€), sponsorsWeek: aportación semanal de patrocinadores (€).
function computeSavings({ S, weeks, APR, TVL, sponsorsWeek = 0 }) {
  const yieldUserYear = S * APR * CFG.investedRatio * CFG.userShare;
  const yieldUserWeek = yieldUserYear / 52;
  const effectiveRate = S > 0 ? yieldUserYear / S : 0;
  const weight        = S * (1 + CFG.loyaltyBonus * Math.min(weeks / CFG.loyaltyWeeks, 1));
  const totalWeight   = Math.max(TVL * CFG.avgMultiplier, weight);
  const promoWeek     = TVL * APR * CFG.investedRatio * CFG.promoShare / 52 + sponsorsWeek;
  const budgetWeek    = promoWeek * CFG.budgetRatio;
  const prizes        = prizeStructure(budgetWeek);
  const mainPrize     = prizes[0] || 0;
  const otherPrizes   = prizes.slice(1);
  const nPrizes       = prizes.length;
  const pAnyPrizeWeek = totalWeight > 0 ? 1 - Math.pow(1 - weight / totalWeight, nPrizes) : 0; // aproximación

  return { yieldUserYear, yieldUserWeek, effectiveRate, weight, totalWeight,
           promoWeek, budgetWeek, mainPrize, otherPrizes, nPrizes, pAnyPrizeWeek };
}

// Rellena cualquier texto que muestre el tope ([data-cap]) desde CFG.
function renderCap() {
  document.querySelectorAll('[data-cap]').forEach(el => { el.textContent = fmtEur(CFG.cap); });
}

function initCalculator() {
  const els = {
    amount:     document.getElementById('calc-amount'),
    amountNum:  document.getElementById('calc-amount-num'),
    weeks:      document.getElementById('calc-weeks'),
    apr:        document.getElementById('calc-apr'),
    tvl:        document.getElementById('calc-tvl'),
    sponsors:   document.getElementById('calc-sponsors'),
  };
  if (!els.amount) return;

  els.amount.max = String(CFG.cap);
  els.amountNum.max = String(CFG.cap);

  const $ = id => document.getElementById(id);
  const capMsg = $('calc-cap-msg');
  const fmtPct = (n, d = 2) => `${n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
  const fmtInt = n => Math.round(n).toLocaleString('es-ES', { useGrouping: 'always' });
  const fmtSmallEur = n => fmtEur(n, n < 100 ? 2 : 0);
  // Agrupa importes iguales: "9 × 12,33 €" o "14 × 10.000 € + 5 × 2.000 €".
  const describePrizes = list => {
    if (!list.length) return 'Ninguno';
    const groups = [];
    list.forEach(v => {
      const last = groups[groups.length - 1];
      if (last && Math.abs(last.v - v) < 0.005) last.n += 1; else groups.push({ v, n: 1 });
    });
    return groups.map(g => `${g.n} × ${fmtSmallEur(g.v)}`).join(' + ');
  };

  function compute() {
    const S = parseFloat(els.amount.value) || 0;
    const weeks = parseFloat(els.weeks.value) || 0;
    const APR = (parseFloat(els.apr.value) || 0) / 100;
    const TVL = Math.max(parseFloat(els.tvl.value) || 0, S);
    const sponsorsWeek = parseFloat(els.sponsors?.value) || 0;

    const r = computeSavings({ S, weeks, APR, TVL, sponsorsWeek });

    $('calc-weeks-val').textContent = fmtInt(weeks);
    $('calc-apr-val').textContent = fmtPct(APR * 100, 1);
    $('calc-tvl-val').textContent = fmtEur(TVL);
    if ($('calc-sponsors-val')) $('calc-sponsors-val').textContent = fmtEur(sponsorsWeek);

    // Bloque principal: ahorro
    $('calc-yield-year').textContent = fmtEur(r.yieldUserYear, 2);
    $('calc-yield-week').textContent = fmtEur(r.yieldUserWeek, 2);
    $('calc-effective').textContent = fmtPct(r.effectiveRate * 100, 2);
    $('calc-principal').textContent = fmtEur(S);

    // Bloque secundario: sorteo promocional
    $('calc-main-prize').textContent = fmtSmallEur(r.mainPrize);
    $('calc-other-prizes').textContent = describePrizes(r.otherPrizes);
    $('calc-n-prizes').textContent = fmtInt(r.nPrizes);
    $('calc-weight').textContent = fmtInt(r.weight);
    $('calc-p-any').textContent = fmtPct(r.pAnyPrizeWeek * 100, r.pAnyPrizeWeek * 100 < 0.1 ? 3 : 2);

    $('cb-promo-week').textContent = fmtSmallEur(r.promoWeek);
    $('cb-budget-week').textContent = fmtSmallEur(r.budgetWeek);
    $('cb-main-prize').textContent = fmtSmallEur(r.mainPrize);
    $('cb-weight').textContent = fmtInt(r.weight);
    $('cb-total-weight').textContent = fmtInt(r.totalWeight);
    $('cb-p-any').textContent = $('calc-p-any').textContent;
  }

  function setAmount(raw, fromNumberField) {
    let v = parseFloat(raw);
    if (!Number.isFinite(v)) return;
    const over = v > CFG.cap;
    // El aviso se mantiene hasta que el usuario baja de nuevo por debajo del tope.
    if (over) capMsg.hidden = false;
    else if (v < CFG.cap) capMsg.hidden = true;
    v = Math.min(Math.max(v, 10), CFG.cap);
    els.amount.value = String(v);
    if (!fromNumberField || over) els.amountNum.value = String(v);
    compute();
  }

  els.amount.addEventListener('input', () => setAmount(els.amount.value, false));
  els.amountNum.addEventListener('input', () => setAmount(els.amountNum.value, true));
  els.amountNum.addEventListener('change', () => setAmount(els.amountNum.value, false));
  [els.weeks, els.apr, els.tvl, els.sponsors].forEach(input => input?.addEventListener('input', compute));
  compute();

  const toggle = $('calc-breakdown-toggle');
  const breakdown = $('calc-breakdown');
  if (toggle && breakdown) {
    toggle.addEventListener('click', () => {
      const isOpen = breakdown.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(isOpen));
      toggle.firstChild.textContent = isOpen ? 'Ocultar cálculo ' : 'Ver cómo se calcula ';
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
    renderCap,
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
