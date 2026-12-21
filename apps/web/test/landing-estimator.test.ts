// The pool estimator of the landing (/ligas#calculadora-premios), quarterly model (params v3): the
// pool of a quarter, the places of the league, the extra places the sponsor buys and the prize by rung.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

// Built from the path: in jsdom, URL is the DOM's class and fileURLToPath rejects it.
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..') + '/';

/** The estimator block as published, from the generated page. */
function estimatorMarkup(): string {
  const page = readFileSync(`${root}frontend/ligas.html`, 'utf8');
  const start = page.indexOf('<div class="prize-calc" id="prize-calculator"');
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

const v3 = JSON.parse(readFileSync(`${root}config/params.v3.json`, 'utf8')) as {
  yield: { investedBps: number; splitPoolBps: number };
  sponsor: { poolShareBps: number };
  quarterly: { monthsPerQuarter: number; listonWeightBps: number; rungs: { weight: number }[] };
  leagues: { slotsBps: number }[];
};
const eur = (v: number): string => `${v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' as unknown as boolean })} €`;
// Defaults of the page: 1,000 users, 500 € on average, 3% a year, 60% meet the quarter.
const yieldPool = 1000 * 500 * 0.03 * (v3.yield.investedBps / 10_000) / 12 * (v3.yield.splitPoolBps / 10_000) * v3.quarterly.monthsPerQuarter;
const baseWinners = Math.round(1000 * (v3.leagues[0]?.slotsBps ?? 0) / 10_000);

describe('landing pool estimator of a quarter (params v3)', () => {
  it("starts with no sponsor: the quarter's pool is the pool share of what the savings generate", () => {
    expect(text('prize-yield-pool')).toBe(eur(yieldPool));
    expect(text('prize-sponsor-pool')).toBe(eur(0));
    expect(text('prize-total-pool')).toBe(eur(yieldPool));
    const cells = [...document.querySelectorAll('#prize-calculator-results td')].map(td => td.textContent);
    expect(cells).toEqual(['Liga inicial', '600', String(baseWinners), eur(yieldPool / baseWinners)]);
    expect(text('prize-turn')).toContain(`cada ${(600 / baseWinners).toLocaleString('es-ES', { maximumFractionDigits: 1 })} trimestres`);
  });

  it('weighs the prize by rung, with the listón on top, from the params', () => {
    const weights = v3.quarterly.rungs.map(r => r.weight);
    const mean = weights.reduce((a, b) => a + b, 0) / weights.length;
    const rows = [...document.querySelectorAll('#prize-rung-examples tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent));
    expect(rows).toEqual(weights.map((w, i) => [
      `Escalón ${i + 1} (×${w})`,
      eur((yieldPool / baseWinners) * w / mean),
      eur((yieldPool / baseWinners) * w * (v3.quarterly.listonWeightBps / 10_000) / mean),
    ]));
  });

  it("turns the sponsor's money into extra places at the average prize, not into bigger prizes", async () => {
    const average = yieldPool / baseWinners;
    await set('prize-sponsor', '1000');
    const sponsorPool = 1000 * (v3.sponsor.poolShareBps / 10_000);
    const extra = Math.floor(sponsorPool / average);
    expect(text('prize-sponsor-pool')).toBe(eur(sponsorPool));
    expect(text('prize-total-pool')).toBe(eur(yieldPool + sponsorPool));
    const cells = [...document.querySelectorAll('#prize-calculator-results td')].map(td => td.textContent);
    expect(cells[2]).toBe(`${baseWinners + extra} (${extra} del patrocinador)`);
    // The average prize barely moves: the sponsor adds people, not money per person.
    expect(Math.abs(Number(cells[3]?.replace(/[^\d,]/g, '').replace(',', '.')) - average)).toBeLessThan(average * 0.05);
  });

  it('never pays more places than aspirants', async () => {
    await set('prize-aspirants', '5');
    const cells = [...document.querySelectorAll('#prize-calculator-results td')].map(td => td.textContent);
    expect(cells[1]).toBe('50');
    expect(cells[2]?.startsWith('50')).toBe(true);
    await set('prize-aspirants', '60');
  });

  it('rejects a negative contribution and treats an empty one as zero', async () => {
    await set('prize-sponsor', '-5');
    expect(text('prize-calculator-status')).toContain('patrocinadores');
    expect(text('prize-total-pool')).toBe('—');
    await set('prize-sponsor', '');
    expect(text('prize-total-pool')).toBe(eur(yieldPool));
  });
});
