// La API vive en el mismo despliegue de Vercel (/api). En local (Live Server)
// apunta al backend arrancado con `npm run dev`.
const API_BASE = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:3000/api'
  : '/api';

const state = {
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

  // Quien llega con un enlace de invitación (?invita=CÓDIGO) lo encuentra ya escrito.
  const linkInvite = storedInvite();
  if (linkInvite) registerForm.elements.invite.value = linkInvite;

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
        source: withRef('account_signup'),
      });
      if (result.authenticated) enterDemo();
      else {
        registerForm.reset();
        showStatus(result.message || 'Revisa tu email para activar la cuenta.');
      }
    } catch (err) {
      // Un código de enlace que no vale no debe impedir el alta: se quita y se avisa.
      if (linkInvite && registerForm.elements.invite.value === linkInvite && /código de referido/i.test(err.message)) {
        registerForm.elements.invite.value = '';
        showStatus('El código de tu enlace no es válido y lo hemos quitado. Vuelve a pulsar «Crear cuenta» para seguir sin él.', true);
      } else showStatus(err.message, true);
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
   Es la única calculadora de la web. Modelo trimestral (config/params.v3.json): la bolsa de un
   trimestre es el 30% de lo que genera el ahorro de todos; cobra una parte de la liga; lo que
   aportan los patrocinadores compra plazas extra al premio medio, y el premio de cada persona
   pesa según su escalón de racha. Las reglas llegan en los data-* del bloque, que escribe
   scripts/build-pages.js desde los parámetros: aquí no se escribe ningún número de la liga.
   ======================================================= */

// Tope que muestran los textos [data-cap] de la web.
const CFG = { capBeta: 1000 };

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

// Reglas del estimador, de los data-* del bloque (puntos básicos como en los parámetros).
function quarterRules(root) {
  const n = key => Number(root.dataset[key]);
  return {
    invested: n('investedBps') / 10000,
    poolShare: n('poolBps') / 10000,
    months: n('months'),
    slots: n('slotsBps') / 10000,
    sponsorShare: n('sponsorBps') / 10000,
    liston: n('listonBps') / 10000,
    weights: String(root.dataset.weights || '').split(',').map(Number).filter(w => w > 0),
  };
}

// Un trimestre de la liga inicial, como el motor: plazas de la liga (redondeo a la par), plazas
// extra que compra el patrocinador al premio medio y lo que se reparte de verdad.
function computeQuarter(rules, { APR, users, average, aspirantShare, sponsorQuarter = 0 }) {
  const balance = users * average;
  const yieldPool = balance * APR * rules.invested / 12 * rules.poolShare * rules.months;
  const sponsorPool = users ? sponsorQuarter * rules.sponsorShare : 0;
  const aspirants = Math.round(users * aspirantShare);
  const baseWinners = Math.min(roundHalfEven(users * rules.slots), aspirants);
  const average_ = baseWinners > 0 ? yieldPool / baseWinners : 0;
  const extra = average_ > 0 ? Math.floor(sponsorPool / average_) : 0;
  const winners = Math.min(aspirants, baseWinners + extra);
  const extraUsed = winners - baseWinners;
  const paid = baseWinners === 0 ? 0 : extraUsed === extra ? yieldPool + sponsorPool : yieldPool + extraUsed * average_;
  return {
    balance, yieldPool, sponsorPool, totalPool: yieldPool + sponsorPool, aspirants, baseWinners, extraSlots: extraUsed, winners,
    averagePrize: winners > 0 ? paid / winners : 0,
    // Cada cuántos trimestres le toca a un aspirante, con la rotación por turnos.
    turn: winners > 0 ? aspirants / winners : null,
  };
}

// Premio de un premiado de cada escalón si los premiados se reparten a partes iguales entre escalones.
function prizeByRung(rules, averagePrize) {
  const mean = rules.weights.reduce((a, b) => a + b, 0) / rules.weights.length;
  return rules.weights.map(w => ({ weight: w, prize: mean > 0 ? averagePrize * w / mean : 0, liston: mean > 0 ? averagePrize * w * rules.liston / mean : 0 }));
}

// Redondeo a la par, como el motor de la liga (roundHalfEven).
function roundHalfEven(x) {
  const floor = Math.floor(x);
  const diff = x - floor;
  if (diff > 0.5 + 1e-12) return floor + 1;
  if (diff < 0.5 - 1e-12) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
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
  const rules = quarterRules(root);
  const field = id => document.getElementById(id);
  const rate = field('prize-apr');
  const sponsor = field('prize-sponsor');
  const usersInput = field('prize-users-0');
  const averageInput = field('prize-average-0');
  const aspirantsInput = field('prize-aspirants');
  const status = field('prize-calculator-status');
  const results = field('prize-calculator-results');
  const turn = field('prize-turn');
  const rungs = field('prize-rung-examples');
  const out = { balance: field('prize-total-balance'), yield: field('prize-yield-pool'), sponsor: field('prize-sponsor-pool'), total: field('prize-total-pool') };
  const eur = value => fmtEur(value, 2);
  const integer = value => Math.round(value).toLocaleString('es-ES');
  const row = cells => {
    const tr = document.createElement('tr');
    for (const value of cells) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.append(td);
    }
    return tr;
  };

  function renderError(message) {
    status.textContent = message;
    status.hidden = false;
    for (const el of Object.values(out)) if (el) el.textContent = '—';
    turn.textContent = '—';
    rungs.replaceChildren();
    const tr = row(['Revisa los parámetros para estimar la bolsa.']);
    tr.firstChild.colSpan = 4;
    results.replaceChildren(tr);
  }

  function render() {
    const apr = Number(rate.value);
    if (!rate.value.trim() || !Number.isFinite(apr) || apr < 0 || apr > 100) return renderError('Introduce una rentabilidad anual entre 0 % y 100 %.');
    const sponsorQuarter = sponsor.value.trim() ? Number(sponsor.value) : 0;
    if (!Number.isFinite(sponsorQuarter) || sponsorQuarter < 0 || sponsorQuarter > 1000000) {
      return renderError('Introduce una aportación de patrocinadores entre 0 € y 1.000.000 € por trimestre.');
    }
    const users = Number(usersInput.value);
    if (!usersInput.value.trim() || !Number.isInteger(users) || users < 0 || users > 1000000) {
      return renderError('Introduce un número entero de usuarios entre 0 y 1.000.000.');
    }
    const average = Number(averageInput.value);
    if (!averageInput.value.trim() || !Number.isFinite(average) || average < Number(averageInput.min) || average > Number(averageInput.max)) {
      return renderError('El saldo medio debe estar dentro del tramo de la liga inicial.');
    }
    const share = Number(aspirantsInput.value);
    if (!aspirantsInput.value.trim() || !Number.isFinite(share) || share < 1 || share > 100) {
      return renderError('Introduce qué parte de la liga cumple el trimestre, entre 1 % y 100 %.');
    }

    status.hidden = true;
    const q = computeQuarter(rules, { APR: apr / 100, users, average, aspirantShare: share / 100, sponsorQuarter });
    out.balance.textContent = eur(q.balance);
    out.yield.textContent = eur(q.yieldPool);
    out.sponsor.textContent = eur(q.sponsorPool);
    out.total.textContent = eur(q.totalPool);
    results.replaceChildren(row([
      'Liga inicial',
      integer(q.aspirants),
      q.extraSlots ? `${integer(q.winners)} (${integer(q.extraSlots)} del patrocinador)` : integer(q.winners),
      eur(q.averagePrize),
    ]));
    turn.textContent = q.turn === null
      ? 'Con estos valores nadie cobra este trimestre.'
      : `Cobran ${integer(q.winners)} de ${integer(q.aspirants)} aspirantes: con los turnos, a quien cumple siempre le toca cada ${q.turn.toLocaleString('es-ES', { maximumFractionDigits: 1 })} trimestres.`;
    rungs.replaceChildren(...prizeByRung(rules, q.averagePrize).map((r, i) => row([`Escalón ${i + 1} (×${r.weight})`, eur(r.prize), eur(r.liston)])));
  }

  root.querySelectorAll('input, select').forEach(input => input.addEventListener('input', render));
  render();
}

