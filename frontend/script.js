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
  configBtn?.addEventListener('click', () => configPanel?.classList.toggle('hidden'));
  closeConfig?.addEventListener('click', () => configPanel?.classList.add('hidden'));
}

function initWaitlistForm() {
  const form = document.getElementById('waitlist-form');
  if (!form) return;

  form.addEventListener('submit', async event => {
    event.preventDefault();

    const submitBtn  = form.querySelector('button[type="submit"]');
    const emailInput = form.querySelector('input[name="email"]');
    const country    = form.querySelector('select[name="country"]');

    submitBtn.disabled = true;
    submitBtn.textContent = 'Enviando...';

    try {
      const result = await submitWaitlist({
        email:   emailInput.value,
        country: country?.value || undefined,
        source:  'landing_waitlist',
      });

      // Doble opt-in: el alta cuenta cuando se confirma el email.
      submitBtn.textContent = 'Revisa tu email 📩';
      submitBtn.classList.add('btn-success');
      showWaitlistStatus(result.message || 'Te hemos enviado un correo para confirmar tu email.', false);

      form.reset();

      setTimeout(() => {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Únete →';
        submitBtn.classList.remove('btn-success');
      }, 4000);
    } catch (error) {
      submitBtn.textContent = 'Error. Reintenta';
      showWaitlistStatus(error.message || 'No se pudo guardar tu solicitud.', true);
      setTimeout(() => {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Únete →';
      }, 2500);
    }
  });
}

function showWaitlistStatus(message, isError) {
  const status = document.getElementById('waitlist-status');
  if (!status) return;
  status.textContent = message;
  status.classList.toggle('is-error', isError);
  status.hidden = false;
}

/* =======================================================
   CONFIRMACIÓN DEL EMAIL (/confirmar?token=...)
   El token se envía al pulsar el botón, no al cargar la página, para que
   los antivirus que abren los enlaces de los correos no confirmen solos.
   ======================================================= */
function initConfirmPage() {
  const card = document.getElementById('confirm-card');
  if (!card) return;
  const button = document.getElementById('confirm-btn');
  const token = new URLSearchParams(location.search).get('token');

  const show = (name, message) => {
    card.querySelectorAll('.confirm-state').forEach(el => { el.hidden = el.dataset.for !== name; });
    if (message) document.getElementById('confirm-error-msg').textContent = message;
  };
  if (!token) {
    show('error', 'Falta el código de confirmación. Abre el enlace del correo que te enviamos.');
    return;
  }

  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Confirmando…';
    try {
      const response = await fetch(`${API_BASE}/waitlist/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok && result.status === 'already') show('already');
      else if (response.ok) show('confirmed');
      else show('error', result.message);
      if (response.ok && result.ref_code) fillShare(card.querySelector('[data-share]'), result.ref_code);
    } catch (_err) {
      // Sin conexión: se queda en el paso de confirmar para poder reintentar.
      button.disabled = false;
      button.textContent = 'Sin conexión. Reintentar';
    }
  });
}

/* =======================================================
   INVITACIONES: enlace propio, compartir y posición en la cola
   ======================================================= */
const SITE_URL = 'https://n0loss.com';
const inviteUrl = code => `${SITE_URL}/?invita=${encodeURIComponent(code)}`;

// Rellena y muestra un bloque [data-share] con el enlace de invitación.
function fillShare(box, code) {
  if (!box || !code) return;
  const url = inviteUrl(code);
  const input = box.querySelector('.share-link');
  const copy = box.querySelector('.share-copy');
  const whatsapp = box.querySelector('.share-wa');
  const place = box.querySelector('.share-place');
  input.value = url;
  const message = `Me he apuntado a la beta de N0Loss, una app de ahorro que premia la constancia, sin azar. Apúntate con mi enlace: ${url}`;
  if (whatsapp) whatsapp.href = `https://wa.me/?text=${encodeURIComponent(message)}`;
  if (place) place.href = `/mi-plaza?codigo=${encodeURIComponent(code)}`;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch (_err) {
      input.select();
      document.execCommand('copy');
    }
    copy.textContent = '¡Copiado!';
    setTimeout(() => { copy.textContent = 'Copiar'; }, 2000);
  });
  input.addEventListener('focus', () => input.select());
  box.hidden = false;
}

