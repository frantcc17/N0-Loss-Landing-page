const API_BASE = 'https://n0-loss-landing-page-production.up.railway.app';

const state = {
  waitlistCount: 0,
  cookieAccepted: false,
  activePanel: null,
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ══════════ INTRO ══════════ */
function initIntro() {
  const intro = document.getElementById('intro');
  const start = document.getElementById('intro-start');
  const skip  = document.getElementById('intro-skip');

  const enter = () => {
    intro.classList.add('done');
    intro.setAttribute('aria-hidden', 'true');
    document.body.classList.add('entered');
    setTimeout(() => intro.remove(), 1400);
  };

  if (reducedMotion) { enter(); return; }

  start.addEventListener('click', enter);
  skip.addEventListener('click', enter);
  // Auto-entrada si el usuario no interactúa en 12s
  setTimeout(() => { if (document.body.contains(intro)) enter(); }, 12000);
}

/* ══════════ HUMO (canvas) ══════════ */
function initSmoke() {
  if (reducedMotion) return;
  const canvas = document.getElementById('smoke');
  const ctx = canvas.getContext('2d');
  let w, h, puffs = [];

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }

  function makePuff(initial) {
    return {
      x: Math.random() * w,
      y: initial ? Math.random() * h : h + 120,
      r: 90 + Math.random() * 190,
      vy: 0.12 + Math.random() * 0.3,
      vx: (Math.random() - 0.5) * 0.18,
      alpha: 0.015 + Math.random() * 0.035,
      green: Math.random() < 0.3,
      phase: Math.random() * Math.PI * 2,
    };
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    const t = performance.now() / 1000;

    puffs.forEach(p => {
      p.y -= p.vy;
      p.x += p.vx + Math.sin(t * 0.4 + p.phase) * 0.15;
      if (p.y < -p.r) Object.assign(p, makePuff(false));

      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      const c = p.green ? '0,232,122' : '233,228,216';
      grad.addColorStop(0, `rgba(${c},${p.alpha})`);
      grad.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    });

    requestAnimationFrame(draw);
  }

  resize();
  puffs = Array.from({ length: 22 }, () => makePuff(true));
  window.addEventListener('resize', resize);
  requestAnimationFrame(draw);
}

/* ══════════ CUENTA ATRÁS AL PRÓXIMO VIERNES ══════════ */
function initCountdown() {
  const el = {
    d: document.getElementById('cd-d'),
    h: document.getElementById('cd-h'),
    m: document.getElementById('cd-m'),
    s: document.getElementById('cd-s'),
  };
  if (!el.d) return;

  function nextFriday() {
    const now = new Date();
    const target = new Date(now);
    const day = now.getDay(); // viernes = 5
    let diff = (5 - day + 7) % 7;
    target.setDate(now.getDate() + diff);
    target.setHours(18, 0, 0, 0); // reparto a las 18:00
    if (target <= now) target.setDate(target.getDate() + 7);
    return target;
  }

  let target = nextFriday();

  function tick() {
    const now = new Date();
    let ms = target - now;
    if (ms <= 0) { target = nextFriday(); ms = target - now; }

    const s = Math.floor(ms / 1000);
    el.d.textContent = Math.floor(s / 86400);
    el.h.textContent = String(Math.floor((s % 86400) / 3600)).padStart(2, '0');
    el.m.textContent = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    el.s.textContent = String(s % 60).padStart(2, '0');
  }

  tick();
  setInterval(tick, 1000);
}

