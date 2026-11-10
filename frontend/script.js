// La API vive en el mismo despliegue de Vercel (/api). En local (Live Server)
// apunta al backend arrancado con `npm run dev`.
const API_BASE = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:3000/api'
  : '/api';

const state = {
  waitlistCount: 0,
  cookieNoticeDismissed: false,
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
  const hashTarget = location.hash ? document.getElementById(location.hash.slice(1)) : null;
  if (hashTarget?.classList.contains('modal-bg')) openModal(hashTarget.id);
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
  if (!banner) return;

  state.cookieNoticeDismissed = localStorage.getItem('n0loss_cookie_notice_dismissed') === 'true';
  if (state.cookieNoticeDismissed) { banner.classList.add('hidden'); return; }

  acceptBtn.addEventListener('click', () => {
    localStorage.setItem('n0loss_cookie_notice_dismissed', 'true');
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

// /mi-plaza?codigo=XXXX: posición en la cola e invitaciones válidas.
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
    document.getElementById('place-emblems').textContent = result.emblems_accumulated.toLocaleString('es-ES');
    card.querySelector('.place-stats').hidden = false;
    msg.textContent = `Eres el ${result.position.toLocaleString('es-ES')}.º de ${result.total.toLocaleString('es-ES')} personas en la cola de la beta.`;
    fillShare(card.querySelector('[data-share]'), code);
  } catch (_err) {
    msg.textContent = 'No hemos podido cargar tu plaza. Comprueba tu conexión e inténtalo de nuevo.';
  }
}

async function initReferralRanking() {
  const rankings = [...document.querySelectorAll('[data-referral-ranking]')].map(root => ({
    list: root.querySelector('.referral-ranking-list'),
    status: root.querySelector('.referral-ranking-status'),
    retry: root.querySelector('.referral-ranking-retry'),
  }));
  if (!rankings.length) return;

  const load = async () => {
    rankings.forEach(({ list, status, retry }) => {
      retry.hidden = true;
      status.textContent = '';
      const loadingRow = document.createElement('tr');
      loadingRow.innerHTML = '<td colspan="4">Cargando ranking…</td>';
      list.replaceChildren(loadingRow);
    });

    try {
      const response = await fetch(`${API_BASE}/waitlist/referral-ranking`);
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'No se pudo cargar el ranking.');
      if (!Array.isArray(result.entries)) throw new Error('La respuesta del ranking no es válida.');
      if (result.entries.some(entry =>
        !entry ||
        typeof entry.alias !== 'string' ||
        !entry.alias ||
        !Number.isInteger(entry.emblems_this_month) ||
        entry.emblems_this_month < 1
      )) {
        throw new Error('La respuesta del ranking no contiene alias válidos.');
      }

      if (!result.entries.length) {
        rankings.forEach(({ list }) => {
          const emptyRow = document.createElement('tr');
          emptyRow.innerHTML = '<td colspan="4">Aún no hay invitaciones válidas este mes.</td>';
          list.replaceChildren(emptyRow);
        });
        return;
      }

      rankings.forEach(({ list, status }) => {
        list.replaceChildren(...result.entries.map(entry => {
          const row = document.createElement('tr');
          const values = [
            `${entry.position}.º`,
            entry.alias,
            Number(entry.invited).toLocaleString('es-ES'),
            Number(entry.emblems_this_month).toLocaleString('es-ES'),
          ];
          values.forEach(value => {
            const cell = document.createElement('td');
            cell.textContent = value;
            row.append(cell);
          });
          return row;
        }));
        status.textContent = `Top ${result.entries.length} de ${Number(result.total).toLocaleString('es-ES')} participantes con invitaciones válidas este mes. Puestos y emblemas son provisionales hasta el cierre; se actualiza cada pocos minutos.`;
      });
    } catch (err) {
      console.error('[N0Loss] No se pudo cargar el ranking de referidos:', err);
      rankings.forEach(({ list, status, retry }) => {
        const errorRow = document.createElement('tr');
        errorRow.innerHTML = '<td colspan="4">El ranking no está disponible ahora mismo.</td>';
        list.replaceChildren(errorRow);
        status.textContent = err.message;
        retry.hidden = false;
      });
    }
  };

  rankings.forEach(({ retry }) => retry.addEventListener('click', load));
  await load();
}

