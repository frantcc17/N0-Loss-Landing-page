// Search Console follow-up: the guides send readers to the 30-day reto from the middle of the
// article, the titles answer what people search for, the savings guides get a calculator and the
// brand is also findable as «NoLoss».
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const page = (path: string): string => readFileSync(join(root, 'frontend', path), 'utf8');
const guides = readdirSync(join(root, 'frontend', 'guias')).filter(n => n.endsWith('.html') && n !== 'index.html');
const article = (html: string): string => html.slice(html.indexOf('<article'), html.indexOf('</article>'));

type Plan = { low: number; high: number; rule: { needs: number; personal: number; savings: number }; cushion: number; monthsToCushion: number | null; essentialsOverHalf: boolean; noMargin: boolean };
type Split = { splitUserBps: number; splitPoolBps: number; splitTreasuryBps: number };
type Quarterly = {
  yield: Split;
  quarterly: { monthsPerQuarter: number; listonWeightBps: number; rungs: { fromMonths: number; weight: number }[] };
  leagues: { id: string; name: string; slotsBps: number }[];
};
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
    expect(body).toContain('La escalera de rachas');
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
    const hero = home.slice(home.indexOf('<section class="pt-hero"'), home.indexOf('</section>', home.indexOf('<section class="pt-hero"')));
    expect(hero).toContain('Ahorra cada mes. Si cumples, ganas premios.');
    expect(hero).toContain('Tu dinero sigue siendo tuyo y nunca se sortea');
    const primary = /<a class="pt-btn" href="([^"]+)"/.exec(hero);
    expect(primary?.[1]).toBe('/cuenta?next=/reto');
    expect(hero).not.toContain('<form');
  });

  it('the home answers one question per block, in order, with the reto as the one primary action', () => {
    const home = page('index.html');
    const ids = ['home', 'como', 'comparativa', 'nosotros', 'empezar', 'preguntas', 'waitlist', 'avisos'];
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
    const compare = home.slice(home.indexOf('id="comparativa"'), home.indexOf('id="nosotros"'));
    expect(compare).toContain('<h3>N0Loss</h3><p>Tu constancia.');
    expect(home).toContain('<p class="pt-caption">Ejemplo ilustrativo</p>');
  });

  it('the January block counts reservations from the API and never shows a placeholder', () => {
    const home = page('index.html');
    expect(home).toContain('data-cohort-start="2027-01-01"');
    expect(home).toContain('<p class="pt-cta-count" data-reservations hidden></p>');
    // Pending texts stay out of the page: no bracketed placeholders.
    const visible = home.replace(/<!--[^]*?-->/g, '');
    expect(visible).not.toMatch(/\[(N|Tu historia)[^\]]*\]/);
    expect(home).toContain('src="/img/francisco-dylan-sanchez-angulo.jpg"');
  });

  it('the reto is the only door: no waitlist form or people counter on any page', () => {
    for (const name of ['index.html', 'faq.html', 'ligas.html', 'guias/que-es-eurc.html']) {
      const html = page(name);
      expect(html, name).not.toContain('waitlist-form');
      expect(html, name).not.toContain('waitlist-count');
      const block = html.slice(html.indexOf('id="waitlist"'), html.indexOf('id="avisos"'));
      expect(block, name).toContain('Primera cohorte: 1 de enero');
      expect(block, name).toContain('href="/cuenta?next=/reto"');
    }
  });

  it('every cohort block changes its text on 1 January, Madrid time', () => {
    const home = page('index.html');
    const { initCohortStart } = new Function(`${script}\nreturn { initCohortStart };`)() as { initCohortStart: () => void };
    const start = home.indexOf('<section class="cta-sec"');
    const block = home.slice(start, home.indexOf('</section>', start) + '</section>'.length);
    const hidden = (sel: string): boolean[] => [...document.querySelectorAll<HTMLElement>(sel)].map(e => e.hidden);
    vi.useFakeTimers();
    try {
      for (const [now, started] of [['2026-12-31T22:59:00Z', false], ['2026-12-31T23:01:00Z', true]] as const) {
        document.body.innerHTML = block + block;
        vi.setSystemTime(new Date(now));
        initCohortStart();
        expect(hidden('[data-before-start]')).toEqual([started, started, started, started]);
        expect(hidden('[data-after-start]')).toEqual([!started, !started, !started, !started]);
      }
    } finally { vi.useRealTimers(); }
  });

  it('an invitation link fills in the code of the sign-up form', () => {
    const { initAccountPage } = new Function(`${script}\nreturn { initAccountPage };`)() as { initAccountPage: () => void };
    vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, json: () => Promise.resolve({ authenticated: false }) }));
    try {
      document.body.innerHTML = page('cuenta.html').replace(/[^]*<main[^>]*>/, '').replace(/<\/main>[^]*/, '');
      sessionStorage.setItem('n0loss_invite', 'ABC123');
      initAccountPage();
      expect(document.querySelector<HTMLInputElement>('#account-register-form [name="invite"]')?.value).toBe('ABC123');
    } finally { sessionStorage.clear(); vi.unstubAllGlobals(); }
  });

  it('verificalo links only to addresses and transactions recorded in the contracts README', () => {
    const readme = readFileSync(join(root, 'contracts', 'README.md'), 'utf8');
    const html = page('verificalo.html');
    const links = [...html.matchAll(/stellar\.expert\/explorer\/testnet\/(?:contract|tx)\/(\w+)/g)].map(m => m[1] ?? '');
    expect(links).toHaveLength(11);
    for (const id of links) expect(readme, id).toContain(id);
    expect(html).toContain('No son usuarios');
  });

  it('every page links to verificalo and the public repository from the footer', () => {
    for (const name of ['index.html', 'faq.html', 'guias/que-es-eurc.html']) {
      const footer = page(name).split('<footer>')[1] ?? '';
      expect(footer, name).toContain('href="/verificalo"');
      expect(footer, name).toContain('href="https://github.com/frantcc17/N0-Loss-Landing-page"');
    }
  });

  it('the privacy policy covers the surveys and what the reto stores', () => {
    const home = page('index.html');
    const policy = home.slice(home.indexOf('id="modal-privacy"'), home.indexOf('id="modal-terms"'));
    for (const text of ['Encuestas del reto', 'perfil de ahorrador', 'Borrar mis datos', 'Stellar testnet']) expect(policy, text).toContain(text);
    expect(policy).not.toContain('no se envían a nuestros servidores');
  });

  it('the privacy policy lists Google among those who receive data', () => {
    const policy = page('privacidad.html');
    const sharing = policy.slice(policy.indexOf('<h2>¿Con quién compartimos tus datos?</h2>'), policy.indexOf('<h2>Transferencias internacionales</h2>'));
    for (const name of ['Vercel', 'Resend', 'Google AdSense']) expect(sharing, name).toContain(name);
  });

  it('privacy policy and terms have their own page, with the text of the home modals', () => {
    const home = page('index.html');
    const words = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    for (const [slug, modal, title] of [['privacidad', 'modal-privacy', 'Política de privacidad'], ['terminos', 'modal-terms', 'Términos de servicio']] as const) {
      const html = page(`${slug}.html`);
      const from = home.indexOf('</h3>', home.indexOf(`id="${modal}"`));
      const source = words(home.slice(from, home.indexOf('class="modal-bg"', from)).replace(/<div $/, ''));
      expect(source.length, slug).toBeGreaterThan(300);
      const body = article(html);
      expect(words(body.slice(body.indexOf('</header>'))), slug).toBe(source);
      expect(html).toContain(`<h1>${title}</h1>`);
      expect(html).toContain(`<link rel="canonical" href="https://n0loss.com/${slug}">`);
      expect(html).not.toContain('content="noindex"');
      expect(page('sitemap.xml')).toContain(`<loc>https://n0loss.com/${slug}</loc>`);
      for (const name of ['index.html', 'faq.html', 'guias/que-es-eurc.html']) expect(page(name), name).toContain(`href="/${slug}"`);
    }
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

describe('league numbers on the landing come from config/params (v3, quarterly model)', () => {
  const v3 = JSON.parse(readFileSync(join(root, 'config', 'params.v3.json'), 'utf8')) as Quarterly;
  const rungs = v3.quarterly.rungs;
  const slots = (i: number): string => `${(v3.leagues[i]?.slotsBps ?? 0) / 100}%`;
  const split = v3.yield;

  it('no page keeps an unresolved {{param:…}}', () => {
    for (const name of [...readdirSync(join(root, 'frontend')).filter(n => n.endsWith('.html')), ...guides.map(g => `guias/${g}`)]) {
      expect(page(name), name).not.toContain('{{param:');
    }
  });

  it('ligas shows every rung with its weight, the quarter and the share of each league', () => {
    const html = page('ligas.html');
    rungs.forEach((r, i) => expect(html, `rung ${i + 1}`).toContain(`<span class="score-weight">×${r.weight}</span><h3>Escalón ${i + 1}</h3>`));
    expect(html).toContain(`<td>Trimestre: reparto de la bolsa</td><td>${v3.quarterly.monthsPerQuarter} meses</td>`);
    for (let i = 0; i < v3.leagues.length; i += 1) expect(html, v3.leagues[i]?.name).toContain(`<b>${slots(i)}</b>`);
    // The estimator reads the rules from data attributes written from the params.
    expect(html).toContain(`data-slots-bps="${v3.leagues[0]?.slotsBps}"`);
    expect(html).toContain(`data-weights="${rungs.map(r => r.weight).join(',')}"`);
  });

  it('como-funciona, the FAQ and the incentives guide describe the ladder with the params', () => {
    const como = page('como-funciona.html');
    expect(como).toContain(`×${rungs[0]?.weight} a ×${rungs[rungs.length - 1]?.weight}`);
    expect(como).toContain(`En la liga inicial cobra el ${slots(0)} cada trimestre`);
    const faq = page('faq.html');
    for (const r of rungs.slice(1)) expect(faq).toContain(`desde ${r.fromMonths} ×${r.weight}`);
    expect(page('guias/incentivos-al-ahorro.html')).toContain(`de ×${rungs[0]?.weight} a ×${rungs[rungs.length - 1]?.weight}`);
  });

  it('como-funciona explains the product first, with the split of the params', () => {
    const html = page('como-funciona.html');
    expect(html).toContain('Lo que aportas no se reparte nunca.');
    expect(html).toContain(`El ${split.splitUserBps / 100}% va a ti, el ${split.splitPoolBps / 100}% a la bolsa de la liga y el ${split.splitTreasuryBps / 100}% a N0Loss`);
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

describe('the whole site describes the reto as running and the quarterly model of the engine', () => {
  const v3 = JSON.parse(readFileSync(join(root, 'config', 'params.v3.json'), 'utf8')) as Quarterly;
  const pages = [
    ...readdirSync(join(root, 'frontend')).filter(n => n.endsWith('.html')),
    ...guides.map(g => `guias/${g}`),
  ];

  it('no page still calls the reto "planned" or says there are no contracts at all', () => {
    const stale = /demo prevista|próxima fase prevista|siguiente fase prevista|next planned phase|sería un reto de 30|planned demo|would be a 30-day|el reto todavía no está activo|no hay contratos de N0Loss desplegados/i;
    expect(pages.filter(p => stale.test(page(p)))).toEqual([]);
  });

  it('nobody describes an old score: neither 35/15 nor the monthly ranking by points of v1/v2', () => {
    const old = /0,35 × A|0\.35 × A|racha \(15|streak \(R, 15|mín\(racha, 24\)|min\(streak_i, 24\)|Puntuación = C \+ M \+ R|Score_i = C_i|clasifica el 20%|top 20%|Constancia 50 · mejora 30/i;
    expect(pages.filter(p => old.test(page(p)))).toEqual([]);
  });

  it('whitepaper (ES and EN) and bases state the rungs, their weights and the share of each league of the params', () => {
    for (const name of ['whitepaper.html', 'whitepaper-en.html', 'bases.html']) {
      const html = page(name);
      v3.quarterly.rungs.forEach((r, i) => expect(html, `${name} rung ${i + 1}`).toMatch(new RegExp(`<tr><td>${i + 1}</td><td>${r.fromMonths} [^<]*</td><td>${r.weight}</td>`)));
      for (const league of v3.leagues) expect(html, `${name} ${league.id}`).toContain(`${league.slotsBps / 100}%`);
    }
    expect(page('bases.html')).toContain(`multiplica su peso por ${String(v3.quarterly.listonWeightBps / 10_000).replace('.', ',')}`);
  });
});
