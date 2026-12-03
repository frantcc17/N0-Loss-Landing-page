// Search Console follow-up: the guides send readers to the 30-day reto from the middle of the
// article, the titles answer what people search for, the savings guides get a calculator and the
// brand is also findable as «NoLoss».
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const page = (path: string): string => readFileSync(join(root, 'frontend', path), 'utf8');
const guides = readdirSync(join(root, 'frontend', 'guias')).filter(n => n.endsWith('.html') && n !== 'index.html');
const article = (html: string): string => html.slice(html.indexOf('<article'), html.indexOf('</article>'));

type Plan = { low: number; high: number; rule: { needs: number; personal: number; savings: number }; cushion: number; monthsToCushion: number | null; essentialsOverHalf: boolean; noMargin: boolean };
type Score = { constancyMax: number; improvementMax: number; streakMax: number; streakCapMonths: number };
type Split = { splitUserBps: number; splitPoolBps: number; splitTreasuryBps: number };
const script = readFileSync(join(root, 'frontend', 'script.js'), 'utf8');
const { savingsPlan, initSavingsCalculator } = new Function(`${script}\nreturn { savingsPlan, initSavingsCalculator };`)() as {
  savingsPlan: (i: { income: unknown; essentials: unknown; months: unknown }) => Plan;
  initSavingsCalculator: () => void;
};

describe('demo CTAs in the guides', () => {
  it('every guide links to the reto in the middle and at the end, with no waitlist form in the article', () => {
    for (const name of guides) {
      const body = article(page(`guias/${name}`));
      expect(body.match(/data-cta="reto"/g)?.length ?? 0, name).toBeGreaterThanOrEqual(1);
      expect(body, name).toContain('href="/cuenta?next=/reto"');
      expect(body, name).not.toContain('Quiero mi plaza');
    }
  });

  it('the mid-article CTA sits between two sections, not after the last one', () => {
    const body = article(page('guias/limite-euro-digital.html'));
    const cta = body.indexOf('data-cta="reto"');
    const heads = [...body.matchAll(/<h2>/g)].map(m => m.index ?? 0);
    expect(heads.filter(i => i < cta).length).toBeGreaterThan(0);
    expect(heads.filter(i => i > cta).length).toBeGreaterThan(0);
  });

  it('incentivos-al-ahorro opens with the reto and explains the leagues', () => {
    const body = article(page('guias/incentivos-al-ahorro.html'));
    expect(body.indexOf('data-cta="reto"')).toBeLessThan(body.indexOf('<h2>'));
    expect(body).toContain('Constancia (50%)');
    expect(body).toContain('href="/ligas"');
  });
});

describe('titles and internal links', () => {
  it('uses the new titles', () => {
    expect(page('guias/limite-euro-digital.html')).toContain('<title>Límite del euro digital: qué pasa con tu dinero si lo superas (2026) | N0Loss</title>');
    expect(page('guias/que-es-eurc.html')).toContain('<title>EURC: qué es, riesgos reales y si te conviene frente al euro digital | N0Loss</title>');
    expect(page('guias/euro-digital-cuando-llega.html')).toMatch(/<title>[^<]*noviembre 2026[^<]*<\/title>/);
  });

  it('the euro digital and EURC guides send readers to the savings calculator', () => {
    for (const name of ['limite-euro-digital', 'que-es-eurc']) {
      expect(page(`guias/${name}.html`), name).toContain('href="/guias/cuanto-ahorrar-al-mes#calculadora"');
    }
  });

  it('the home hero says what N0Loss is and leads to the reto', () => {
    const home = page('index.html');
    const hero = home.slice(home.indexOf('<section class="hero"'), home.indexOf('</section>', home.indexOf('<section class="hero"')));
    expect(hero).toContain('No pierdas ni un mes');
    expect(hero).toContain('app de ahorro que premia tu constancia, no tu saldo');
    expect(hero).toContain('Lo que aportas no se reparte nunca');
    const primary = /<a class="btn btn-lg" href="([^"]+)"/.exec(hero);
    expect(primary?.[1]).toBe('/cuenta?next=/reto');
    expect(hero).not.toContain('<form');
  });

  it('the home answers one question per block, in order, with the reto as the one primary action', () => {
    const home = page('index.html');
    const ids = ['home', 'como-funciona-home', 'comparativa', 'demo', 'confianza', 'preguntas', 'guias', 'waitlist'];
    const positions = ids.map(id => home.indexOf(`id="${id}"`));
    expect(positions.every(p => p > 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    // The fine print of invitations lives in /mi-plaza now.
    expect(home).not.toContain('data-referral-ranking');
    expect(home).not.toContain('affiliate-code-form');
    expect(page('mi-plaza.html')).toContain('data-referral-ranking');
    expect(page('mi-plaza.html')).toContain('affiliate-code-form');
    // Header button and the mobile bar go to the reto, on every page built from the home.
    for (const name of ['index.html', 'ligas.html', 'faq.html']) {
      const html = page(name);
      expect(html, name).toContain('<a class="btn btn-sm" href="/cuenta?next=/reto">Probar el reto</a>');
      expect(html.slice(html.indexOf('id="mobile-cta"')), name).toMatch(/^[^]*?<a class="btn btn-lg" href="\/cuenta\?next=\/reto"/);
    }
  });

  it('the comparison never shows N0Loss as a lottery and the mock-up says it is an example', () => {
    const home = page('index.html');
    const compare = home.slice(home.indexOf('id="comparativa"'), home.indexOf('id="demo"'));
    expect(compare).toContain('<td data-label="N0Loss"><strong>Tu constancia</strong></td>');
    expect(home).toContain('<figcaption>Ejemplo ilustrativo</figcaption>');
  });

  it('the home page is findable as NoLoss', () => {
    const home = page('index.html');
    expect(home).toMatch(/<title>[^<]*NoLoss[^<]*<\/title>/);
    expect(home).toContain('"alternateName": ["NoLoss", "No Loss"]');
  });
});

