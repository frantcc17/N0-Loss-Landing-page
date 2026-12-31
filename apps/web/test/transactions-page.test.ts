// /transacciones: the public list, its filters and the ways to reach it.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'frontend');
const page = (name: string): string => readFileSync(join(root, name), 'utf8');
const { initTransactions } = new Function(`${page('script.js')}\nreturn { initTransactions };`)() as { initTransactions: () => void };
const tx = (id: string, kind: string, origin: string, hash = id.repeat(64).slice(0, 64)) => ({ id, kind, origin, league: 1, at: '2027-01-01T09:00:00Z', tx: hash });
const totals = { people: 1234, team: 1, auto: 20, savings: 500 };
const item = (i: number): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>('[data-tx-items] li')][i];
const button = (selector: string): HTMLButtonElement => {
  const el = document.querySelector<HTMLButtonElement>(selector);
  if (!el) throw new Error(selector);
  return el;
};
let answer: (url: string) => Promise<unknown>;
let urls: string[] = [];

beforeEach(() => {
  urls = [];
  const html = page('transacciones.html');
  document.body.innerHTML = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  vi.stubGlobal('fetch', (url: string) => { urls.push(url); return answer(url); });
});
afterEach(() => { vi.unstubAllGlobals(); });
const ok = (body: object): Promise<unknown> => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

describe('/transacciones', () => {
  it('shows the totals and links each transaction to the explorer', async () => {
    answer = () => ok({ totals, items: [tx('a', 'vault_deposit', 'people'), tx('b', 'close_publish', 'auto')], next: null });
    initTransactions();
    await vi.waitFor(() => { expect(item(1)).toBeDefined(); });
    expect(document.querySelector('[data-tx-total="people"]')?.textContent).toBe('1234');
    expect(item(0)?.textContent).toContain('Ahorro');
    expect(item(0)?.textContent).toContain('Participante');
    expect(item(0)?.querySelector('a')?.getAttribute('href')).toBe(`https://stellar.expert/explorer/testnet/tx/${'a'.repeat(64)}`);
    expect(item(1)?.textContent).toContain('Automática');
    expect(button('[data-tx-more]').hidden).toBe(true);
  });

  it('filters, and loads the next page with its cursor', async () => {
    answer = url => ok(url.includes('before=7') ? { totals, items: [tx('c', 'claim', 'people')], next: null } : { totals, items: [tx('a', 'mint', 'people')], next: '7' });
    initTransactions();
    await vi.waitFor(() => { expect(item(0)).toBeDefined(); });
    button('[data-tx-filter="people"]').click();
    await vi.waitFor(() => { expect(button('[data-tx-more]').hidden).toBe(false); });
    button('[data-tx-more]').click();
    await vi.waitFor(() => { expect(item(1)).toBeDefined(); });
    expect(urls.map(u => u.split('?')[1])).toEqual(['', 'origin=people', 'origin=people&before=7']);
    expect(button('[data-tx-filter="people"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('says it when there are none and when it fails, and lets try again', async () => {
    const status = (): string => document.querySelector('[data-tx-status]')?.textContent ?? '';
    answer = () => Promise.reject(new Error('offline'));
    initTransactions();
    await vi.waitFor(() => { expect(status()).toBe('No hemos podido cargar las transacciones.'); });
    answer = () => ok({ totals: { people: 0, team: 0, auto: 0, savings: 0 }, items: [], next: null });
    button('[data-tx-more]').click();
    await vi.waitFor(() => { expect(status()).toBe('Todavía no hay transacciones de este tipo.'); });
  });

  it('never links something that is not a transaction id', async () => {
    answer = () => ok({ totals, items: [tx('a', '<b>x</b>', 'people', 'javascript:alert(1)')], next: null });
    initTransactions();
    await vi.waitFor(() => { expect(item(0)).toBeDefined(); });
    expect(item(0)?.querySelector('a, b')).toBeNull();
  });

  it('is reachable from the home page, every footer and /verificalo, and in the sitemap', () => {
    const home = page('index.html');
    expect(home.slice(home.indexOf('id="transparencia"'), home.indexOf('id="empezar"'))).toContain('href="/transacciones"');
    for (const name of ['index.html', 'faq.html', 'guias/que-es-eurc.html']) expect(page(name).split('<footer>')[1], name).toContain('href="/transacciones"');
    expect(page('verificalo.html')).toContain('Ver las transacciones');
    expect(page('sitemap.xml')).toContain('<loc>https://n0loss.com/transacciones</loc>');
  });
});
