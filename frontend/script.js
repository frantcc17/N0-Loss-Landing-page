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
  const nextPath = safeNextPath(new URLSearchParams(location.search).get('next'));
  const enterDemo = () => location.replace(nextPath);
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
        location.replace(nextPath);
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
   ESTIMADOR DE LA BOLSA DE LA LIGA (/ligas#calculadora-premios)
   Es la única calculadora de la web: la bolsa es el 30% de lo que genera
   el ahorro de todos más lo que aporten los patrocinadores cada mes. Usa las mismas reglas
   que la demo (config/params.v2.json): 90% invertido, clasifica el 20% y los puestos pesan
   5, 3, 2 y 1 según su percentil; los empatados se reparten a partes iguales. Testnet y beta: clasifica el 20% con mejor puntuación
   de la liga única; los empatados se reparten el peso de sus puestos.
   ======================================================= */

// Parámetros del modelo, en un único sitio.
const CFG = {
  userShare: 0.60, poolShare: 0.30, opsShare: 0.10, investedRatio: 0.90,
  betaWinnerShare: 0.20,
  // Peso de cada puesto según su percentil (puesto / participantes), como prizes.tiers.
  tiers: [{ upTo: 0.01, weight: 5 }, { upTo: 0.05, weight: 3 }, { upTo: 0.10, weight: 2 }, { upTo: 0.20, weight: 1 }],
  capBeta: 1000,
  minBalance: 50,                      // saldo mínimo para competir en las ligas
  leagues: [{ name: 'Liga inicial', max: 1000, share: 1, avg: 500 }],
};

const fmtEur = (n, d = 0) =>
  `${n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' })} €`;

// Savings calculator of the guide «Cuánto ahorrar al mes»: the 10–20% reference (never more than
// what is left after essential expenses), the 50/30/20 rule and the months to build the cushion.
function savingsPlan({ income, essentials, months }) {
  const inc = Math.max(0, Math.round(Number(income) || 0));
  const ess = Math.max(0, Math.round(Number(essentials) || 0));
  const margin = Math.max(0, inc - ess);
  const low = Math.min(Math.round(inc * 0.1), margin);
  const high = Math.min(Math.round(inc * 0.2), margin);
  const cushion = ess * (Number(months) === 6 ? 6 : 3);
  return {
    low,
    high,
    rule: { needs: Math.round(inc * 0.5), personal: Math.round(inc * 0.3), savings: Math.round(inc * 0.2) },
    cushion,
    monthsToCushion: high > 0 ? Math.ceil(cushion / high) : null,
    essentialsOverHalf: inc > 0 && ess > inc * 0.5,
    noMargin: inc > 0 && margin === 0,
  };
}

function initSavingsCalculator() {
  const box = document.querySelector('[data-savings-calc]');
  if (!box) return;
  const field = name => box.querySelector(`[name="${name}"]`);
  const out = name => box.querySelector(`[data-out="${name}"]`);
  const render = () => {
    const plan = savingsPlan({ income: field('income').value, essentials: field('essentials').value, months: field('months').value });
    out('range').textContent = plan.high > 0 ? `${fmtEur(plan.low)} – ${fmtEur(plan.high)}` : 'Empieza con 20 o 30 € al mes';
    out('rule').textContent = `${fmtEur(plan.rule.needs)} necesidades · ${fmtEur(plan.rule.personal)} personales · ${fmtEur(plan.rule.savings)} ahorro`;
    out('cushion').textContent = plan.monthsToCushion
      ? `${fmtEur(plan.cushion)}, en ${plan.monthsToCushion} ${plan.monthsToCushion === 1 ? 'mes' : 'meses'} ahorrando ${fmtEur(plan.high)} al mes`
      : fmtEur(plan.cushion);
    const note = out('note');
    note.textContent = plan.noMargin
      ? 'Tus gastos esenciales igualan o superan tus ingresos. Empieza por revisarlos y aparta lo que puedas, aunque sea poco: lo importante es el hábito.'
      : plan.essentialsOverHalf
        ? 'Tus gastos esenciales superan el 50% de tus ingresos: es habitual en ciudades caras. Ajusta el 30% de gastos personales para mantener el hueco del ahorro.'
        : '';
    note.hidden = !note.textContent;
  };
  box.addEventListener('input', render);
  box.addEventListener('change', render);
  render();
}

// sponsorMonthly: euros al mes que los patrocinadores aportan a la bolsa (se suman enteros).
function computeLeaguePrizes({ APR, leagues, sponsorMonthly = 0 }) {
  const totalUsers = leagues.reduce((sum, league) => sum + league.users, 0);
  const totalBalance = leagues.reduce((sum, league) => sum + league.users * league.average, 0);
  const totalYieldPool = totalBalance * APR * CFG.investedRatio / 12 * CFG.poolShare;
  const sponsorPool = totalUsers ? sponsorMonthly : 0;
  const totalPool = totalYieldPool + sponsorPool;
  const results = leagues.map(league => {
    const balance = league.users * league.average;
    const pool = totalUsers ? totalPool * league.users / totalUsers : 0;
    const winners = league.users ? roundHalfEven(league.users * CFG.betaWinnerShare) : 0;
    return { ...league, balance, pool, winners };
  });
  return { totalUsers, totalBalance, totalYieldPool, sponsorPool, totalPool, leagues: results };
}

// Redondeo a la par, como el motor de la liga (roundHalfEven).
function roundHalfEven(x) {
  const floor = Math.floor(x);
  const diff = x - floor;
  if (diff > 0.5 + 1e-12) return floor + 1;
  if (diff < 0.5 - 1e-12) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

// Peso del puesto `rank` entre `users` participantes; 0 fuera de los niveles.
function tierWeight(rank, users) {
  const pct = rank / users;
  const tier = CFG.tiers.find(t => pct <= t.upTo + 1e-12);
  return tier ? tier.weight : 0;
}

function totalWeight(users, qualifiers) {
  let sum = 0;
  for (let rank = 1; rank <= qualifiers; rank += 1) sum += tierWeight(rank, users);
  return sum;
}

function estimatedPrizeByPosition(pool, qualifiers, position, users) {
  if (qualifiers < 1 || position < 1 || position > qualifiers) return 0;
  const sum = totalWeight(users, qualifiers);
  return sum > 0 ? pool * tierWeight(position, users) / sum : 0;
}

// Empates: las personas empatadas desde `position` se reparten a partes iguales
// el peso de los puestos que ocupan. Los puestos fuera del corte pesan 0, así que
// un empate que cruza el corte comparte solo el peso de los puestos que quedaban dentro.
function estimatedTiedPrize(pool, qualifiers, position, tied, users) {
  if (qualifiers < 1 || position < 1 || position > qualifiers || tied < 1) return 0;
  let share = 0;
  for (let rank = position; rank < position + tied; rank += 1) {
    share += estimatedPrizeByPosition(pool, qualifiers, rank, users);
  }
  return share / tied;
}

// Rellena cualquier texto que muestre el tope ([data-cap]) desde CFG.
function renderCap() {
  document.querySelectorAll('[data-cap]').forEach(el => { el.textContent = fmtEur(CFG.capBeta); });
}

/**
 * Destino tras iniciar sesión o confirmar el email: una ruta de este sitio (empieza por «/»,
 * sin «//» ni barras invertidas, para no saltar a otro dominio); si no, la demo, en /reto.
 */
function safeNextPath(next) {
  if (typeof next !== 'string' || !/^\/(?![\/\\])[A-Za-z0-9/_\-.?=&%#]*$/.test(next)) return '/reto';
  return next;
}

function initLeaguePrizeCalculator() {
  const root = document.getElementById('prize-calculator');
  if (!root) return;
  const rate = document.getElementById('prize-apr');
  const sponsor = document.getElementById('prize-sponsor');
  const yieldPool = document.getElementById('prize-yield-pool');
  const sponsorPool = document.getElementById('prize-sponsor-pool');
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
    if (yieldPool) yieldPool.textContent = '—';
    if (sponsorPool) sponsorPool.textContent = '—';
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
    const sponsorMonthly = sponsor && sponsor.value.trim() ? Number(sponsor.value) : 0;
    if (!Number.isFinite(sponsorMonthly) || sponsorMonthly < 0 || sponsorMonthly > 1000000) {
      renderError('Introduce una aportación mensual de patrocinadores entre 0 € y 1.000.000 €.');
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
    const estimate = computeLeaguePrizes({ APR: apr / 100, leagues, sponsorMonthly });
    totalBalance.textContent = eur(estimate.totalBalance);
    if (yieldPool) yieldPool.textContent = eur(estimate.totalYieldPool);
    if (sponsorPool) sponsorPool.textContent = eur(estimate.sponsorPool);
    totalPool.textContent = eur(estimate.totalPool);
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
    const selectedAllocation = estimatedTiedPrize(league.pool, league.winners, position, tied, league.users);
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
        eur(estimatedPrizeByPosition(league.pool, league.winners, rank, league.users)),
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
   MENÚ DESPLEGABLE (☰), FORMULARIO DEL HERO Y BARRA FIJA EN MÓVIL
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
  const heroForm = document.getElementById('hero-cta');
  const banner = document.getElementById('cookie-banner');
  const button = bar.querySelector('a, button');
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
    initLeaguePrizeCalculator,
    initSavingsCalculator,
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