describe('savings calculator', () => {
  it('10–20% of income, never more than what is left after essentials', () => {
    expect(savingsPlan({ income: 1800, essentials: 1000, months: 3 })).toEqual({
      low: 180, high: 360, rule: { needs: 900, personal: 540, savings: 360 }, cushion: 3000, monthsToCushion: 9, essentialsOverHalf: true, noMargin: false,
    });
    expect(savingsPlan({ income: 1500, essentials: 1400, months: 6 })).toMatchObject({ low: 100, high: 100, cushion: 8400, monthsToCushion: 84 });
    expect(savingsPlan({ income: 1000, essentials: 1200, months: 3 })).toMatchObject({ high: 0, monthsToCushion: null, noMargin: true });
    expect(savingsPlan({ income: 'x', essentials: -5, months: 9 })).toMatchObject({ low: 0, high: 0, cushion: 0, noMargin: false });
  });

  it('renders as the reader types', () => {
    const html = page('guias/cuanto-ahorrar-al-mes.html');
    const start = html.indexOf('<section class="savings-calc"');
    document.body.innerHTML = html.slice(start, html.indexOf('</section>', start) + '</section>'.length);
    initSavingsCalculator();
    const out = (name: string): string => document.querySelector(`[data-out="${name}"]`)?.textContent ?? '';
    expect(out('range')).toBe('180 € – 360 €');
    const income = document.querySelector<HTMLInputElement>('[name="income"]');
    if (!income) throw new Error('no income field');
    income.value = '2500';
    income.dispatchEvent(new Event('input', { bubbles: true }));
    expect(out('range')).toBe('250 € – 500 €');
    expect(out('cushion')).toBe('3.000 €, en 6 meses ahorrando 500 € al mes');
    expect(document.querySelector<HTMLElement>('[data-out="note"]')?.hidden).toBe(true);
  });
});

