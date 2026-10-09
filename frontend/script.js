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
    mainShare: 0.40,      // parte del presupuesto para el premio principal
    prizeCap: 10000,      // importe máximo de cualquier premio (€)
    perSavers: 100,       // 1 premio más por cada N ahorradores que participan
    minPrize: 10,         // importe mínimo de cada uno de los demás premios (€)
  },
};

const fmtEur = (n, d = 0) =>
  `${n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' })} €`;

// Reparte el presupuesto semanal de premios. Devuelve los importes, de mayor a menor.
// - Premio principal: mainShare del presupuesto, con máximo prizeCap.
// - Demás premios: 1 por cada perSavers participantes, a partes iguales con el resto
//   (cada uno de al menos minPrize; si no llega, hay menos premios). Lo que no se
//   reparte se queda en la bolsa.
function prizeStructure(budget, participants) {
  const P = CFG.prizes;
  if (budget <= 0) return [];
  const main = Math.min(budget * P.mainShare, P.prizeCap);
  const rest = budget - main;
  const n = Math.max(0, Math.min(Math.floor(participants / P.perSavers), Math.floor(rest / P.minPrize)));
  if (n === 0) return [Math.min(budget, P.prizeCap)];
  return [main, ...Array(n).fill(Math.min(rest / n, P.prizeCap))];
}

// Cálculo puro, separado del DOM para poder probarlo.
// S: aportación (€), weeks: semanas ahorrando, APR: rendimiento anual (0,045),
// TVL: ahorro total en N0Loss (€), avgBalance: saldo medio por ahorrador (€),
// sponsorsWeek: aportación semanal de patrocinadores (€).
function computeSavings({ S, weeks, APR, TVL, avgBalance = 2000, sponsorsWeek = 0 }) {
  const yieldUserYear = S * APR * CFG.investedRatio * CFG.userShare;
  const yieldUserWeek = yieldUserYear / 52;
  const effectiveRate = S > 0 ? yieldUserYear / S : 0;
  const weight        = S * (1 + CFG.loyaltyBonus * Math.min(weeks / CFG.loyaltyWeeks, 1));
  const totalWeight   = Math.max(TVL * CFG.avgMultiplier, weight);
  const participants  = Math.max(Math.round(TVL / avgBalance), 1);
  const promoWeek     = TVL * APR * CFG.investedRatio * CFG.promoShare / 52 + sponsorsWeek;
  const budgetWeek    = promoWeek * CFG.budgetRatio;
  const prizes        = prizeStructure(budgetWeek, participants);
  const mainPrize     = prizes[0] || 0;
  const otherPrizes   = prizes.slice(1);
  const nPrizes       = prizes.length;
  const pAnyPrizeWeek = totalWeight > 0 ? 1 - Math.pow(1 - weight / totalWeight, nPrizes) : 0; // aproximación

  return { yieldUserYear, yieldUserWeek, effectiveRate, weight, totalWeight, participants,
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
    avgBalance: document.getElementById('calc-avg-balance'),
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
    const avgBalance = parseFloat(els.avgBalance?.value) || 2000;

    const r = computeSavings({ S, weeks, APR, TVL, avgBalance, sponsorsWeek });

    $('calc-weeks-val').textContent = fmtInt(weeks);
    $('calc-apr-val').textContent = fmtPct(APR * 100, 1);
    $('calc-tvl-val').textContent = fmtEur(TVL);
    if ($('calc-avg-balance-val')) $('calc-avg-balance-val').textContent = fmtEur(avgBalance);
    if ($('cb-participants')) $('cb-participants').textContent = fmtInt(r.participants);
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
  [els.weeks, els.apr, els.tvl, els.sponsors, els.avgBalance].forEach(input => input?.addEventListener('input', compute));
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
   MOVIMIENTO
   Fondo 3D de la portada (anillo de partículas que evoca el "0"
   de la marca), apariciones al hacer scroll, contadores,
   inclinación de tarjetas y "latido" del resultado de la
   calculadora. Con prefers-reduced-motion todo queda estático.
   ======================================================= */
const prefersReducedMotion = (() => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  catch (_err) { return false; }
})();

function initHero3D() {
  const canvas = document.getElementById('hero-3d');
  const hero = document.getElementById('home');
  if (!canvas || !hero || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');

  // Anillo (toro) de puntos + partículas sueltas orbitando alrededor.
  const small = window.innerWidth < 640;
  const ringCount = small ? 520 : 1100;
  const dustCount = small ? 70 : 160;
  const R = 1, r = 0.26;
  const points = [];
  for (let i = 0; i < ringCount; i++) {
    const u = Math.random() * Math.PI * 2;
    const v = Math.random() * Math.PI * 2;
    points.push({
      x: (R + r * Math.cos(v)) * Math.cos(u),
      y: (R + r * Math.cos(v)) * Math.sin(u),
      z: r * Math.sin(v),
      s: 0.6 + Math.random() * 0.9,
    });
  }
  for (let i = 0; i < dustCount; i++) {
    const u = Math.random() * Math.PI * 2;
    const rad = 1.5 + Math.random() * 1.1;
    points.push({ x: rad * Math.cos(u), y: rad * Math.sin(u), z: (Math.random() - 0.5) * 1.2, s: 0.5 + Math.random() * 0.8, dust: true });
  }

  let w = 0, h = 0, scale = 1, cx = 0, cy = 0;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = hero.clientWidth; h = hero.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    scale = Math.min(w, h) * (w < 640 ? 0.34 : 0.3);
    cx = w / 2; cy = h * 0.47;
  }

  let tiltX = 0, tiltY = 0, targetX = 0, targetY = 0;
  hero.addEventListener('pointermove', e => {
    const rect = hero.getBoundingClientRect();
    targetY = ((e.clientX - rect.left) / rect.width - 0.5) * 0.6;
    targetX = ((e.clientY - rect.top) / rect.height - 0.5) * 0.4;
  });
  hero.addEventListener('pointerleave', () => { targetX = 0; targetY = 0; });

  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    tiltX += (targetX - tiltX) * 0.05;
    tiltY += (targetY - tiltY) * 0.05;
    const a = 1.05 + tiltX + Math.sin(t * 0.00023) * 0.12; // inclinación sobre X
    const b = t * 0.00016 + tiltY;                         // giro sobre Y
    const c = t * 0.00009;                                 // giro del anillo sobre sí mismo
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
    const persp = 3.2;

    for (const p of points) {
      const x = p.x * cc - p.y * sc, y = p.x * sc + p.y * cc, z = p.z;
      const y1 = y * ca - z * sa, z1 = y * sa + z * ca;
      const x2 = x * cb + z1 * sb, z2 = -x * sb + z1 * cb;
      const k = persp / (persp + z2);
      const px = cx + x2 * k * scale, py = cy + y1 * k * scale;
      const depth = (1 - z2) / 2;                         // 0 = detrás, 1 = delante
      const alpha = (p.dust ? 0.12 + depth * 0.25 : 0.1 + depth * 0.55) * (small ? 0.75 : 0.9);
      const size = p.s * k * (p.dust ? 1.1 : 1.4);
      ctx.fillStyle = depth > 0.72 && !p.dust ? `rgba(111,224,172,${alpha})` : `rgba(12,169,104,${alpha})`;
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  resize();
  window.addEventListener('resize', resize);
  canvas.classList.add('ready');

  if (prefersReducedMotion) { draw(0); return; }

  let visible = true, raf = 0;
  const loop = t => { draw(t); raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0; };
  const resume = () => { if (visible && !document.hidden && !raf) raf = requestAnimationFrame(loop); };
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; resume(); }).observe(hero);
  }
  document.addEventListener('visibilitychange', resume);
  resume();
}

