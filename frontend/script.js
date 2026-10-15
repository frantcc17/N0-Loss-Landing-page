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
const COLLAB_EMAIL = 'contact@n0loss.com';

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
// cap: tope de ahorro por persona en euros (10.000 €, revisable según métricas y escenarios adversos).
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
   Titulares que aparecen palabra a palabra, tarjetas que entran al
   hacer scroll y barra 60/30/10 que se rellena. Las animaciones son
   CSS; aquí solo se divide el texto y se observa el scroll. Con
   prefers-reduced-motion todo queda visible desde el inicio.
   ======================================================= */
const prefersReducedMotion = (() => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  catch (_err) { return false; }
})();

// Divide un titular en palabras (spans) sin cambiar su texto: el h1/h2 sigue
// conteniendo la frase completa y los lectores de pantalla la leen igual.
function splitWords(el) {
  let i = 0;
  const walk = node => {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach(part => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
          const span = document.createElement('span');
          span.className = 'w';
          span.style.setProperty('--i', i++);
          span.textContent = part;
          frag.appendChild(span);
        });
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        walk(child);
      }
    });
  };
  walk(el);
}

function initMotion() {
  if (prefersReducedMotion) return;
  document.querySelectorAll('.hero-title[data-split]').forEach(splitWords);
  if (!('IntersectionObserver' in window)) return;

  const onceVisible = (threshold, onIn) => new IntersectionObserver((entries, io) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      onIn(entry.target);
      io.unobserve(entry.target);
    });
  }, { threshold, rootMargin: '0px 0px -40px 0px' });

  // H2 de sección: palabras desde el desenfoque al entrar en pantalla.
  const headings = onceVisible(0.3, el => el.classList.add('in'));
  document.querySelectorAll('h2[data-split]').forEach(h => { splitWords(h); headings.observe(h); });

  // Tarjetas: entrada escalonada (80 ms) dentro de cada grupo.
  const cards = onceVisible(0.12, el => el.classList.add('in'));
  ['.kpis', '.steps', '.sgrid-compact', '.split-legend', '.guide-cards', '.team-compact-list'].forEach(sel =>
    document.querySelectorAll(sel).forEach(group => {
      [...group.children].forEach((card, i) => {
        card.style.setProperty('--d', `${i * 80}ms`);
        card.classList.add('reveal');
        cards.observe(card);
      });
    }));
  ['.table-container', '.split-chart', '.calc-wrap', '.n0-video-section', '.faq', '.pending-block', '.collab-wrap', '.cta-card'].forEach(sel =>
    document.querySelectorAll(sel).forEach(el => { el.classList.add('reveal'); cards.observe(el); }));

  // Barra del reparto: los segmentos crecen de izquierda a derecha.
  const bar = document.querySelector('.split-bar');
  if (bar) {
    bar.classList.add('js-anim');
    onceVisible(0.4, el => el.classList.add('in')).observe(bar);
  }
}

/* =======================================================
   MENÚ DESPLEGABLE (☰), FORMULARIO DEL HERO, BARRA FIJA EN MÓVIL
   Y RELLENO DE LOS SLIDERS
   ======================================================= */
function initNavToggle() {
  const header = document.querySelector('.site-header');
  const toggle = header?.querySelector('.nav-toggle');
  if (!toggle) return;
  const setOpen = open => {
    header.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Cerrar el menú' : 'Abrir el menú');
  };
  toggle.addEventListener('click', () => setOpen(!header.classList.contains('is-open')));
  header.querySelectorAll('.nav-links a, .nav-actions .btn').forEach(el => el.addEventListener('click', () => setOpen(false)));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') setOpen(false); });
  document.addEventListener('click', event => { if (!header.contains(event.target)) setOpen(false); });
}

// El email del hero no se envía solo: rellena el formulario completo de la
// lista de espera (que pide también país y aportación) y lleva hasta él.
function initHeroForm() {
  const form = document.getElementById('hero-form');
  const waitlistForm = document.getElementById('waitlist-form');
  if (!form || !waitlistForm) return;
  form.addEventListener('submit', event => {
    event.preventDefault();
    const email = form.querySelector('input[type="email"]');
    if (!email.checkValidity()) { email.reportValidity(); return; }
    waitlistForm.querySelector('input[name="email"]').value = email.value.trim();
    document.getElementById('waitlist')?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
    setTimeout(() => waitlistForm.querySelector('select[name="country"]')?.focus({ preventScroll: true }), prefersReducedMotion ? 0 : 650);
  });
}

