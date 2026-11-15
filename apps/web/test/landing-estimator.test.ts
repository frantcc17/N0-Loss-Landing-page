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
    // 600 users × 500 € × 4.5% × 90% invested / 12 × 30% = 303.75 €, as the demo (config/params.v2.json).
    expect(text('prize-yield-pool')).toBe('303,75 €');
    expect(text('prize-sponsor-pool')).toBe('0,00 €');
    expect(text('prize-total-pool')).toBe('303,75 €');
  });

  it('adds the monthly sponsor contribution to the pool and to every position', async () => {
    const firstBefore = document.querySelector('#prize-position-examples td:nth-child(2)')?.textContent;
    await set('prize-sponsor', '425');
    expect(text('prize-sponsor-pool')).toBe('425,00 €');
    expect(text('prize-total-pool')).toBe('728,75 €');
    expect(document.querySelector('#prize-calculator-results td:nth-child(3)')?.textContent).toBe('728,75 €');
    expect(document.querySelector('#prize-position-examples td:nth-child(2)')?.textContent).not.toBe(firstBefore);
  });

  it('rejects a negative contribution and treats an empty one as zero', async () => {
    await set('prize-sponsor', '-5');
    expect(text('prize-calculator-status')).toContain('patrocinadores');
    expect(text('prize-total-pool')).toBe('—');
    await set('prize-sponsor', '');
    expect(text('prize-total-pool')).toBe('303,75 €');
  });

  it('splits the pool by the tiers of config/params.v2.json, like the demo', () => {
    const params = JSON.parse(readFileSync(`${root}config/params.v2.json`, 'utf8')) as { prizes: { cutBps: number; tiers: { upToBps: number; weight: number }[] } };
    const users = 600;
    const winners = Math.round((users * params.prizes.cutBps) / 10_000);
    const weight = (k: number): number => params.prizes.tiers.find(t => k / users <= t.upToBps / 10_000 + 1e-12)?.weight ?? 0;
    const sum = Array.from({ length: winners }, (_, i) => weight(i + 1)).reduce((a, b) => a + b, 0);
    const eur = (v: number): string => `${v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
    const cells = [...document.querySelectorAll('#prize-position-examples tr')].map(tr => tr.querySelectorAll('td')[1]?.textContent);
    expect(cells).toEqual([1, 60, 120].map(k => eur((303.75 * weight(k)) / sum)));
    expect(document.querySelector('#prize-calculator-results td:nth-child(4)')?.textContent).toBe(String(winners));
  });

  it('shares the weight of the tied positions equally', async () => {
    await set('prize-tied', '7');
    // Positions 1-7 of 600: six weigh 5 (the top 1%) and one weighs 3.
    const amount = ((303.75 * (6 * 5 + 3)) / 7 / 222).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    expect(text('prize-position-result')).toContain(`asignación estimada: ${amount} €`);
  });
});
