const state = {
  waitlistCount: 0,
  cookieAccepted: false,
};

function initTabs() {
  const tabs = document.querySelectorAll('.tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });
}

function switchTab(target) {
  document.querySelectorAll('.tab').forEach(tab => {
    const active = tab.dataset.tab === target;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active);
  });
  document.querySelectorAll('.tc').forEach(panel => {
    panel.classList.toggle('active', panel.dataset.panel === target);
  });
}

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
    button.addEventListener('click', () => {
      openModal(button.dataset.modalTarget);
    });
  });

  document.querySelectorAll('[data-modal-close]').forEach(button => {
    button.addEventListener('click', () => {
      closeModal(button.closest('.modal-bg'));
    });
  });

  document.querySelectorAll('.modal-bg').forEach(overlay => {
    overlay.addEventListener('click', event => {
      if (event.target === overlay) {
        closeModal(overlay);
      }
    });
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
  const banner = document.getElementById('cookie-banner');
  const acceptButton = document.getElementById('accept-cookies');
  const configButton = document.getElementById('config-cookies');
  const closeConfig = document.getElementById('close-cookie-config');
  const configPanel = document.getElementById('cookie-config-panel');

  state.cookieAccepted = localStorage.getItem('n0loss_cookie_consent') === 'true';
  if (state.cookieAccepted) {
    banner.classList.add('hidden');
    return;
  }

  acceptButton.addEventListener('click', () => {
    localStorage.setItem('n0loss_cookie_consent', 'true');
    banner.classList.add('hidden');
  });

  configButton.addEventListener('click', () => {
    configPanel.classList.toggle('hidden');
  });

  closeConfig.addEventListener('click', () => {
    configPanel.classList.add('hidden');
  });
}

function initWaitlistForm() {
  const form = document.getElementById('waitlist-form');
  if (!form) return;

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submitButton = form.querySelector('button[type="submit"]');
    const emailInput = form.querySelector('input[name="email"]');
    const country = form.querySelector('select[name="country"]');
    const size = form.querySelector('select[name="size"]');

    submitButton.disabled = true;
    submitButton.textContent = 'Enviando...';

    const payload = {
      email: emailInput.value,
      country: country.value,
      size: size.value,
      source: 'landing_waitlist',
    };

    try {
      await submitWaitlist(payload);
      submitButton.textContent = '¡Gracias!';
      submitButton.classList.add('btn-success');
      state.waitlistCount += 1;
      renderWaitlistCount();
      form.reset();
    } catch (error) {
      submitButton.textContent = error.message || 'Error. Reintenta';
      setTimeout(() => {
        submitButton.disabled = false;
        submitButton.textContent = 'Únete →';
      }, 1800);
    }
  });
}

async function submitWaitlist(data) {
  const response = await fetch('http://localhost:3000/waitlist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result.message || 'No se pudo guardar tu solicitud');
  }

  return result;
}

async function refreshWaitlistCount() {
  try {
    const response = await fetch('http://localhost:3000/waitlist/count');
    const result = await response.json().catch(() => ({}));
    if (response.ok && typeof result.count === 'number') {
      state.waitlistCount = result.count;
      renderWaitlistCount();
    }
  } catch (error) {
    console.error('No se pudo actualizar el contador:', error);
  }
}

function renderWaitlistCount() {
  const counter = document.getElementById('waitlist-count');
  if (counter) {
    counter.textContent = `⚡ ${state.waitlistCount} personas ya están en la lista de espera`;
  }
}

function animateStats() {
  const target = document.getElementById('spool');
  if (!target) return;

  let current = 0;
  const end = 847320;
  const step = Math.ceil(end / 80);

  const interval = setInterval(() => {
    current = Math.min(current + step, end);
    target.textContent = `$${current.toLocaleString('es-ES')}`;
    if (current >= end) {
      clearInterval(interval);
    }
  }, 20);
}

async function initPage() {
  initTabs();
  initAccordions();
  initFaq();
  initScrollButtons();
  initModals();
  initCookieBanner();
  initWaitlistForm();
  renderWaitlistCount();
  await refreshWaitlistCount();
  animateStats();
}

document.addEventListener('DOMContentLoaded', initPage);