// Botón fijo «Únete a la lista de espera» en móvil: aparece al pasar el
// formulario del hero y se esconde cuando la lista de espera está a la vista
// (o ya se ha pasado) y mientras se muestra el aviso de cookies.
function initMobileCta() {
  const bar = document.getElementById('mobile-cta');
  const waitlist = document.getElementById('waitlist');
  if (!bar || !waitlist || !('IntersectionObserver' in window)) return;
  const heroForm = document.getElementById('hero-form');
  const banner = document.getElementById('cookie-banner');
  const button = bar.querySelector('button');
  let pastHero = !heroForm;
  let nearWaitlist = false;

  const update = () => {
    const bannerOpen = banner && !banner.classList.contains('hidden');
    const show = pastHero && !nearWaitlist && !bannerOpen;
    bar.classList.toggle('is-visible', show);
    bar.setAttribute('aria-hidden', String(!show));
    if (button) button.tabIndex = show ? 0 : -1;
  };
  if (heroForm) {
    new IntersectionObserver(([entry]) => {
      pastHero = !entry.isIntersecting && entry.boundingClientRect.top < 0;
      update();
    }).observe(heroForm);
  }
  new IntersectionObserver(([entry]) => {
    nearWaitlist = entry.isIntersecting || entry.boundingClientRect.top < 0;
    update();
  }).observe(waitlist);
  if (banner) new MutationObserver(update).observe(banner, { attributes: true, attributeFilter: ['class'] });
  update();
}

// Pinta en verde la parte recorrida de cada slider (Chrome/Safari no lo hacen solos).
function initRangeFill() {
  const ranges = [...document.querySelectorAll('input[type="range"]')];
  if (!ranges.length) return;
  const paint = input => {
    const min = parseFloat(input.min) || 0;
    const max = parseFloat(input.max) || 100;
    const pct = ((parseFloat(input.value) - min) / (max - min)) * 100;
    input.style.setProperty('--fill', `${Math.min(Math.max(pct, 0), 100)}%`);
  };
  ranges.forEach(paint);
  // La calculadora también mueve los sliders desde el campo numérico.
  document.addEventListener('input', () => ranges.forEach(paint));
}

/* =======================================================
   MENÚ Y ENLACES ANTIGUOS
   Patrocinadores, Seguridad y FAQ son páginas propias (/patrocinadores,
   /seguridad, /faq). Los enlaces antiguos con # se redirigen a ellas.
   ======================================================= */
const LEGACY_HASHES = { '#faq': '/faq', '#patrocinadores': '/patrocinadores', '#security': '/seguridad' };

function redirectLegacyHash() {
  const target = LEGACY_HASHES[location.hash];
  if (target && (location.pathname === '/' || location.pathname.endsWith('/index.html'))) location.replace(target);
}

function initNavActive() {
  // Normaliza "/guias/", "/faq.html" o "/index.html" a "/guias", "/faq" y "/".
  const here = location.pathname.replace(/\.html$/, '').replace(/\/index$/, '/').replace(/(.)\/$/, '$1');
  const links = [...document.querySelectorAll('.nav-links a')];
  const active = links.find(a => {
    const path = new URL(a.href, location.href).pathname;
    if (path === '/') return false; // las secciones de la portada no se marcan
    return here === path || here.startsWith(`${path}/`);
  });
  if (!active) return;
  active.classList.add('active');
  active.setAttribute('aria-current', 'page');
  // En móvil el menú es una fila deslizable: centra la opción activa.
  const strip = active.parentElement;
  if (strip && strip.scrollWidth > strip.clientWidth) {
    strip.scrollLeft = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
  }
}

/* =======================================================
   VÍDEO: miniatura que carga YouTube solo al pulsarla, para no
   descargar el reproductor al entrar en la página.
   ======================================================= */
function initVideoFacade() {
  document.querySelectorAll('.n0-video-facade').forEach(button => {
    button.addEventListener('click', () => {
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube-nocookie.com/embed/${button.dataset.videoId}?rel=0&modestbranding=1&autoplay=1`;
      iframe.title = 'N0Loss — Presentación';
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.allowFullscreen = true;
      button.replaceWith(iframe);
    }, { once: true });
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
    redirectLegacyHash,
    initNavToggle,
    initNavActive,
    initAccordions,
    initFaq,
    initScrollButtons,
    initModals,
    initCookieBanner,
    initWaitlistForm,
    initHeroForm,
    initCollabForm,
    renderCap,
    initCalculator,
    initRangeFill,
    initParamInfoToggles,
    initVideoFacade,
    initMotion,
    initMobileCta,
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