/* =======================================================
   WIDGETS SENCILLOS (/como-funciona, /ligas y /patrocinadores)
   Las reglas llegan en data-*, escritas desde los parámetros.
   ======================================================= */
const intEs = n => n.toLocaleString('es-ES', { useGrouping: 'always' });
const plural = (n, one, many) => `${intEs(n)} ${n === 1 ? one : many}`;

// Valor visible de cada deslizador: <output data-range-out="id" data-unit=" €">.
function initRangeOutputs() {
  document.querySelectorAll('input[type="range"]').forEach(input => {
    const paint = () => {
      const span = Number(input.max) - Number(input.min);
      input.style.setProperty('--fill', `${span > 0 ? (Number(input.value) - Number(input.min)) / span * 100 : 0}%`);
    };
    input.addEventListener('input', paint);
    paint();
  });
  document.querySelectorAll('[data-range-out]').forEach(out => {
    const input = document.getElementById(out.dataset.rangeOut);
    if (!input) return;
    const render = () => { out.textContent = `${intEs(Number(input.value))}${out.dataset.unit || ''}`; };
    input.addEventListener('input', render);
    render();
  });
}

// Lo que consigue quien cumple `months` meses seguidos: sin rendimiento, premios ni estrellas de Paciencia o Listón.
function habitOutcome(rules, { amount, months }) {
  return {
    saved: amount * months,
    stars: months * rules.perMonth + Math.floor(months / rules.streakEvery) * rules.streakStars,
    chances: Math.floor(months / rules.quarter),
    overCap: amount * months > rules.cap,
  };
}