function initReveal() {
  if (prefersReducedMotion || !('IntersectionObserver' in window)) return;

  // Grupos cuyos hijos entran escalonados.
  const staggered = ['.sgrid-compact > *', '.faq > .faq-item', '.team-compact-list > *', '.contrast-cards > *'];
  const single = ['.acc', '.calc-wrap', '.table-container', '.split-wrap', '.split-note',
                  '.collab-wrap', '.pending-block', '.stats', '.n0-video-section', '.see-math[href]',
                  '.cta-sec > h2', '.cta-sec > .form-row'];

  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('in');
      io.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

  single.forEach(sel => document.querySelectorAll(sel).forEach(el => {
    el.classList.add('reveal');
    io.observe(el);
  }));
  staggered.forEach(sel => document.querySelectorAll(sel).forEach((el, i) => {
    el.style.setProperty('--reveal-delay', `${(i % 6) * 0.07}s`);
    el.classList.add('reveal');
    io.observe(el);
  }));
  // Cabeceras de sección: solo animan la línea bajo el eyebrow.
  document.querySelectorAll('.sec-head').forEach(el => io.observe(el));

  // Barra del reparto: se rellena al verla.
  const bar = document.querySelector('.split-bar');
  if (bar) {
    bar.classList.add('js-anim');
    io.observe(bar);
  }

  // Contadores (data-count).
  const counters = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      counters.unobserve(entry.target);
      const el = entry.target;
      const end = parseFloat(el.dataset.count);
      const suffix = el.dataset.suffix || '';
      const start = performance.now();
      const tick = now => {
        const p = Math.min((now - start) / 1400, 1);
        el.textContent = `${Math.round(end * (1 - Math.pow(1 - p, 3)))}${suffix}`;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, { threshold: 0.6 });
  document.querySelectorAll('[data-count]').forEach(el => counters.observe(el));
}

