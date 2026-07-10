const API_BASE = 'https://n0-loss-landing-page-production.up.railway.app';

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
  if (!loader || !ringFill || !pctLabel) return;

  const CIRCUMFERENCE = 389.6;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.body.classList.add('loading');

  const finish = () => {
    loader.classList.add('hide');
    document.body.classList.remove('loading');
    setTimeout(() => loader.remove(), 950);
  };

  if (reduceMotion) {
    finish();
    return;
  }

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
   SÍMBOLO INTERACTIVO "NO EXISTE" (∅) — sigue al cursor
   ======================================================= */
function initSymbolInteraction() {
  const wrap = document.getElementById('hi-symbol');
  const slash = document.getElementById('hi-symbol-slash');
  if (!wrap || !slash) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let currentAngle = 45;
  let targetAngle = 45;
  let raf = null;

  function applyAngle() {
    currentAngle += (targetAngle - currentAngle) * 0.08;
    slash.style.transform = `rotate(${currentAngle}deg)`;
    if (Math.abs(targetAngle - currentAngle) > 0.05) {
      raf = requestAnimationFrame(applyAngle);
    } else {
      raf = null;
    }
  }

  function startLoop() {
    if (!raf) raf = requestAnimationFrame(applyAngle);
  }

  function handlePointer(clientX, clientY) {
    const rect = wrap.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    targetAngle = (Math.atan2(dy, dx) * 180) / Math.PI + 45;
    wrap.classList.add('active');
    startLoop();
  }

  if (reduceMotion) {
    slash.style.transform = 'rotate(0deg)';
    return;
  }

  document.addEventListener('mousemove', event => handlePointer(event.clientX, event.clientY));
  document.addEventListener('touchmove', event => {
    if (event.touches[0]) handlePointer(event.touches[0].clientX, event.touches[0].clientY);
  }, { passive: true });
  wrap.addEventListener('mouseleave', () => wrap.classList.remove('active'));

  // Deriva lenta e idle cuando no hay interacción reciente, para que el símbolo nunca se sienta estático.
  let idleAngle = 45;
  setInterval(() => {
    if (document.hidden) return;
    idleAngle += 6;
    if (!wrap.classList.contains('active')) {
      targetAngle = idleAngle;
      startLoop();
    }
  }, 2200);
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
   CALCULADORA DE PROBABILIDAD Y PREMIO
   ======================================================= */
function initCalculator() {
  const els = {
    tvl: document.getElementById('calc-tvl'),
    deposit: document.getElementById('calc-deposit'),
    participants: document.getElementById('calc-participants'),
    yieldPct: document.getElementById('calc-yield'),
    consecutive: document.getElementById('calc-consecutive'),
    totalCycles: document.getElementById('calc-total-cycles'),
  };
  if (!els.tvl) return;

  const out = {
    tvlVal: document.getElementById('calc-tvl-val'),
    depositVal: document.getElementById('calc-deposit-val'),
    participantsVal: document.getElementById('calc-participants-val'),
    yieldVal: document.getElementById('calc-yield-val'),
    consecutiveVal: document.getElementById('calc-consecutive-val'),
    totalCyclesVal: document.getElementById('calc-total-cycles-val'),
    probability: document.getElementById('calc-probability'),
    odds: document.getElementById('calc-odds'),
    pool: document.getElementById('calc-pool'),
    ev: document.getElementById('calc-ev'),
    score: document.getElementById('calc-score'),
  };

  const cb = {
    depositShare: document.getElementById('cb-deposit-share'),
    equalShare: document.getElementById('cb-equal-share'),
    baseShare: document.getElementById('cb-base-share'),
    scoreRatio: document.getElementById('cb-score-ratio'),
    final: document.getElementById('cb-final'),
  };

  const fmtInt = n => Math.round(n).toLocaleString('es-ES');
  const fmtPct = (n, d = 2) => `${n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })}%`;

  function compute() {
    const tvl = parseFloat(els.tvl.value);
    const deposit = Math.min(parseFloat(els.deposit.value), tvl);
    const participants = parseFloat(els.participants.value);
    const yieldPct = parseFloat(els.yieldPct.value);
    const totalCycles = parseFloat(els.totalCycles.value);
    const consecutive = Math.min(parseFloat(els.consecutive.value), totalCycles);

    // Reflect editable inputs
    out.tvlVal.textContent = fmtInt(tvl);
    out.depositVal.textContent = fmtInt(deposit);
    out.participantsVal.textContent = fmtInt(participants);
    out.yieldVal.textContent = fmtPct(yieldPct, 1);
    out.consecutiveVal.textContent = fmtInt(consecutive);
    out.totalCyclesVal.textContent = fmtInt(totalCycles);

    // Ponderación por aportación vs. ponderación equitativa por participante
    const depositShare = tvl > 0 ? deposit / tvl : 0;
    const equalShare = participants > 0 ? 1 / participants : 0;
    const baseShare = (depositShare + equalShare) / 2;

    // Score de constancia: recompensa ciclos consecutivos frente al total, hasta +50%
    const cycleRatio = totalCycles > 0 ? consecutive / totalCycles : 0;
    const scoreMultiplier = 1 + Math.min(cycleRatio, 1) * 0.5;

    const probability = Math.min(baseShare * scoreMultiplier, 1);

    // Bote semanal estimado: 75% del rendimiento anual repartido en 52 semanas
    const weeklyPool = tvl * (yieldPct / 100) / 52 * 0.75;
    const expectedValue = weeklyPool * probability;

    out.probability.textContent = fmtPct(probability * 100);
    out.odds.textContent = probability > 0 ? `1 entre ${fmtInt(1 / probability)}` : '1 entre —';
    out.pool.textContent = `${fmtInt(weeklyPool)} unid.`;
    out.ev.textContent = `${expectedValue.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} unid.`;
    out.score.textContent = `${scoreMultiplier.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;

    if (cb.depositShare) {
      cb.depositShare.textContent = fmtPct(depositShare * 100, 3);
      cb.equalShare.textContent = fmtPct(equalShare * 100, 3);
      cb.baseShare.textContent = fmtPct(baseShare * 100, 3);
      cb.scoreRatio.textContent = `${fmtPct(cycleRatio * 100, 0)} → ${scoreMultiplier.toFixed(2)}x`;
      cb.final.textContent = fmtPct(probability * 100, 3);
    }
  }

  Object.values(els).forEach(input => input.addEventListener('input', compute));
  compute();

  const toggle = document.getElementById('calc-breakdown-toggle');
  const breakdown = document.getElementById('calc-breakdown');
  if (toggle && breakdown) {
    toggle.addEventListener('click', () => {
      const isOpen = breakdown.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(isOpen));
      toggle.firstChild.textContent = isOpen ? 'Ocultar cálculo ' : 'Ver cómo se calcula ';
    });
  }
}

/* =======================================================
   INIT
   ======================================================= */
async function initPage() {
  initLoader();
  initSymbolInteraction();
  initAccordions();
  initFaq();
  initScrollButtons();
  initModals();
  initCookieBanner();
  initWaitlistForm();
  initCalculator();
  renderWaitlistCount();
  await refreshWaitlistCount();
}

document.addEventListener('DOMContentLoaded', initPage);