function initHabitCalculator() {
  const root = document.getElementById('calculadora-habito');
  if (!root) return;
  const n = key => Number(root.dataset[key]);
  const rules = { perMonth: n('perMonth'), streakEvery: n('streakEvery'), streakStars: n('streakStars'), quarter: n('quarter'), cap: n('capCents') / 100 };
  const el = id => document.getElementById(id);
  const render = () => {
    const amount = Number(el('habit-amount').value);
    const months = Number(el('habit-months').value);
    const r = habitOutcome(rules, { amount, months });
    el('habit-amount-out').textContent = fmtEur(amount);
    el('habit-months-out').textContent = plural(months, 'mes', 'meses');
    el('habit-saved').textContent = fmtEur(r.saved);
    el('habit-stars').textContent = intEs(r.stars);
    el('habit-chances').textContent = intEs(r.chances);
    el('habit-cap').hidden = !r.overCap;
  };
  root.querySelectorAll('input').forEach(i => i.addEventListener('input', render));
  render();
}

// Escalón de una racha (-1 si aún no llega al primero) y en cuántos meses se queda tras un fallo:
// el principio del escalón anterior, como el motor.
function ladderAt(rungMonths, streak) {
  const rung = rungMonths.filter(m => streak >= m).length - 1;
  const next = rungMonths[rung + 1];
  return { rung, toNext: next === undefined ? null : next - streak, afterFail: rung > 0 ? rungMonths[rung - 1] : 0 };
}

function initLadder() {
  const root = document.getElementById('escalera');
  if (!root) return;
  const months = root.dataset.rungMonths.split(',').map(Number);
  const input = document.getElementById('streak-months');
  const cards = [...root.querySelectorAll('[data-rung]')];
  const render = () => {
    const streak = Number(input.value);
    const { rung, toNext, afterFail } = ladderAt(months, streak);
    document.getElementById('streak-months-out').textContent = plural(streak, 'mes', 'meses');
    cards.forEach((card, i) => {
      card.classList.toggle('is-current', i === rung);
      card.classList.toggle('is-done', i < rung);
      if (i === rung) card.setAttribute('aria-current', 'step'); else card.removeAttribute('aria-current');
    });
    const where = rung < 0 ? 'Aún no estás en la escalera.' : `Estás en el escalón ${rung + 1}.`;
    const goal = toNext === null
      ? 'Es el más alto: a mantenerlo.'
      : `Te ${toNext === 1 ? 'falta 1 mes' : `faltan ${toNext} meses`} para el escalón ${rung + 2}.`;
    document.getElementById('streak-next').textContent = `${where} ${goal}`;
    document.getElementById('streak-fail').textContent = streak === 0 ? '' : afterFail > 0
      ? `Si fallas un mes, tu racha baja a ${plural(afterFail, 'mes', 'meses')}, no a cero.`
      : 'Si fallas un mes ahora, tu racha empieza de nuevo.';
  };
  input.addEventListener('input', render);
  render();
}

// Supuestos del ejemplo de patrocinio, los mismos con los que arranca el estimador de /ligas.
const SPONSOR_EXAMPLE = { APR: 0.03, average: 500, aspirantShare: 0.6 };

