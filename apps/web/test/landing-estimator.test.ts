// The pool estimator of the landing (/ligas#calculadora-premios): the monthly sponsor contribution
// chosen by the visitor is added to the pool, which the positions then share.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

// Built from the path: in jsdom, URL is the DOM's class and fileURLToPath rejects it.
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..') + '/';

/** The estimator block as published, from the generated page. */
function estimatorMarkup(): string {
  const page = readFileSync(`${root}frontend/ligas.html`, 'utf8');
  const start = page.indexOf('<div class="prize-calc" id="prize-calculator">');
  const end = page.indexOf('<h2 class="block-title">Reglas clave</h2>', start);
  if (start < 0 || end < 0) throw new Error('No estimator in frontend/ligas.html');
  return page.slice(start, end);
}

const text = (id: string): string => document.getElementById(id)?.textContent ?? '';
async function set(id: string, value: string): Promise<void> {
  const input = document.getElementById(id) as HTMLInputElement | null;
  if (!input) throw new Error(`No #${id}`);
  input.value = value;
  input.dispatchEvent(new Event('input'));
  await new Promise(resolve => setTimeout(resolve, 0));
}

beforeAll(async () => {
  document.body.innerHTML = estimatorMarkup();
  globalThis.fetch = (() => Promise.reject(new Error('offline'))) as typeof fetch;
  // The landing script is a classic browser script: run it and fire DOMContentLoaded.
  new Function(readFileSync(`${root}frontend/script.js`, 'utf8'))();
  document.dispatchEvent(new Event('DOMContentLoaded'));
  await new Promise(resolve => setTimeout(resolve, 0));
});

describe('landing pool estimator with sponsors', () => {
  it('starts with no sponsor: the pool is 30% of what the savings generate', () => {
    // 600 users × 500 € × 4.5% × 95% invested / 12 × 30% = 320.625 €.
    expect(text('prize-yield-pool')).toBe('320,63 €');
    expect(text('prize-sponsor-pool')).toBe('0,00 €');
    expect(text('prize-total-pool')).toBe('320,63 €');
  });

  it('adds the monthly sponsor contribution to the pool and to every position', async () => {
    const firstBefore = document.querySelector('#prize-position-examples td:nth-child(2)')?.textContent;
    await set('prize-sponsor', '425');
    expect(text('prize-sponsor-pool')).toBe('425,00 €');
    expect(text('prize-total-pool')).toBe('745,63 €');
    expect(document.querySelector('#prize-calculator-results td:nth-child(3)')?.textContent).toBe('745,63 €');
    expect(document.querySelector('#prize-position-examples td:nth-child(2)')?.textContent).not.toBe(firstBefore);
  });

  it('rejects a negative contribution and treats an empty one as zero', async () => {
    await set('prize-sponsor', '-5');
    expect(text('prize-calculator-status')).toContain('patrocinadores');
    expect(text('prize-total-pool')).toBe('—');
    await set('prize-sponsor', '');
    expect(text('prize-total-pool')).toBe('320,63 €');
  });
});