function initTilt() {
  if (prefersReducedMotion) return;
  let finePointer = false;
  try { finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches; } catch (_err) { finePointer = false; }
  if (!finePointer) return;

  document.querySelectorAll('.scard-inline, .team-compact-item, .result-block-primary').forEach(card => {
    card.classList.add('tilt');
    card.addEventListener('pointermove', e => {
      const rect = card.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width - 0.5;
      const y = (e.clientY - rect.top) / rect.height - 0.5;
      card.style.transform = `perspective(800px) rotateX(${(-y * 6).toFixed(2)}deg) rotateY(${(x * 8).toFixed(2)}deg) translateY(-2px)`;
    });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  });
}

// "Latido" del resultado principal de la calculadora cuando cambia.
function initValueBump() {
  if (prefersReducedMotion || !('MutationObserver' in window)) return;
  const target = document.getElementById('calc-yield-year');
  const value = target?.closest('.cr-value');
  if (!value) return;
  let last = target.textContent;
  new MutationObserver(() => {
    if (target.textContent === last) return;
    last = target.textContent;
    value.classList.remove('bump');
    void value.offsetWidth; // reinicia la animación
    value.classList.add('bump');
  }).observe(target, { childList: true, characterData: true, subtree: true });
}

/* =======================================================
   VISTAS: Patrocinadores y FAQ no forman parte de la página
   principal. Se muestran solas al elegirlas en el menú
   (/#patrocinadores, /#faq); cualquier otro enlace vuelve
   a la página principal y baja hasta su sección.
   ======================================================= */
function initViews() {
  const main = document.querySelector('main');
  if (!main) return;
  const views = [...main.querySelectorAll('[data-view]')];
  if (!views.length) return;
  const homeEls = [...main.children].filter(el => !el.hasAttribute('data-view'));
  const navLinks = [...document.querySelectorAll('.nav-links a')];
  let current = null;
  const homeTitle = document.title;
  const titles = {
    faq: 'Preguntas frecuentes | N0Loss, app de ahorro con premios',
    patrocinadores: 'Patrocina premios para ahorradores | N0Loss',
    security: 'Seguridad y riesgos | N0Loss',
  };

  function setView(next) {
    if (next === current) return false;
    document.title = titles[next] || homeTitle;
    homeEls.forEach(el => { el.hidden = next !== 'home'; });
    views.forEach(v => { v.hidden = v.dataset.view !== next; });
    if (current !== null) {
      main.classList.remove('view-enter');
      void main.offsetWidth; // reinicia la animación de entrada
      main.classList.add('view-enter');
    }
    // El canvas del hero mide su contenedor: recalcula al volver a mostrarlo.
    if (next === 'home') window.dispatchEvent(new Event('resize'));
    current = next;
    document.body.dataset.view = next;
    return true;
  }

  function route() {
    const id = decodeURIComponent(location.hash.slice(1));
    const view = views.find(v => v.dataset.view === id);
    const target = id && !view ? document.getElementById(id) : null;

    // Destinos fuera de <main> (lista de espera, avisos): no cambian la vista.
    const outsideMain = target && !main.contains(target);
    const changed = outsideMain ? false : setView(view ? id : 'home');

    navLinks.forEach(a => {
      const href = a.getAttribute('href').slice(1);
      a.classList.toggle('active', href === current);
    });
    // En móvil el menú es una fila deslizable: centra la opción activa.
    const active = navLinks.find(l => l.classList.contains('active'));
    const strip = active?.parentElement;
    if (strip && strip.scrollWidth > strip.clientWidth) {
      strip.scrollTo({ left: active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2, behavior: 'smooth' });
    }

    requestAnimationFrame(() => {
      if (view || (!target && changed)) window.scrollTo({ top: 0, behavior: 'auto' });
      else if (target) target.scrollIntoView({ behavior: changed ? 'auto' : 'smooth', block: 'start' });
    });
  }

  window.addEventListener('hashchange', route);
  route();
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
    initViews,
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
    initHero3D,
    initReveal,
    initTilt,
    initValueBump,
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