function initSponsorCalculator() {
  const root = document.getElementById('calculadora-patrocinio');
  if (!root) return;
  const rules = quarterRules(root);
  const el = id => document.getElementById(id);
  const render = () => {
    const amount = Number(el('sponsor-amount').value);
    const q = computeQuarter(rules, { ...SPONSOR_EXAMPLE, users: Number(el('sponsor-users').value), sponsorQuarter: amount });
    el('sponsor-extra').textContent = `+${intEs(q.extraSlots)}`;
    el('sponsor-prizes').textContent = fmtEur(q.sponsorPool);
    el('sponsor-ops').textContent = fmtEur(amount - q.sponsorPool);
    // Cobran todos los aspirantes: lo que sobra pasa al trimestre siguiente.
    const carry = q.winners === q.aspirants ? q.sponsorPool - q.extraSlots * (q.yieldPool / q.baseWinners) : 0;
    el('sponsor-carry').hidden = carry < 1;
    el('sponsor-carry').textContent = `¡Cobran todas las personas que cumplen! Sobran ${fmtEur(Math.floor(carry))} para el trimestre siguiente.`;
  };
  root.querySelectorAll('input').forEach(i => i.addEventListener('input', render));
  render();
}

// Un enlace a algo que está dentro de un desplegable lo abre (/ligas#historial).
function initDetailsHash() {
  const open = () => {
    const target = location.hash.length > 1 ? document.getElementById(location.hash.slice(1)) : null;
    const details = target?.closest('details');
    if (details && !details.open) { details.open = true; target.scrollIntoView(); }
  };
  window.addEventListener('hashchange', open);
  open();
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

// Botón fijo del reto en móvil: aparece al pasar el
// formulario del hero y se esconde cuando el bloque final está a la vista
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
    initAffiliateCodeForm,
    initAccountPage,
    initConfirmPage,
    initMyPlace,
    initReferralRanking,
    initCollabForm,
    renderCap,
    initLeaguePrizeCalculator,
    initRangeOutputs,
    initHabitCalculator,
    initLadder,
    initSponsorCalculator,
    initDetailsHash,
    initSavingsCalculator,
    initMotion,
    initMobileCta,
    initCohortStart,
    initCeroReplay,
    initTransactions,
  ];

  for (const step of steps) {
    try {
      step();
    } catch (err) {
      console.error(`[N0Loss] Error en ${step.name}:`, err);
    }
  }
}

/* =======================================================
   RETO DE ENERO (params v4): antes del 1 de enero, el bloque
   «Empezar» habla de la cohorte y enseña cuántas plazas hay
   reservadas; desde ese día, invita a empezar sin más.
   ======================================================= */
// Con pocas plazas el número resta en vez de sumar: no se enseña hasta esta cifra.
const MIN_RESERVATIONS_SHOWN = 100;

// Repite la animación de Cero: volver a insertar el dibujo reinicia sus animaciones CSS.
function initCeroReplay() {
  document.getElementById('cero-replay')?.addEventListener('click', () => {
    const svg = document.querySelector('#cero svg');
    svg?.replaceWith(svg.cloneNode(true));
  });
}

function initCohortStart() {
  document.querySelectorAll('[data-cohort-start]').forEach(renderCohortStart);
}

function renderCohortStart(section) {
  const start = section.dataset.cohortStart;
  // Fecha de hoy en Madrid (YYYY-MM-DD): el reto cierra y arranca a las 00:00 de Madrid.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const started = today >= start;
  section.querySelectorAll('[data-before-start]').forEach(el => { el.hidden = started; });
  section.querySelectorAll('[data-after-start]').forEach(el => { el.hidden = !started; });
  if (started) return;
  const counter = section.querySelector('[data-reservations]');
  if (!counter) return;
  fetch(`${API_BASE}/demo/reservations`)
    .then(response => (response.ok ? response.json() : null))
    .then(result => {
      if (!result || !result.startsOn || typeof result.count !== 'number' || result.count < MIN_RESERVATIONS_SHOWN) return;
      const n = result.count.toLocaleString('es-ES');
      counter.textContent = '';
      const strong = document.createElement('strong');
      strong.textContent = n;
      counter.append(strong, result.count === 1 ? ' persona ya tiene plaza para el 1 de enero' : ' personas ya tienen plaza para el 1 de enero');
      counter.hidden = false;
    })
    .catch(() => undefined);
}

