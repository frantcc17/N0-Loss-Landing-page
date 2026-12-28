// One door: the reto is the only sign-up on the landing, because its account already joins the
// waitlist. The cohort line replaces the head count and goes away once the cohort has started.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const page = (path: string): string => readFileSync(join(root, 'frontend', path), 'utf8');
const { initCohortStart, initAccountPage, captureRef } = new Function(
  `${page('script.js')}\nreturn { initCohortStart, initAccountPage, captureRef };`,
)() as Record<'initCohortStart' | 'initAccountPage' | 'captureRef', () => void>;

const built = [
  'index.html', 'faq.html', 'como-funciona.html', 'seguridad.html', 'ligas.html', 'nosotros.html',
  'confirmar.html', 'mi-plaza.html', 'patrocinadores.html',
  ...readdirSync(join(root, 'frontend', 'guias')).filter(n => n.endsWith('.html')).map(n => `guias/${n}`),
];
const bodyOf = (html: string): string => html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  history.replaceState(null, '', '/');
});

describe('the reto is the only door', () => {
  it('no page has a waitlist form or a head count, and the closing block leads to the reto', () => {
    for (const name of built) {
      const html = page(name);
      expect(html, name).not.toMatch(/waitlist-form|waitlist-count|Quiero mi plaza/);
      const closing = html.slice(html.indexOf('id="waitlist"'), html.indexOf('id="avisos"'));
      expect(closing, name).toContain('href="/cuenta?next=/reto"');
      expect(closing, name).not.toContain('<form');
    }
  });

  it('an invitation link fills in the code of the reto sign-up', () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    history.replaceState(null, '', '/?invita=abc234');
    captureRef();
    document.body.innerHTML = bodyOf(page('cuenta.html'));
    initAccountPage();
    expect(document.querySelector<HTMLInputElement>('#account-invite')?.value).toBe('ABC234');
  });
});

describe('first cohort line', () => {
  const visibleCohortLines = (now: string): number => {
    vi.setSystemTime(new Date(now));
    document.body.innerHTML = bodyOf(page('index.html'));
    initCohortStart();
    return [...document.querySelectorAll<HTMLElement>('[data-before-start]')]
      .filter(el => !el.hidden && el.textContent === 'Primera cohorte: 1 de enero').length;
  };

  it('shows in both blocks until midnight in Madrid, and in neither from then on', () => {
    expect(visibleCohortLines('2026-12-31T22:59:00Z')).toBe(2);
    expect(visibleCohortLines('2026-12-31T23:00:00Z')).toBe(0);
    expect(document.querySelectorAll('[data-after-start][hidden]').length).toBe(0);
  });
});
