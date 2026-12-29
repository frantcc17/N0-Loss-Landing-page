// The simple pages (como-funciona, ligas, patrocinadores): their calculators follow the engine and the params.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { rungOf, streakAfterFailure } from '../../../packages/league-engine/src/quarterly.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const page = (name: string): string => readFileSync(join(root, 'frontend', name), 'utf8');
const params = JSON.parse(readFileSync(join(root, 'config', 'params.v4.json'), 'utf8')) as {
  quarterly: { monthsPerQuarter: number; rungs: { fromMonths: number; weight: number }[] };
  stars: { mesCumplido: number; racha: { everyMonths: number; stars: number } };
  sponsor: { poolShareBps: number };
  demo: { days: number };
};
type Ladder = { rung: number; toNext: number | null; afterFail: number };
const api = new Function(`${page('script.js')}\nreturn { ladderAt, initRangeOutputs, initHabitCalculator, initLadder, initSponsorCalculator, initDetailsHash };`)() as
  { ladderAt: (rungs: number[], streak: number) => Ladder } & Record<'initRangeOutputs' | 'initHabitCalculator' | 'initLadder' | 'initSponsorCalculator' | 'initDetailsHash', () => void>;

function load(name: string): void {
  const html = page(name);
  document.body.innerHTML = html.slice(html.indexOf('<main'), html.indexOf('</main>') + 7);
}
const text = (id: string): string => document.getElementById(id)?.textContent ?? '';
function slide(id: string, value: number): void {
  const input = document.getElementById(id) as HTMLInputElement;
  input.value = String(value);
  input.dispatchEvent(new Event('input'));
}

describe('ladder widget', () => {
  it('places every streak on the same rung as the engine, and falls to the same month', () => {
    const { rungs } = params.quarterly;
    for (let streak = 0; streak <= 30; streak += 1) {
      const got = api.ladderAt(rungs.map(r => r.fromMonths), streak);
      expect(got.rung + 1, `streak ${streak}`).toBe(rungOf(streak, rungs));
      expect(got.afterFail, `streak ${streak}`).toBe(streakAfterFailure(streak, rungs));
    }
  });

  it('highlights the rung and says what is missing', () => {
    load('ligas.html');
    api.initLadder();
    expect(document.querySelector('.is-current h3')?.textContent).toBe('Escalón 2');
    expect(text('streak-next')).toBe('Estás en el escalón 2. Te faltan 2 meses para el escalón 3.');
    slide('streak-months', 2);
    expect(document.querySelector('.is-current')).toBeNull();
    expect(text('streak-next')).toContain('Te falta 1 mes para el escalón 1.');
    slide('streak-months', 12);
    expect(text('streak-next')).toContain('Es el más alto');
  });
});

describe('habit calculator', () => {
  it('counts what is put aside, the stars of the params and the quarters', () => {
    load('como-funciona.html');
    api.initHabitCalculator();
    const { stars, quarterly } = params;
    expect(text('habit-saved')).toBe('600 €');
    expect(text('habit-stars')).toBe(String(12 * stars.mesCumplido + Math.floor(12 / stars.racha.everyMonths) * stars.racha.stars));
    expect(text('habit-chances')).toBe(String(12 / quarterly.monthsPerQuarter));
    expect(document.getElementById('habit-cap')?.hidden).toBe(true);
    slide('habit-amount', 200);
    expect(document.getElementById('habit-cap')?.hidden).toBe(false);
  });
});

describe('sponsor calculator', () => {
  it('turns the contribution into more people with a prize, and says what is left over', () => {
    load('patrocinadores.html');
    api.initRangeOutputs();
    api.initSponsorCalculator();
    expect(text('sponsor-prizes')).toBe(`${500 * params.sponsor.poolShareBps / 10_000} €`);
    expect(text('sponsor-extra')).toBe('+125');
    expect(document.getElementById('sponsor-carry')?.hidden).toBe(true);
    // 600 of 1,000 comply and 300 are already paid: at most 300 more.
    slide('sponsor-amount', 5000);
    expect(text('sponsor-extra')).toBe('+300');
    expect(document.getElementById('sponsor-carry')?.hidden).toBe(false);
  });

  it('keeps every field the API needs in the form', () => {
    load('patrocinadores.html');
    const names = [...document.querySelectorAll('#collab-form [name]')].map(e => e.getAttribute('name'));
    expect(names.sort()).toEqual(['amount', 'company', 'contact', 'country', 'email', 'message', 'reason']);
  });
});

describe('simple pages', () => {
  it('the example screen of the home lasts as many months as the reto', () => {
    expect(page('index.html')).toContain(`Noviembre, mes 11 de ${params.demo.days}<`);
  });

  it('use our own icons, all of them drawn, and no system emoji', () => {
    const sprite = page('iconos.svg');
    for (const name of ['index.html', 'como-funciona.html', 'ligas.html', 'patrocinadores.html']) {
      const html = page(name);
      const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
      expect(main, name).not.toMatch(/\p{Emoji_Presentation}/u);
      const used = [...main.matchAll(/\/iconos\.svg#([\w-]+)/g)].map(m => m[1] ?? '');
      expect(used.length, name).toBeGreaterThan(0);
      for (const id of used) expect(sprite, `${name} ${id}`).toContain(`<symbol id="${id}"`);
    }
  });

  it('a link to something inside a closed block opens it', () => {
    load('ligas.html');
    Element.prototype.scrollIntoView = () => undefined;
    history.replaceState(null, '', '/#historial');
    api.initDetailsHash();
    expect(document.querySelector<HTMLDetailsElement>('#historial')?.open).toBe(true);
    history.replaceState(null, '', '/');
  });

  it('keep the risk in plain sight: no real money yet, no guarantee', () => {
    for (const name of ['como-funciona.html', 'ligas.html', 'patrocinadores.html']) {
      load(name);
      document.querySelectorAll('details').forEach(d => d.remove());
      const visible = document.body.textContent ?? '';
      expect(visible, name).toMatch(/dinero de prueba|dinero real/);
      expect(visible, name).toMatch(/no está garantizad|no están garantizad|sin garantía|sin rendimiento garantizado|ni garantiza/);
    }
    expect(page('como-funciona.html')).toContain('sin Fondo de Garantía y con riesgos');
  });
});