/* ══════════ MENÚ Y PANELES ══════════ */
function initMenu() {
  const menu     = document.getElementById('menu');
  const openBtn  = document.getElementById('menu-open');
  const closeBtn = document.getElementById('menu-close');
  const brand    = document.getElementById('brand-home');

  const openMenu = () => {
    menu.classList.add('open');
    menu.setAttribute('aria-hidden', 'false');
    openBtn.setAttribute('aria-expanded', 'true');
  };

  const closeMenu = () => {
    menu.classList.remove('open');
    menu.setAttribute('aria-hidden', 'true');
    openBtn.setAttribute('aria-expanded', 'false');
  };

  openBtn.addEventListener('click', openMenu);
  closeBtn.addEventListener('click', closeMenu);

  brand.addEventListener('click', event => {
    event.preventDefault();
    closeMenu();
    closeActivePanel();
  });

  // Botones del menú → abren paneles
  menu.querySelectorAll('[data-panel]').forEach(button => {
    button.addEventListener('click', () => {
      closeMenu();
      openPanel(button.dataset.panel);
    });
  });

  // Botones de cierre de panel
  document.querySelectorAll('[data-panel-close]').forEach(button => {
    button.addEventListener('click', closeActivePanel);
  });

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (document.querySelector('.modal-bg.open')) return; // los modales tienen prioridad
    if (state.activePanel) { closeActivePanel(); return; }
    if (menu.classList.contains('open')) closeMenu();
  });
}

function openPanel(id) {
  closeActivePanel();
  const panel = document.getElementById(id);
  if (!panel) return;

  panel.classList.add('open');
  panel.setAttribute('aria-hidden', 'false');
  panel.scrollTop = 0;
  state.activePanel = panel;
  document.body.style.overflow = 'hidden';
  setTimeout(() => panel.focus({ preventScroll: true }), 400);

  // Dispara el widget de distribución si el panel lo contiene
  const dist = panel.querySelector('.dist');
  if (dist) setTimeout(() => dist.classList.add('animate'), 600);
}

function closeActivePanel() {
  if (!state.activePanel) return;
  state.activePanel.classList.remove('open');
  state.activePanel.setAttribute('aria-hidden', 'true');
  state.activePanel = null;
  document.body.style.overflow = '';
}

/* ══════════ ACORDEONES Y FAQ ══════════ */
function initAccordions() {
  document.querySelectorAll('.acc-h').forEach(button => {
    button.addEventListener('click', () => {
      const isOpen = button.classList.contains('open');
      const group = button.closest('.acc');
      group.querySelectorAll('.acc-h').forEach(item => {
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

/* ══════════ MODALES ══════════ */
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

/* ══════════ COOKIES ══════════ */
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

/* ══════════ WAITLIST ══════════ */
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
    submitBtn.textContent = 'ENVIANDO…';

    try {
      const result = await submitWaitlist({
        email:   emailInput.value,
        country: country.value,
        size:    size.value,
        source:  'landing_waitlist',
      });

      submitBtn.textContent = '¡GRACIAS! ◦';
      submitBtn.classList.add('btn-success');

      if (typeof result.waitlist_count === 'number') {
        state.waitlistCount = result.waitlist_count;
        renderWaitlistCount();
      }

      form.reset();

      setTimeout(() => {
        submitBtn.disabled = false;
        submitBtn.textContent = 'UNIRME A LA LISTA →';
        submitBtn.classList.remove('btn-success');
      }, 4000);
    } catch (error) {
      submitBtn.textContent = error.message || 'ERROR. REINTENTA';
      setTimeout(() => {
        submitBtn.disabled = false;
        submitBtn.textContent = 'UNIRME A LA LISTA →';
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
  if (counter) {
    counter.textContent = `⚡ ${state.waitlistCount.toLocaleString('es-ES')} personas ya están en la lista de espera`;
  }
}

/* ══════════ TICKER (duplicar contenido para bucle infinito) ══════════ */
function initTicker() {
  const track = document.getElementById('ticker-track');
  if (!track) return;
  track.innerHTML += track.innerHTML;
}

/* ══════════ INICIO ══════════ */
async function initPage() {
  initIntro();
  initSmoke();
  initCountdown();
  initMenu();
  initAccordions();
  initFaq();
  initModals();
  initCookieBanner();
  initWaitlistForm();
  initTicker();
  renderWaitlistCount();
  await refreshWaitlistCount();
}

document.addEventListener('DOMContentLoaded', initPage);