// /mi-plaza?codigo=XXXX: posición en la cola e invitaciones confirmadas.
async function initMyPlace() {
  const card = document.getElementById('place-card');
  if (!card) return;
  const msg = document.getElementById('place-msg');
  const code = (new URLSearchParams(location.search).get('codigo') || '').toUpperCase().trim();
  if (!code) {
    msg.textContent = 'Abre el enlace de tu correo de bienvenida para ver tu plaza.';
    return;
  }
  try {
    const response = await fetch(`${API_BASE}/waitlist/referral?code=${encodeURIComponent(code)}`);
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      msg.textContent = result.message || 'No encontramos tu plaza. Revisa el enlace de tu correo de bienvenida.';
      return;
    }
    document.getElementById('place-position').textContent = `${result.position.toLocaleString('es-ES')}.º`;
    document.getElementById('place-invited').textContent = result.invited.toLocaleString('es-ES');
    card.querySelector('.place-stats').hidden = false;
    msg.textContent = `Eres el ${result.position.toLocaleString('es-ES')}.º de ${result.total.toLocaleString('es-ES')} personas en la cola de la beta.`;
    fillShare(card.querySelector('[data-share]'), code);
  } catch (_err) {
    msg.textContent = 'No hemos podido cargar tu plaza. Comprueba tu conexión e inténtalo de nuevo.';
  }
}