describe('league numbers on the landing come from config/params', () => {
  const v1 = JSON.parse(readFileSync(join(root, 'config', 'params.v1.json'), 'utf8')) as { score: Score; prizes: { cutBps: number }; yield: Split };
  const v2 = JSON.parse(readFileSync(join(root, 'config', 'params.v2.json'), 'utf8')) as Partial<typeof v1>;
  const score = { ...v1.score, ...v2.score };
  const cut = (v2.prizes ?? v1.prizes).cutBps / 100;
  const split = { ...v1.yield, ...v2.yield };

  it('no page keeps an unresolved {{param:…}}', () => {
    for (const name of [...readdirSync(join(root, 'frontend')).filter(n => n.endsWith('.html')), ...guides.map(g => `guias/${g}`)]) {
      expect(page(name), name).not.toContain('{{param:');
    }
  });

  it('ligas, como-funciona and the incentives guide show the score weights and the streak cap of the params', () => {
    for (const name of ['ligas.html', 'como-funciona.html']) {
      const html = page(name);
      expect(html, name).toContain(`<span class="score-weight">${score.constancyMax}%</span><h3>Constancia</h3>`);
      expect(html, name).toContain(`<span class="score-weight">${score.improvementMax}%</span><h3>Mejora</h3>`);
      expect(html, name).toContain(`<span class="score-weight">${score.streakMax}%</span><h3>Racha</h3>`);
    }
    expect(page('ligas.html')).toContain(`<td>Racha máxima que puntúa</td><td>${score.streakCapMonths} meses</td>`);
    expect(page('guias/incentivos-al-ahorro.html')).toContain(`Racha (${score.streakMax}%)`);
    expect(page('faq.html')).toContain(`<strong>racha</strong> (hasta ${score.streakMax})`);
  });

  it('como-funciona explains the product first, with the split and the qualifying share of the params', () => {
    const html = page('como-funciona.html');
    expect(html).toContain('Lo que aportas no se reparte nunca.');
    expect(html).toContain(`El ${split.splitUserBps / 100}% va a ti, el ${split.splitPoolBps / 100}% a la bolsa de la liga y el ${split.splitTreasuryBps / 100}% a N0Loss`);
    expect(html).toContain(`Clasifica el ${cut}% con mejor puntuación`);
    expect(html.indexOf('id="liga"')).toBeLessThan(html.indexOf('id="contrast"'));
    expect(html.indexOf('id="contrast"')).toBeLessThan(html.indexOf('id="how"'));
  });
});

describe('roadmap without external funding programmes', () => {
  it('no page, whitepaper or spec mentions the SCF', () => {
    const files = [
      ...readdirSync(join(root, 'frontend')).filter(n => n.endsWith('.html')).map(n => join(root, 'frontend', n)),
      ...guides.map(g => join(root, 'frontend', 'guias', g)),
      join(root, 'SPEC.md'),
      join(root, 'README.md'),
    ];
    const offenders = files.filter(f => /\bSCF\b|Stellar Community Fund|Audit Bank/i.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('the whitepaper roadmap starts from the reto on testnet and ends in a mainnet beta', () => {
    for (const [name, first, beta] of [['whitepaper.html', 'Reto en testnet', 'Beta en mainnet'], ['whitepaper-en.html', 'Challenge on testnet', 'Mainnet beta']] as const) {
      const html = page(name);
      const roadmap = html.slice(html.indexOf('<section id="s12">'), html.indexOf('</section>', html.indexOf('<section id="s12">')));
      expect(roadmap.indexOf(first), name).toBeGreaterThan(0);
      expect(roadmap.indexOf(beta), name).toBeGreaterThan(roadmap.indexOf(first));
    }
  });
});

describe('the whole site describes the reto as running and the score of the engine', () => {
  const v1 = JSON.parse(readFileSync(join(root, 'config', 'params.v1.json'), 'utf8')) as { score: Score };
  const v2 = JSON.parse(readFileSync(join(root, 'config', 'params.v2.json'), 'utf8')) as { score?: Partial<Score> };
  const score = { ...v1.score, ...v2.score };
  const pages = [
    ...readdirSync(join(root, 'frontend')).filter(n => n.endsWith('.html')),
    ...guides.map(g => `guias/${g}`),
  ];

  it('no page still calls the reto "planned" or says there are no contracts at all', () => {
    const stale = /demo prevista|próxima fase prevista|siguiente fase prevista|next planned phase|sería un reto de 30|planned demo|would be a 30-day|el reto todavía no está activo|no hay contratos de N0Loss desplegados/i;
    expect(pages.filter(p => stale.test(page(p)))).toEqual([]);
  });

  it('nobody describes the old score (35/15, streak up to 24 months, "ahorro nuevo")', () => {
    const old = /ahorro nuevo \(35|0,35 × A|0\.35 × A|racha \(15|streak \(R, 15|mín\(racha, 24\)|min\(streak_i, 24\)/i;
    expect(pages.filter(p => old.test(page(p)))).toEqual([]);
  });

  it('whitepaper (ES and EN) and bases state the weights and streak cap of the params', () => {
    for (const name of ['whitepaper.html', 'bases.html']) {
      const html = page(name);
      expect(html, name).toContain(`${score.constancyMax} × mín(N`);
      expect(html, name).toContain(`${score.improvementMax} × recorte(`);
      expect(html, name).toContain(`${score.streakMax} × mín(racha`);
      expect(html, name).toContain(`, ${score.streakCapMonths}) / ${score.streakCapMonths}`);
    }
    const en = page('whitepaper-en.html');
    expect(en).toContain(`R_i = ${score.streakMax} × min(streak_i, ${score.streakCapMonths}) / ${score.streakCapMonths}`);
  });
});