/* =======================================================
   TRANSACCIONES (/transacciones)
   ======================================================= */
const TX_EXPLORER = 'https://stellar.expert/explorer/testnet/tx/';
const TX_KINDS = {
  mint: 'Nómina de prueba',
  burn: 'Pago de un imprevisto',
  vault_deposit: 'Ahorro',
  vault_withdraw: 'Retirada',
  claim: 'Premio cobrado',
  account_create: 'Cuenta de prueba creada',
  account_trust: 'Cuenta preparada para nEUR',
  vault_deploy: 'Hucha de la liga creada',
  vault_seed_mint: 'Depósito inicial de la hucha',
  vault_seed: 'Depósito inicial de la hucha',
  close_mint_yield: 'Cierre: rendimiento simulado',
  close_report_yield: 'Cierre: reparto del rendimiento',
  close_loss: 'Cierre: pérdida simulada',
  close_fund_mint: 'Cierre: fondos para premios',
  close_fund: 'Cierre: bolsa de premios financiada',
  close_publish: 'Cierre: lista de premios publicada',
  ttl_extend: 'Mantenimiento de los contratos',
  group_exit: 'Paso a la liga: salida de la hucha anterior',
  group_enter: 'Paso a la liga: entrada en la nueva hucha',
};
const TX_ORIGINS = { people: 'Participante', team: 'Equipo', auto: 'Automática' };

function txItem(tx) {
  const li = document.createElement('li');
  const text = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = TX_KINDS[tx.kind] || 'Operación del reto';
  const detail = document.createElement('span');
  const when = tx.at ? new Date(tx.at).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  detail.textContent = [when, tx.league ? `Liga ${tx.league}` : ''].filter(Boolean).join(' · ');
  text.append(title, detail);
  const tag = document.createElement('span');
  tag.className = `tx-tag tx-${tx.origin}`;
  tag.textContent = TX_ORIGINS[tx.origin] || '';
  li.append(text, tag);
  // Solo se enlaza un identificador con la forma de una transacción de Stellar.
  if (/^[0-9a-f]{64}$/i.test(tx.tx)) {
    const link = document.createElement('a');
    link.href = TX_EXPLORER + tx.tx;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = `${tx.tx.slice(0, 8)}…`;
    link.setAttribute('aria-label', `Ver en el explorador: ${title.textContent}, ${tx.tx.slice(0, 8)}`);
    li.append(link);
  }
  return li;
}

function initTransactions() {
  const root = document.querySelector('[data-tx-list]');
  if (!root) return;
  const list = root.querySelector('[data-tx-items]');
  const status = root.querySelector('[data-tx-status]');
  const more = root.querySelector('[data-tx-more]');
  let origin = '';
  let next = null;
  let request = 0;

  const load = async fresh => {
    const mine = ++request;
    if (fresh) {
      next = null;
      list.replaceChildren();
    }
    more.hidden = true;
    status.hidden = false;
    status.textContent = 'Cargando transacciones…';
    const params = new URLSearchParams();
    if (origin) params.set('origin', origin);
    if (next) params.set('before', next);
    try {
      const response = await fetch(`${API_BASE}/demo/transactions?${params}`);
      if (!response.ok) throw new Error(String(response.status));
      const result = await response.json();
      if (mine !== request) return; // Se ha cambiado de filtro mientras cargaba.
      root.querySelectorAll('[data-tx-total]').forEach(el => {
        el.textContent = Number(result.totals[el.dataset.txTotal] || 0).toLocaleString('es-ES');
      });
      list.append(...result.items.map(txItem));
      next = result.next;
      more.textContent = 'Ver más';
      more.hidden = !next;
      status.textContent = list.children.length ? '' : 'Todavía no hay transacciones de este tipo.';
      status.hidden = list.children.length > 0;
    } catch {
      if (mine !== request) return;
      status.textContent = 'No hemos podido cargar las transacciones.';
      more.textContent = 'Volver a intentarlo';
      more.hidden = false;
    }
  };

  root.querySelectorAll('[data-tx-filter]').forEach(button => {
    button.addEventListener('click', () => {
      origin = button.dataset.txFilter;
      root.querySelectorAll('[data-tx-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
      load(true);
    });
  });
  more.addEventListener('click', () => load(false));
  load(true);
}

document.addEventListener('DOMContentLoaded', initPage);