// Canal de origen: los enlaces que compartimos llevan ?ref=canal (o utm_source).
// Se recuerda durante la visita y se añade al origen del alta: "hero|ref:stellar".
// Los enlaces de invitación llevan ?invita=CÓDIGO: se guarda y se envía con el alta.
function captureRef() {
  try {
    const params = new URLSearchParams(location.search);
    const ref = (params.get('ref') || params.get('utm_source') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30);
    const invite = (params.get('invita') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (ref) sessionStorage.setItem('n0loss_ref', ref);
    if (invite) {
      sessionStorage.setItem('n0loss_invite', invite);
      if (!ref) sessionStorage.setItem('n0loss_ref', 'invita');
    }
  } catch (_err) { /* sin almacenamiento: el alta se guarda sin canal */ }
}

function storedInvite() {
  try { return sessionStorage.getItem('n0loss_invite') || undefined; } catch (_err) { return undefined; }
}

function withRef(source) {
  try {
    const ref = sessionStorage.getItem('n0loss_ref');
    return ref ? `${source}|ref:${ref}` : source;
  } catch (_err) {
    return source;
  }
}

async function submitWaitlist(data) {
  data = { ...data, source: withRef(data.source || 'landing_waitlist'), invite: storedInvite() };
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
   Bloque principal: tu reparto (60% de lo que genera tu saldo).
   Bloque secundario: los premios de tu liga en un mes, pagados con
   el 30% de lo que genera el ahorro de todos y los patrocinadores.
   Sin azar: ganan el 0,5% y el 1% con mejor puntuación de cada liga.
   ======================================================= */

// Parámetros del modelo, en un único sitio.
const CFG = {
  userShare: 0.60, poolShare: 0.30, opsShare: 0.10, investedRatio: 0.95,
  moneyWeight: 0.5,                    // reparto entre ligas: 50% dinero, 50% personas
  tiers: [ { cut: 0.005, share: 0.65 }, { cut: 0.01, share: 0.35 } ],
  capBeta: 1000,
  minBalance: 50,                      // saldo mínimo para competir en las ligas
  leagues: [                           // supuestos de la beta: % de ahorradores y saldo medio
    { name: 'Liga 1', max: 250,  share: 0.40, avg: 150 },
    { name: 'Liga 2', max: 500,  share: 0.35, avg: 375 },
    { name: 'Liga 3', max: 1000, share: 0.25, avg: 750 },
  ],
};

const fmtEur = (n, d = 0) =>
  `${n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' })} €`;

// Cálculo puro, separado del DOM para poder probarlo.
// S: tu ahorro (€), APR: lo que generan las bóvedas al año (0,045),
// N: ahorradores en N0Loss, sponsorMonth: aportación mensual de patrocinadores (€).
function computeSavings({ S, APR, N, sponsorMonth = 0 }) {
  const avgAll     = CFG.leagues.reduce((sum, l) => sum + l.share * l.avg, 0); // saldo medio de la plataforma
  const tvl        = N * avgAll;
  const userYear   = S * APR * CFG.investedRatio * CFG.userShare;
  const userMonth  = userYear / 12;
  const effRate    = S > 0 ? userYear / S : 0;
  const yieldPool  = tvl * APR * CFG.investedRatio / 12 * CFG.poolShare;
  const poolMonth  = yieldPool + sponsorMonth;
  const league     = CFG.leagues.find(l => S <= l.max) || CFG.leagues[CFG.leagues.length - 1];
  const shareOf = l => CFG.moneyWeight * (l.share * l.avg) / avgAll + (1 - CFG.moneyWeight) * l.share;
  // Patrocinio a las ligas de mayor saldo: primero cubre lo que cada liga aporta
  // de más a la bolsa (de la más alta a la más baja) y el resto va a la más alta.
  const sponsorTo = new Map();
  let left = sponsorMonth;
  [...CFG.leagues].sort((a, b) => b.max - a.max).forEach(l => {
    const deficit = Math.max(0, yieldPool * ((l.share * l.avg) / avgAll - shareOf(l)));
    const give = Math.min(left, deficit);
    sponsorTo.set(l, give);
    left -= give;
  });
  const top = CFG.leagues.reduce((a, b) => (b.max > a.max ? b : a));
  sponsorTo.set(top, sponsorTo.get(top) + left);
  const leagueShare = shareOf(league);
  const leagueSponsor = sponsorTo.get(league);
  const leaguePool = yieldPool * leagueShare + leagueSponsor;
  const nL         = N * league.share;
  let prevCut = 0;
  const tiers = CFG.tiers.map(t => {
    const winners = Math.max(1, Math.round(nL * (t.cut - prevCut)));
    prevCut = t.cut;
    return { winners, prize: Math.min(leaguePool * t.share / winners, S) };
  });
  return { avgAll, tvl, userYear, userMonth, effRate, yieldPool, poolMonth, league, leagueShare, leagueSponsor, leaguePool, nL, tiers };
}

// Rellena cualquier texto que muestre el tope ([data-cap]) desde CFG.
function renderCap() {
  document.querySelectorAll('[data-cap]').forEach(el => { el.textContent = fmtEur(CFG.capBeta); });
}

function initCalculator() {
  const els = {
    amount:    document.getElementById('calc-amount'),
    amountNum: document.getElementById('calc-amount-num'),
    apr:       document.getElementById('calc-apr'),
    savers:    document.getElementById('calc-savers'),
    sponsors:  document.getElementById('calc-sponsors'),
  };
  if (!els.amount) return;

  els.amount.max = String(CFG.capBeta);
  els.amountNum.max = String(CFG.capBeta);

  const $ = id => document.getElementById(id);
  const capMsg = $('calc-cap-msg');
  const minMsg = $('calc-min-msg');
  const fmtPct = (n, d = 2) => `${n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
  const fmtInt = n => Math.round(n).toLocaleString('es-ES', { useGrouping: 'always' });

  function compute() {
    const S = parseFloat(els.amount.value) || 0;
    const APR = (parseFloat(els.apr.value) || 0) / 100;
    const N = parseFloat(els.savers.value) || 0;
    const sponsorMonth = parseFloat(els.sponsors?.value) || 0;

    const r = computeSavings({ S, APR, N, sponsorMonth });
    const [t1, t2] = r.tiers;
    const competes = S >= CFG.minBalance;
    if (minMsg) minMsg.hidden = competes;

    $('calc-apr-val').textContent = fmtPct(APR * 100, 1);
    $('calc-savers-val').textContent = fmtInt(N);
    if ($('calc-sponsors-val')) $('calc-sponsors-val').textContent = fmtEur(sponsorMonth);

    // Bloque principal: tu reparto
    $('calc-share-year').textContent = fmtEur(r.userYear, 2);
    $('calc-share-month').textContent = fmtEur(r.userMonth, 2);
    // Redondeo a 2 decimales hacia arriba en el medio (2,565% → 2,57%).
    $('calc-effective').textContent = fmtPct(Math.round(r.effRate * 1e4 + 1e-6) / 100, 2);
    $('calc-principal').textContent = fmtEur(S);

    // Bloque secundario: tu liga
    $('calc-league').textContent = `${r.league.name} (hasta ${fmtEur(r.league.max)})`;
    $('calc-league-pool').textContent = fmtEur(r.leaguePool, 2);
    $('calc-tier1').textContent = competes ? fmtEur(t1.prize, 2) : '—';
    $('calc-tier2').textContent = competes ? fmtEur(t2.prize, 2) : '—';
    $('calc-winners').textContent = `${fmtInt(t1.winners)} + ${fmtInt(t2.winners)}`;

    $('cb-pool').textContent = fmtEur(r.poolMonth, 2);
    $('cb-league-share').textContent = `${fmtPct(r.leagueShare * 100, 1)} · ${fmtEur(r.yieldPool * r.leagueShare, 2)}`;
    if ($('cb-sponsor')) $('cb-sponsor').textContent = fmtEur(r.leagueSponsor, 2);
    $('cb-league-n').textContent = fmtInt(r.nL);
    $('cb-tier1').textContent = `${fmtEur(r.leaguePool * CFG.tiers[0].share, 2)} ÷ ${fmtInt(t1.winners)}`;
    $('cb-tier2').textContent = `${fmtEur(r.leaguePool * CFG.tiers[1].share, 2)} ÷ ${fmtInt(t2.winners)}`;
    $('cb-cap').textContent = fmtEur(S);
  }

  function setAmount(raw, fromNumberField) {
    let v = parseFloat(raw);
    if (!Number.isFinite(v)) return;
    const over = v > CFG.capBeta;
    // El aviso se mantiene hasta que el usuario baja de nuevo por debajo del tope.
    if (over) capMsg.hidden = false;
    else if (v < CFG.capBeta) capMsg.hidden = true;
    v = Math.min(Math.max(v, 10), CFG.capBeta);
    els.amount.value = String(v);
    if (!fromNumberField || over) els.amountNum.value = String(v);
    compute();
  }

  els.amount.addEventListener('input', () => setAmount(els.amount.value, false));
  els.amountNum.addEventListener('input', () => setAmount(els.amountNum.value, true));
  els.amountNum.addEventListener('change', () => setAmount(els.amountNum.value, false));
  [els.apr, els.savers, els.sponsors].forEach(input => input?.addEventListener('input', compute));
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
// Formularios de un solo campo (hero y llamadas a la acción de las guías).
// data-source indica de dónde viene el alta, para medir qué página convierte.
function initInlineWaitlist() {
  document.querySelectorAll('form.inline-waitlist').forEach(form => {
    const status = form.parentElement.querySelector('.inline-status');
    const button = form.querySelector('button[type="submit"]');
    const label = button.textContent;
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const email = form.querySelector('input[type="email"]');
      if (!email.checkValidity()) { email.reportValidity(); return; }
      button.disabled = true;
      button.textContent = 'Enviando…';
      try {
        const result = await submitWaitlist({ email: email.value, source: form.dataset.source || 'inline' });
        button.textContent = 'Revisa tu email 📩';
        if (status) { status.textContent = result.message || 'Te hemos enviado un correo para confirmar tu email.'; status.classList.remove('is-error'); status.hidden = false; }
        form.reset();
      } catch (error) {
        button.textContent = 'Error. Reintenta';
        if (status) { status.textContent = error.message || 'No se pudo guardar tu solicitud.'; status.classList.add('is-error'); status.hidden = false; }
      }
      setTimeout(() => { button.disabled = false; button.textContent = label; }, 4000);
    });
  });
}

// Botón fijo «Únete a la lista de espera» en móvil: aparece al pasar el
// formulario del hero y se esconde cuando la lista de espera está a la vista
// (o ya se ha pasado) y mientras se muestra el aviso de cookies.
function initMobileCta() {
  const bar = document.getElementById('mobile-cta');
  const waitlist = document.getElementById('waitlist');
  if (!bar || !waitlist || !('IntersectionObserver' in window)) return;
  // En /confirmar y /mi-plaza la persona ya está apuntada: no se muestra.
  if (document.getElementById('confirm-card') || document.getElementById('place-card')) return;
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
const LEGACY_HASHES = {
  '#faq': '/faq', '#patrocinadores': '/patrocinadores', '#security': '/seguridad',
  '#ligas': '/ligas', '#premios': '/ligas', '#reparto': '/ligas#reparto',
  '#team': '/nosotros', '#fases': '/nosotros#fases',
};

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
      iframe.title = 'Cómo funciona N0Loss';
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
    captureRef,
    redirectLegacyHash,
    initNavToggle,
    initNavActive,
    initAccordions,
    initFaq,
    initScrollButtons,
    initModals,
    initCookieBanner,
    initWaitlistForm,
    initConfirmPage,
    initMyPlace,
    initInlineWaitlist,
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