function initAffiliateCodeForm() {
  const form = document.getElementById('affiliate-code-form');
  if (!form) return;
  const status = document.getElementById('affiliate-code-status');
  const button = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const label = button.textContent;
    button.disabled = true;
    button.textContent = 'Enviando…';
    status.hidden = true;

    try {
      const response = await fetch(`${API_BASE}/waitlist/affiliate-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.elements.email.value.trim() }),
      });
      const result = await response.json().catch(() => ({}));
      status.textContent = result.message || (response.ok
        ? 'Si el email está confirmado, te enviaremos allí tu código.'
        : 'No se pudo procesar la solicitud. Inténtalo más tarde.');
      status.classList.toggle('is-error', !response.ok);
      status.hidden = false;
      if (response.ok) form.reset();
    } catch (err) {
      console.error('[N0Loss] No se pudo solicitar el código de afiliado:', err);
      status.textContent = 'No se pudo enviar la solicitud. Comprueba tu conexión e inténtalo de nuevo.';
      status.classList.add('is-error');
      status.hidden = false;
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
}

function initAccountPage() {
  const page = document.getElementById('account-page');
  if (!page) return;

  const access = document.getElementById('account-access');
  const confirmation = document.getElementById('account-confirmation');
  const authenticated = document.getElementById('account-authenticated');
  const status = document.getElementById('account-status');
  const registerForm = document.getElementById('account-register-form');
  const loginForm = document.getElementById('account-login-form');
  const confirmToken = new URLSearchParams(location.search).get('confirm');

  const showStatus = (message, isError = false) => {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
    status.hidden = !message;
  };
  const enterDemo = () => location.replace('/demo');
  const request = async (path, body) => {
    const response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || 'No se pudo completar la solicitud.');
    return result;
  };

  if (confirmToken) {
    access.hidden = true;
    confirmation.hidden = false;
    document.getElementById('account-confirm-btn').addEventListener('click', async event => {
      const button = event.currentTarget;
      button.disabled = true;
      button.textContent = 'Confirmando…';
      try {
        await request('/account/confirm', { token: confirmToken });
        location.replace('/demo');
      } catch (err) {
        showStatus(err.message, true);
        button.disabled = false;
        button.textContent = 'Reintentar confirmación';
      }
    });
    return;
  }

  fetch(`${API_BASE}/account/me`, { credentials: 'include' })
    .then(async response => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'No se pudo consultar la sesión.');
      if (result.authenticated) enterDemo();
    })
    .catch(err => console.error('[N0Loss] No se pudo consultar la cuenta:', err));

  page.querySelectorAll('[data-account-mode]').forEach(tab => {
    tab.addEventListener('click', () => {
      const register = tab.dataset.accountMode === 'register';
      registerForm.hidden = !register;
      loginForm.hidden = register;
      page.querySelectorAll('[data-account-mode]').forEach(item => {
        const selected = item === tab;
        item.classList.toggle('is-active', selected);
        item.setAttribute('aria-selected', String(selected));
      });
      showStatus('');
    });
  });

  registerForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!registerForm.reportValidity()) return;
    const button = registerForm.querySelector('button[type="submit"]');
    button.disabled = true;
    const label = button.textContent;
    button.textContent = 'Creando cuenta…';
    try {
      const result = await request('/account/register', {
        email: registerForm.elements.email.value.trim(),
        password: registerForm.elements.password.value,
        invite: registerForm.elements.invite.value.trim(),
        privacyAccepted: registerForm.elements.privacyAccepted.checked,
      });
      if (result.authenticated) enterDemo();
      else {
        registerForm.reset();
        showStatus(result.message || 'Revisa tu email para activar la cuenta.');
      }
    } catch (err) {
      showStatus(err.message, true);
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });

  loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!loginForm.reportValidity()) return;
    const button = loginForm.querySelector('button[type="submit"]');
    button.disabled = true;
    const label = button.textContent;
    button.textContent = 'Entrando…';
    try {
      await request('/account/login', {
        email: loginForm.elements.email.value.trim(),
        password: loginForm.elements.password.value,
      });
      enterDemo();
    } catch (err) {
      showStatus(err.message, true);
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });

  document.getElementById('account-logout').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await request('/account/logout', {});
      authenticated.hidden = true;
      access.hidden = false;
      showStatus('Has cerrado sesión.');
    } catch (err) {
      showStatus(err.message, true);
    } finally {
      button.disabled = false;
    }
  });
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
   Bloque secundario: la asignación estimada a tu posición en la liga,
   el 30% de lo que genera el ahorro de todos y los patrocinadores.
   Testnet y beta: clasifica el 20% con mejor puntuación de la liga única.
   ======================================================= */

// Parámetros del modelo, en un único sitio.
const CFG = {
  userShare: 0.60, poolShare: 0.30, opsShare: 0.10, investedRatio: 0.95,
  betaWinnerShare: 0.20,
  capBeta: 1000,
  minBalance: 50,                      // saldo mínimo para competir en las ligas
  leagues: [{ name: 'Liga inicial', max: 1000, share: 1, avg: 500 }],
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
  const leagueShare = 1;
  const leagueSponsor = sponsorMonth;
  const leaguePool = yieldPool * leagueShare + leagueSponsor;
  const nL = N;
  const winners = nL ? Math.ceil(nL * CFG.betaWinnerShare) : 0;
  return { avgAll, tvl, userYear, userMonth, effRate, yieldPool, poolMonth, league, leagueShare, leagueSponsor, leaguePool, nL, winners };
}

function computeLeaguePrizes({ APR, leagues }) {
  const totalUsers = leagues.reduce((sum, league) => sum + league.users, 0);
  const totalBalance = leagues.reduce((sum, league) => sum + league.users * league.average, 0);
  const totalYieldPool = totalBalance * APR * CFG.investedRatio / 12 * CFG.poolShare;
  const results = leagues.map(league => {
    const balance = league.users * league.average;
    const pool = totalUsers ? totalYieldPool * league.users / totalUsers : 0;
    const winners = league.users ? Math.ceil(league.users * CFG.betaWinnerShare) : 0;
    return { ...league, balance, pool, winners };
  });
  return { totalUsers, totalBalance, totalYieldPool, leagues: results };
}

function estimatedPrizeByPosition(pool, qualifiers, position, balanceCap) {
  if (qualifiers < 1 || position < 1 || position > qualifiers) return 0;
  const progress = qualifiers === 1 ? 0 : (position - 1) / (qualifiers - 1);
  const weight = qualifiers === 1 ? 1 : 5 - 4 * progress;
  const totalWeight = qualifiers === 1 ? 1 : qualifiers * 3;
  return Math.min(pool * weight / totalWeight, balanceCap);
}

// Empates: las personas empatadas desde `position` se reparten a partes iguales
// el peso de los puestos que ocupan. Los puestos fuera del corte pesan 0, así que
// un empate que cruza el corte comparte solo el peso de los puestos que quedaban dentro.
function estimatedTiedPrize(pool, qualifiers, position, tied, balanceCap) {
  if (qualifiers < 1 || position < 1 || position > qualifiers || tied < 1) return 0;
  let share = 0;
  for (let rank = position; rank < position + tied; rank += 1) {
    share += estimatedPrizeByPosition(pool, qualifiers, rank, Infinity);
  }
  return Math.min(share / tied, balanceCap);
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
    $('calc-winners').textContent = competes ? `${fmtInt(r.winners)} de ${fmtInt(r.nL)} (20%)` : 'No clasifica: mínimo 50 €';

    $('cb-pool').textContent = fmtEur(r.poolMonth, 2);
    $('cb-league-share').textContent = `${fmtPct(r.leagueShare * 100, 1)} · ${fmtEur(r.yieldPool * r.leagueShare, 2)}`;
    if ($('cb-sponsor')) $('cb-sponsor').textContent = fmtEur(r.leagueSponsor, 2);
    $('cb-league-n').textContent = fmtInt(r.nL);
    $('cb-winners').textContent = `${fmtInt(r.winners)} de ${fmtInt(r.nL)} (20%)`;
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

function initLeaguePrizeCalculator() {
  const root = document.getElementById('prize-calculator');
  if (!root) return;
  const rate = document.getElementById('prize-apr');
  const status = document.getElementById('prize-calculator-status');
  const results = document.getElementById('prize-calculator-results');
  const totalBalance = document.getElementById('prize-total-balance');
  const totalPool = document.getElementById('prize-total-pool');
  const positionInput = document.getElementById('prize-position');
  const tiedInput = document.getElementById('prize-tied');
  const positionResult = document.getElementById('prize-position-result');
  const positionExamples = document.getElementById('prize-position-examples');
  const labels = ['Liga única'];
  const eur = value => fmtEur(value, 2);
  const integer = value => Math.round(value).toLocaleString('es-ES');

  function renderError(message) {
    status.textContent = message;
    status.hidden = false;
    totalBalance.textContent = '—';
    totalPool.textContent = '—';
    positionResult.textContent = '—';
    positionExamples.replaceChildren();
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 4;
    cell.textContent = 'Revisa los parámetros para estimar la distribución de la bolsa.';
    row.append(cell);
    results.replaceChildren(row);
  }

  function render() {
    const apr = Number(rate.value);
    if (!rate.value.trim() || !Number.isFinite(apr) || apr < 0 || apr > 100) {
      renderError('Introduce una rentabilidad anual entre 0 % y 100 %.');
      return;
    }

    const leagues = [];
    for (let i = 0; i < labels.length; i++) {
      const usersInput = document.getElementById(`prize-users-${i}`);
      const averageInput = document.getElementById(`prize-average-${i}`);
      const users = Number(usersInput.value);
      const average = Number(averageInput.value);
      if (!usersInput.value.trim() || !Number.isInteger(users) || users < 0 || users > 1000000) {
        renderError(`Introduce un número entero de usuarios entre 0 y 1.000.000 para ${labels[i]}.`);
        return;
      }
      if (!averageInput.value.trim() || !Number.isFinite(average)
        || average < Number(averageInput.min) || average > Number(averageInput.max)) {
        renderError(`El saldo medio de ${labels[i]} debe estar dentro del tramo de esa liga.`);
        return;
      }
      leagues.push({ name: labels[i], users, average });
    }

    status.hidden = true;
    const estimate = computeLeaguePrizes({ APR: apr / 100, leagues });
    totalBalance.textContent = eur(estimate.totalBalance);
    totalPool.textContent = eur(estimate.totalYieldPool);
    results.replaceChildren(...estimate.leagues.map(league => {
      const row = document.createElement('tr');
      const cells = [
      league.name,
      integer(league.users),
      eur(league.pool),
      integer(league.winners),
      ];
      cells.forEach(value => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      return row;
    }));

    const league = estimate.leagues[0];
    positionInput.max = String(Math.max(league.winners, 1));
    positionInput.disabled = league.winners === 0;
    if (league.winners === 0) {
      positionInput.value = '1';
      positionResult.textContent = 'No hay participantes que clasifiquen con estos valores.';
      positionExamples.replaceChildren();
      return;
    }

    let position = Number(positionInput.value);
    if (!Number.isInteger(position) || position < 1 || position > league.winners) {
      position = Math.min(Math.max(Math.round(position) || 1, 1), league.winners);
      positionInput.value = String(position);
    }
    let tied = Number(tiedInput.value);
    if (!Number.isInteger(tied) || tied < 1 || tied > league.users) {
      tied = Math.min(Math.max(Math.round(tied) || 1, 1), Math.max(league.users, 1));
      tiedInput.value = String(tied);
    }
    tiedInput.max = String(Math.max(league.users, 1));
    const selectedAllocation = estimatedTiedPrize(league.pool, league.winners, position, tied, league.average);
    const lastRank = position + tied - 1;
    const tieNote = tied === 1
      ? 'Sin empate en tu puesto.'
      : `Empate de ${integer(tied)} personas en los puestos ${integer(position)}–${integer(lastRank)}: se reparten a partes iguales su peso${lastRank > league.winners ? '; el empate cruza el corte, así que entran todas y comparten solo el peso de los puestos que quedaban dentro' : ''}.`;
    positionResult.textContent = `Puesto ${integer(position)} de ${integer(league.winners)} · asignación estimada: ${eur(selectedAllocation)}. ${tieNote}`;

    const examplePositions = [...new Set([1, Math.ceil(league.winners / 2), league.winners])];
    positionExamples.replaceChildren(...examplePositions.map(rank => {
      const row = document.createElement('tr');
      const values = [
        `Puesto ${integer(rank)} de ${integer(league.winners)}`,
        eur(estimatedPrizeByPosition(league.pool, league.winners, rank, league.average)),
      ];
      values.forEach(value => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      return row;
    }));
  }

  root.querySelectorAll('input, select').forEach(input => input.addEventListener('input', render));
  render();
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
  ['.table-container', '.split-chart', '.calc-wrap', '.demo-section', '.faq', '.pending-block', '.collab-wrap', '.cta-card'].forEach(sel =>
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
   DEMO INTERACTIVA (portada, #tour)
   Simula un año en N0Loss con las reglas públicas: aportaciones, la parte
   del ahorrador (60% de lo que genera al 4,5% con el 95% invertido), liga
   por saldo medio de 3 meses, puntuación, asignación ilustrativa y retiradas.
   ======================================================= */
function initTour() {
  const root = document.getElementById('tour');
  if (!root) return;
  const $ = id => document.getElementById(id);
  const eur = n => fmtEur(n, 2);
  const CAP = CFG.capBeta;
  const MONTH_RATE = 0.045 * CFG.investedRatio * CFG.userShare / 12;
  // goal: el objetivo propio (mínimo 30 €). lastNet: ahorro neto contado del último mes.
  // withdrawn: retiradas normales pendientes de descontar del mes en curso.
  // recoverTo: saldo previo a una retirada de emergencia; lo que se reingresa
  // por debajo de ese saldo no cuenta como ahorro nuevo.
  const fresh = () => ({ month: 0, balance: 0, share: 0, streak: 0, amount: 50, history: [], lastNet: 0, atCap: false,
    withdrawn: 0, recoverTo: 0, monthsWithoutNetWithdrawal: 0, emergencyUsed: false, lastGain: 0, note: '' });
  let st = fresh();
  let step = 0;

  const avg3 = () => {
    const last = st.history.slice(-3);
    return last.length ? last.reduce((a, b) => a + b, 0) / last.length : 0;
  };
  const league = () => (st.month ? CFG.leagues.find(l => avg3() <= l.max) || CFG.leagues[CFG.leagues.length - 1] : null);
  const goal = () => Math.max(st.amount, 30);
  const score = () => {
    if (!st.month) return null;
    const C = Math.min(st.monthsWithoutNetWithdrawal / Math.min(st.month, 12), 1);
    const A = st.atCap ? 1 : Math.max(0, Math.min(st.lastNet / goal(), 1));
    const R = Math.min(st.streak, 24) / 24;
    const total = 0.5 * C + 0.35 * A + 0.15 * R;
    return { C, A, R, total };
  };

  function passMonth(amount) {
    const before = st.balance;
    const room = Math.max(CAP - before, 0);
    const paid = Math.min(amount, room);
    let net = paid - st.withdrawn;
    if (net > 0 && st.recoverTo > before) {
      net = Math.max(0, before + paid - st.recoverTo);
      if (before + paid >= st.recoverTo) st.recoverTo = 0;
    }
    const gain = before * MONTH_RATE;
    st.balance += gain + paid;
    st.share += gain;
    st.lastGain = gain;
    st.month += 1;
    // A tope: el mes cuenta como cumplido si no hay retirada neta.
    st.atCap = st.balance >= CAP - 30 && paid - st.withdrawn >= 0;
    st.lastNet = net;
    st.streak = net >= 30 || st.atCap ? st.streak + 1 : 0;
    if (paid - st.withdrawn >= 0) st.monthsWithoutNetWithdrawal += 1;
    st.withdrawn = 0;
    st.history.push(st.balance);
    st.note = paid < amount ? `Has llegado al tope de la beta (${fmtEur(CAP)}): solo se han aportado ${eur(paid)}. Estar a tope cuenta como mes cumplido, así que mantienes la racha.` : '';
  }

  const btn = (label, onClick, primary) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = primary ? 'btn' : 'btn-chip';
    b.textContent = label;
    b.addEventListener('click', () => { onClick(); render(); });
    return b;
  };
  const passBtn = () => btn(`Simular ${fmtEur(st.amount)} de aportación y avanzar un mes`, () => passMonth(st.amount), true);

  const STEPS = [
    {
      title: 'Aportación simulada',
      desc: 'Esta simulación representa una aportación hipotética. No hay integración con MoneyGram ni cuenta financiera; elige una cantidad de ejemplo y avanza unos meses.',
      actions: () => [
        ...[30, 50, 100].map(a => { const b = btn(`${a} €/mes`, () => { st.amount = a; }); b.setAttribute('aria-pressed', String(st.amount === a)); return b; }),
        passBtn(),
      ],
      panel: () => `Aportación elegida: <strong>${fmtEur(st.amount)} al mes</strong>.${st.month ? ` Llevas ${st.month} ${st.month === 1 ? 'mes' : 'meses'} ahorrando.` : ''}`,
    },
    {
      title: 'Estrategia hipotética',
      desc: 'El modelo contempla evaluar bóvedas de DeFindex. No hay una bóveda de N0Loss activa ni fondos invertidos; las cifras de esta pantalla son simuladas.',
      actions: () => [passBtn()],
      panel: () => st.balance
        ? `<strong>${eur(st.balance * CFG.investedRatio)}</strong> asignados hipotéticamente a una estrategia (95%) y <strong>${eur(st.balance * (1 - CFG.investedRatio))}</strong> a una reserva supuesta (5%).`
        : 'Aún no hay saldo simulado: vuelve al paso 1 y elige una aportación de ejemplo.',
    },
    {
      title: 'Reparto propuesto',
      desc: 'El modelo propone un reparto 60/30/10 sobre lo que se genere. No está implementado y no representa un rendimiento observado ni un pago garantizado.',
      actions: () => [passBtn()],
      panel: () => st.month
        ? `El último mes tu parte fue de <strong>${eur(st.lastGain)}</strong>. En total llevas <strong>${eur(st.share)}</strong>.`
        : 'La simulación mostrará una parte hipotética al avanzar meses.',
    },
    {
      title: 'Liga hipotética',
      desc: 'La propuesta contempla ligas agrupadas por saldo medio. No hay ligas activas ni usuarios compitiendo en este momento.',
      actions: () => [passBtn()],
      panel: () => {
        const l = league();
        return l ? `El saldo medio simulado es de <strong>${eur(avg3())}</strong>: en este ejemplo correspondería a <strong>${l.name}</strong> (hasta ${fmtEur(l.max)}).` : 'Este ejemplo necesita al menos un mes simulado para mostrar una liga hipotética.';
      },
    },
    {
      title: 'Puntuación propuesta',
      desc: 'La fórmula de diseño combina constancia (50%), ahorro nuevo frente a tu propio objetivo (35%) y racha (15%). En este ejemplo, tu objetivo es la aportación que elegiste. Todavía no se usa para clasificar usuarios.',
      actions: () => [passBtn()],
      panel: () => {
        const sc = score();
        if (!sc) return 'Aún no hay puntuación en este ejemplo: simula al menos un mes.';
        const pct = n => `${Math.round(n * 100)}%`;
        return `Constancia <strong>${pct(sc.C)}</strong> · Ahorro nuevo <strong>${pct(sc.A)}</strong> (objetivo ${fmtEur(goal())}) · Racha <strong>${pct(sc.R)}</strong><br>Puntuación: <strong>${sc.total.toFixed(2).replace('.', ',')}</strong> sobre 1.${st.atCap ? ' Estás a tope: el mes cuenta como cumplido.' : ''}${st.amount < 30 ? ' Con menos de 30 € netos al mes no sumas racha.' : ''}`;
      },
    },
    {
      title: 'Cierre hipotético',
      desc: 'La propuesta contempla publicar resultados verificables y un plazo de impugnación. No hay ranking, raíz de Merkle ni asignaciones de N0Loss desplegados.',
      actions: () => [passBtn()],
      panel: () => (st.month >= 3
        ? 'Este ejemplo cumple el umbral propuesto de 3 meses; no es una clasificación real.'
        : `En el ejemplo, el umbral propuesto se alcanzaría desde el tercer mes (te ${3 - st.month === 1 ? 'falta 1 mes' : `faltan ${3 - st.month} meses`}).`),
    },
    {
      title: 'Clasificación',
      desc: 'El diseño propone que el 20% con mejor puntuación de una liga clasifique. Quienes empatan se reparten a partes iguales el peso de sus puestos, sin sorteo. Estas reglas aún no están desplegadas.',
      actions: () => [btn('Simular que recibes una asignación', () => {
        const l = league();
        if (st.month < 3 || st.balance < 50 || !l) {
          st.note = 'El ejemplo requiere al menos 3 meses y 50 € de saldo simulado para mostrar el supuesto de clasificación.';
          return;
        }
        st.note = 'Supuesto de asignación simulado. Recibirla no reduce tu puntuación: si sigues cumpliendo tu objetivo, puedes volver a clasificar el mes siguiente. El importe se estimaría por posición. No es una asignación real y no se añade dinero a tu saldo.';
      }, true)],
      panel: () => st.note || 'Pulsa para simular un supuesto de asignación. Recibirla no penaliza tus meses siguientes. No hay asignaciones reales.',
    },
    {
      title: 'Retirada simulada',
      desc: 'No hay retiros disponibles en N0Loss. Este paso solo simula cómo una retirada hipotética afectaría a la fórmula de constancia propuesta; los plazos y comisiones siguen por definir.',
      actions: () => [
        btn('Simular retirada de 100 €', () => {
          const amt = Math.min(100, st.balance);
          st.balance -= amt;
          st.withdrawn += amt;
          st.monthsWithoutNetWithdrawal = 0;
          st.note = `En la simulación, retiraste ${eur(amt)}. Según la fórmula propuesta, esta retirada neta reiniciaría la constancia y se descontaría de tu ahorro neto del mes.`;
        }),
        btn('Simular retirada de emergencia (25%)', () => {
          if (st.emergencyUsed) { st.note = 'En esta simulación ya usaste la retirada de emergencia hipotética de este año.'; return; }
          const amt = st.balance * 0.25;
          st.recoverTo = Math.max(st.recoverTo, st.balance);
          st.balance -= amt;
          st.emergencyUsed = true;
          st.note = `En la simulación, la retirada hipotética es de ${eur(amt)}. El diseño propone que esta excepción no afecte a la constancia, pero lo que reingreses no contará como ahorro nuevo hasta volver a ${eur(st.recoverTo)}. La regla no está implementada.`;
        }),
      ],
      panel: () => st.note || 'Simula estas retiradas hipotéticas para ver cómo afectarían al saldo y a la fórmula propuesta de constancia.',
    },
  ];

  const tabs = [...root.querySelectorAll('[data-step]')];
  function render() {
    const def = STEPS[step];
    $('tour-n').textContent = String(step + 1);
    $('tour-title').textContent = def.title;
    $('tour-desc').textContent = def.desc;
    const actions = $('tour-actions');
    actions.replaceChildren(...def.actions());
    $('tour-prev').disabled = step === 0;
    $('tour-next').textContent = step === STEPS.length - 1 ? 'Volver al inicio ↺' : 'Siguiente →';
    tabs.forEach((t, i) => { t.classList.toggle('is-active', i === step); t.setAttribute('aria-current', i === step ? 'step' : 'false'); });

    $('ts-balance').textContent = eur(st.balance);
    $('ts-month').textContent = String(st.month);
    $('ts-share').textContent = eur(st.share);
    $('ts-streak').textContent = `${st.streak} ${st.streak === 1 ? 'mes' : 'meses'}`;
    $('ts-league').textContent = league()?.name || '—';
    const panel = def.panel();
    $('ts-panel').innerHTML = st.note && step < 6 ? `${panel}<br><span class="ts-note">${st.note}</span>` : panel;
    if (step < 6) st.note = '';
  }

  tabs.forEach((t, i) => t.addEventListener('click', () => { step = i; st.note = ''; render(); }));
  $('tour-prev').addEventListener('click', () => { if (step > 0) { step -= 1; st.note = ''; render(); } });
  $('tour-next').addEventListener('click', () => { step = step === STEPS.length - 1 ? 0 : step + 1; st.note = ''; render(); });
  $('tour-reset').addEventListener('click', () => { st = fresh(); step = 0; render(); });
  render();
}

/* =======================================================
   PROGRESO DE AHORRO (calculadora, #progress)
   Saldo mes a mes con una aportación fija, la parte del ahorrador según
   el rendimiento elegido en la calculadora y el tope de la beta.
   ======================================================= */
function initProgress() {
  const block = document.getElementById('progress');
  if (!block) return;
  const $ = id => document.getElementById(id);
  const amountEl = $('pg-amount');
  const goalEl = $('pg-goal');
  const aprEl = document.getElementById('calc-apr');
  const bars = $('pg-bars');
  const tooltip = $('pg-tooltip');
  const eur = n => fmtEur(n, n < 1000 ? 2 : 0);

  function simulate(amount, apr, months) {
    const rate = apr * CFG.investedRatio * CFG.userShare / 12;
    let balance = 0;
    let interest = 0;
    const rows = [];
    for (let m = 1; m <= months; m++) {
      const gain = balance * rate;
      balance = Math.min(balance + gain + amount, Math.max(CFG.capBeta, balance + gain));
      interest += gain;
      rows.push({ m, balance, interest });
    }
    return rows;
  }

  function render() {
    const amount = parseFloat(amountEl.value) || 0;
    const goal = parseFloat(goalEl.value) || 0;
    const apr = (parseFloat(aprEl?.value) || 4.5) / 100;
    $('pg-amount-val').textContent = fmtEur(amount);
    $('pg-goal-val').textContent = fmtEur(goal);
    block.querySelectorAll('.progress-scenarios button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.amount) === amount)));

    const year = simulate(amount, apr, 12);
    const long = simulate(amount, apr, 120);
    const reach = long.find(r => r.balance >= goal);
    $('pg-months').textContent = reach ? `${reach.m} ${reach.m === 1 ? 'mes' : 'meses'}` : 'Más de 10 años';
    $('pg-balance12').textContent = eur(year[11].balance);
    $('pg-interest12').textContent = eur(year[11].interest);
    $('pg-streak').textContent = amount >= 30 ? '12 meses' : 'Sin racha (mínimo 30 €)';
    const competes = year[11].balance >= CFG.minBalance;
    $('pg-qualifiers').textContent = competes ? 'Clasifica aprox. el 20% de la liga' : 'No compite: mínimo 50 €';

    // Barras: una serie, un color; la escala incluye siempre el objetivo.
    const top = Math.max(goal, ...year.map(r => r.balance)) * 1.08;
    bars.replaceChildren(...year.map(r => {
      const bar = document.createElement('div');
      bar.className = 'pg-bar';
      bar.tabIndex = 0;
      bar.style.setProperty('--h', `${(r.balance / top) * 100}%`);
      const label = `Mes ${r.m}: saldo ${eur(r.balance)}, interés generado y reinvertido ${eur(r.interest)}`;
      bar.setAttribute('aria-label', label);
      bar.dataset.tip = label;
      const fill = document.createElement('span');
      fill.className = 'pg-bar-fill';
      const month = document.createElement('span');
      month.className = 'pg-bar-month';
      month.textContent = String(r.m);
      bar.append(fill, month);
      if (r.m === 12) {
        const value = document.createElement('span');
        value.className = 'pg-bar-value';
        value.textContent = fmtEur(r.balance);
        bar.append(value);
      }
      return bar;
    }));
    const line = $('pg-goal-line');
    line.style.setProperty('--y', `${(goal / top) * 100}%`);
    $('pg-goal-label').textContent = `Objetivo ${fmtEur(goal)}`;

    $('pg-tbody').replaceChildren(...year.map(r => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${r.m}</td><td>${eur(r.balance)}</td><td>${eur(r.interest)}</td>`;
      return tr;
    }));
  }

  // Tooltip por barra (ratón y teclado).
  const show = bar => {
    tooltip.textContent = bar.dataset.tip;
    tooltip.hidden = false;
    const plot = $('pg-plot').getBoundingClientRect();
    const box = bar.getBoundingClientRect();
    const x = Math.min(Math.max(box.left - plot.left + box.width / 2, 90), plot.width - 90);
    tooltip.style.left = `${x}px`;
  };
  const hide = () => { tooltip.hidden = true; };
  bars.addEventListener('mouseover', e => { const b = e.target.closest('.pg-bar'); if (b) show(b); });
  bars.addEventListener('focusin', e => { const b = e.target.closest('.pg-bar'); if (b) show(b); });
  bars.addEventListener('mouseleave', hide);
  bars.addEventListener('focusout', hide);

  block.querySelectorAll('.progress-scenarios button').forEach(b => b.addEventListener('click', () => {
    amountEl.value = b.dataset.amount;
    amountEl.dispatchEvent(new Event('input', { bubbles: true }));
  }));
  [amountEl, goalEl, aprEl].forEach(el => el?.addEventListener('input', render));
  render();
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
    initAffiliateCodeForm,
    initAccountPage,
    initConfirmPage,
    initMyPlace,
    initReferralRanking,
    initInlineWaitlist,
    initCollabForm,
    renderCap,
    initCalculator,
    initLeaguePrizeCalculator,
    initProgress,
    initTour,
    initRangeFill,
    initParamInfoToggles,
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

  if (document.getElementById('waitlist-count')) {
    try {
      await refreshWaitlistCount();
    } catch (err) {
      console.error('[N0Loss] Error en refreshWaitlistCount:', err);
    }
  }
}

document.addEventListener('DOMContentLoaded', initPage);
