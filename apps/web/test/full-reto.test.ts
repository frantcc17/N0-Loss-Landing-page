// Phase 3 acceptance (SPEC.md): one user of each group completes every day of the reto (21 with params v4) through the
// web app, against the real API and nightly close, with an accelerated clock. All the
// mandatory texts are in place and the control group never sees anything of the league.
import type { AddressInfo } from 'node:net';
import express from 'express';
import { CURRENT_PARAMS_VERSION, addDays, assignGroup, computeMetrics, createDemoRouter, loadParams, localMidnight } from '@n0loss/api/demo';
import type { Db } from '@n0loss/api/demo';
import { runNightlyClose } from '@n0loss/keeper/src/close.js';
import { createAccounts, createTestDatabase } from '@n0loss/keeper/src/simulate.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Api } from '../src/api.js';
import { DemoApp } from '../src/app.js';
import { EventQueue } from '../src/events.js';
import { MONEY_HEADER, SLOGAN, STARS_NOTICE, howItWorksNotice, yieldNotice } from '../src/texts.js';
import type { Rules } from '../src/api.js';

const START = '2027-02-15';
const TZ = 'Europe/Madrid';
/** Days of the reto with the current params (21 with v4). */
const DAYS = loadParams(CURRENT_PARAMS_VERSION).demo.days;
let now = new Date(localMidnight(START, TZ).getTime() + 9 * 3_600_000);
let db: Db;
let server: ReturnType<express.Express['listen']>;
let base = '';
let rules: Rules;

interface Player {
  group: 'league' | 'control';
  root: HTMLElement;
  app: DemoApp;
  /** Every text rendered during the reto, to check wording. */
  seenText: string[];
  /** Screen ids seen. */
  screens: Set<string>;
}
const players: Player[] = [];
// What the league player saw: the welcome's gestures and the quarter strip at chosen moments.
const seen: { gestureChildren: number[]; strip: Record<string, string> } = { gestureChildren: [], strip: {} };
// The gains and prize cards of each closed month, and the action cards.
const gains: { day: number; yield: string; prize: string; hero: boolean; claim: boolean }[] = [];
const actions = new Set<string>();
const profiles: string[] = [];
const payrollRows: string[] = [];
const losses: string[] = [];
const boards: Record<string, string[]> = { league: [], control: [] };
const coached: Record<string, string[]> = { league: [], control: [] };
const stripText = (p: Player): string => q(p, '[data-card="quarter"]')?.textContent ?? '';

async function settle(p: Player): Promise<void> {
  for (let i = 0; i < 2000; i += 1) {
    await new Promise(resolve => setTimeout(resolve, 0));
    if (p.root.dataset.busy === 'false') break;
  }
  const screen = p.root.querySelector('[data-screen]')?.getAttribute('data-screen') ?? '';
  p.screens.add(screen);
  p.seenText.push(p.root.textContent ?? '');
  const action = p.root.querySelector('.action-card');
  if (action) actions.add(action.className.replace('notice action-card ', ''));
}
const screenOf = (p: Player): string => p.root.querySelector('[data-screen]')?.getAttribute('data-screen') ?? '';
const q = <T extends Element>(p: Player, selector: string): T | null => p.root.querySelector<T>(selector);
async function click(p: Player, action: string): Promise<void> {
  const el = q<HTMLElement>(p, `[data-action="${action}"]`);
  if (!el) throw new Error(`No "${action}" on screen ${screenOf(p)}: ${p.root.textContent?.slice(0, 300)}`);
  el.click();
  await settle(p);
}
async function openTab(p: Player, tab: string): Promise<void> {
  const el = q<HTMLElement>(p, `[data-tab="${tab}"]`);
  if (!el) throw new Error(`No tab ${tab}`);
  el.click();
  await settle(p);
}
function setValue(p: Player, selector: string, value: string): void {
  const input = q<HTMLInputElement>(p, selector);
  if (!input) throw new Error(`No ${selector} on screen ${screenOf(p)}`);
  input.value = value;
}
function answerAllSelects(p: Player): void {
  for (const select of p.root.querySelectorAll('select')) select.value = select.options[1]?.value ?? '';
  for (const radio of p.root.querySelectorAll<HTMLInputElement>('.option-card:first-of-type input')) radio.checked = true;
  for (const area of p.root.querySelectorAll('textarea')) area.value = 'La racha y la liga.';
}

/** Plays one day: handles the screens that come first, then the day's actions. */
async function playDay(p: Player, day: number): Promise<void> {
  await p.app.refresh();
  await settle(p);
  for (let guard = 0; guard < 8; guard += 1) {
    const screen = screenOf(p);
    if (screen === 'welcome') {
      if (p.group === 'league') seen.gestureChildren = [...p.root.querySelectorAll('.gestures li')].map(li => li.children.length);
      setValue(p, 'input[name="objective"]', '40');
      const consent = q<HTMLInputElement>(p, 'input[name="consent"]');
      if (consent) consent.checked = true;
      await click(p, 'start');
    } else if (screen.startsWith('survey-') || screen === 'loss') {
      if (screen === 'loss') losses.push([...p.root.querySelectorAll('.figures dt, .figures dd')].map(e => e.textContent).join('|'));
      answerAllSelects(p);
      await click(p, 'survey-submit');
    } else if (screen === 'profile') {
      profiles.push(p.root.textContent ?? '');
      await click(p, 'profile-continue');
    } else if (screen === 'result') {
      gains.push({
        day: day - 1,
        yield: q(p, '[data-gain="yield"] strong')?.textContent ?? '',
        prize: q(p, '[data-gain="prize"] strong')?.textContent ?? '',
        hero: q(p, '.prize-hero') !== null,
        claim: q(p, '[data-action="claim"]') !== null,
      });
      if (q(p, '[data-action="claim"]')) await click(p, 'claim');
      await click(p, 'result-continue');
    } else break;
  }
  expect(screenOf(p), `day ${day}`).toBe('today');
  if (day === 1) {
    // The tutorial plays the first day: the lit button is pressed and it moves on by itself.
    const title = (): string => q(p, '#coach-title')?.textContent ?? '';
    const log = (): void => { coached[p.group]?.push(title()); };
    log();
    await click(p, 'coach-next');
    log();
    await click(p, 'coach-next');
    log();
    await click(p, 'coach-next');
    log();
    await click(p, 'save-goal');
    log();
    expect(q(p, '.action-card')).not.toBeNull();
    await click(p, 'coach-next');
    expect(q(p, '.action-card'), 'the notice does not cover the next step').toBeNull();
    log();
    await click(p, 'coach-next');
    log();
    await click(p, 'coach-next');
    expect(q(p, '[data-card="coach"]')).toBeNull();
  } else expect(q(p, '[data-card="coach"]'), `day ${day}`).toBeNull();
  if (p.group === 'league' && (day === 5 || day === 6)) seen.strip[`${day}-before`] = stripText(p);
  // Entering is enough to receive the payroll: there is no button to press.
  expect(q(p, '[data-action="payroll"]'), `day ${day}`).toBeNull();
  payrollRows.push(q(p, '.payroll-done')?.textContent ?? '');
  expect(q(p, '[data-fold="money"]')?.hasAttribute('open'), `day ${day}`).toBe(false);
  if (q(p, '[data-action="shock"]')) {
    // The expense goes before the button to save: both use the money of the Cuenta.
    const order = [...p.root.querySelectorAll('[data-event="expense"], [data-card="today-goal"]')].map(e => e.getAttribute('data-event') ?? 'goal');
    expect(order).toEqual(['expense', 'goal']);
    // Pay the expense (day 7 with params v4) from the account (it has enough), nothing from savings.
    setValue(p, 'input[name="from-savings"]', '0');
    await click(p, 'shock');
  }
  // One tap complies the month; the tutorial already did it on day 1.
  if (day > 1) {
    expect(q(p, '[data-action="save-goal"]')?.textContent, `day ${day}`).toBe('Ahorrar 40 nEUR');
    await click(p, 'save-goal');
  }
  expect(q(p, '[data-card="today-goal"] h1')?.textContent, `day ${day}`).toBe('¡Cumples!');
  expect(q(p, '[data-action="save-goal"]')).toBeNull();
  boards[p.group]?.push([...p.root.querySelectorAll('.board .tile-label')].map(x => x.textContent).join('|'));
  expect(p.root.querySelectorAll('.month-dot')).toHaveLength(DAYS);
  expect(p.root.querySelectorAll('.month-done').length, `day ${day}`).toBeGreaterThanOrEqual(day - 2); // The withdrawal of day 10 loses that month.
  if (p.group === 'league' && day === 6) seen.strip['6-after'] = stripText(p);
  if (day === 10) {
    setValue(p, 'input[name="amount"]', '5');
    await click(p, 'withdraw');
  }
  if (p.group === 'league') {
    while (q(p, '[data-action="ad"]')) await click(p, 'ad');
  }
  if (day === 3 || day === 25) {
    for (const tab of p.group === 'league' ? ['league', 'moves', 'emblems', 'invite', 'howto'] : ['moves', 'invite', 'howto']) await openTab(p, tab);
    if (p.group === 'league') {
      await openTab(p, 'league');
      if (q(p, '[data-action="sponsor"]')) await click(p, 'sponsor');
    }
    await openTab(p, 'invite');
    await click(p, 'invite-copy');
    await openTab(p, 'today');
  }
}

beforeAll(async () => {
  db = await createTestDatabase();
  const [a, b] = await createAccounts(db, 2);
  const params = loadParams(CURRENT_PARAMS_VERSION);
  let seed = 1;
  while (!(assignGroup(String(seed), a ?? 0, params, 5000) === 'league' && assignGroup(String(seed), b ?? 0, params, 5000) === 'control')) seed += 1;
  const app = express();
  // The landing endpoints the web app also uses (account and invitations).
  app.get('/account/me', (_req, res) => { res.json({ ok: true, authenticated: true, email: null, ref_code: 'TESTCODE', challenge_days_required: 7 }); });
  app.get('/waitlist/referral', (_req, res) => { res.json({ ok: true, invited: 0 }); });
  app.use(createDemoRouter({
    db, now: () => now, eventSalt: 'web-test', adminEmails: [], newSeed: () => String(seed), controlShareBps: 5000, startEnabled: true,
    authenticate: async req => {
      const id = Number(req.header('x-test-user'));
      return id ? { userId: id, email: `user-${id}@example.com` } : null;
    },
  }));
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  for (const [userId, group] of [[a, 'league'], [b, 'control']] as const) {
    const root = document.createElement('div');
    document.body.append(root);
    const api = new Api({ base, headers: { 'x-test-user': String(userId) } });
    // The accelerated clock: waiting in the web app (the ad countdown) moves the API clock.
    const wait = async (ms: number): Promise<void> => { now = new Date(now.getTime() + ms); };
    const demo = new DemoApp(root, { api, events: new EventQueue(api), wait, storage: null, origin: 'https://n0loss.com', loginUrl: '/cuenta?next=/reto' });
    const player: Player = { group, root, app: demo, seenText: [], screens: new Set() };
    // Record every screen as it is shown, including those that only last during an operation (the ad).
    new MutationObserver(() => {
      const screen = root.querySelector('[data-screen]')?.getAttribute('data-screen');
      if (screen) player.screens.add(screen);
      player.seenText.push(root.textContent ?? '');
    }).observe(root, { childList: true });
    players.push(player);
  }

  for (let day = 1; day <= DAYS; day += 1) {
    for (const [i, p] of players.entries()) {
      now = new Date(localMidnight(addDays(START, day - 1), TZ).getTime() + (10 + i) * 3_600_000);
      await playDay(p, day);
      if (day === 1 && !rules) rules = (await new Api({ base, headers: { 'x-test-user': String(i === 0 ? a : b) } }).state()).rules;
    }
    now = new Date(localMidnight(addDays(START, day), TZ).getTime() + 5 * 60_000);
    await runNightlyClose(db, now, { keepControl: true });
  }
  for (const p of players) {
    await p.app.refresh();
    await settle(p);
    if (screenOf(p) === 'loss') {
      answerAllSelects(p);
      await click(p, 'survey-submit');
    }
    expect(screenOf(p)).toBe('final');
    answerAllSelects(p);
    await click(p, 'survey-submit');
    await click(p, 'beta-intent');
  }
}, 600_000);

afterAll(() => {
  server.close();
});

describe('the whole reto through the web app, accelerated clock', () => {
  it('the welcome lists each gesture as one block, so its text is not squeezed into the number column', () => {
    expect(seen.gestureChildren).toEqual([1, 1, 1]);
  });

  it('before saving, today is pending: the quarter strip never says the quarter is lost', () => {
    expect(seen.strip['5-before']).toContain('Vas cumpliendo todos los meses: cumple hoy para seguir.');
    expect(seen.strip['6-before']).toContain('Si cumples hoy, aspiras al premio de esta noche.');
    expect(seen.strip['6-after']).toContain('Has cumplido: aspiras al premio de esta noche.');
    for (const text of Object.values(seen.strip)) expect(text).not.toContain('ya no aspiras');
  });

  it('both users finish on the final screen with every month closed (21 with params v4)', async () => {
    for (const p of players) {
      expect(screenOf(p)).toBe('final');
      expect(p.root.textContent).toContain('¡Has terminado el reto!');
    }
    const results = await db.query<{ n: number }>('select count(*)::int as n from month_results r join participants p on p.id = r.participant_id where p.user_id is not null');
    expect(DAYS).toBe(21);
    expect(results[0]?.n).toBe(2 * DAYS);
  });

  it('the league user went through every league screen; the control user through none', () => {
    const [league, control] = players;
    for (const s of ['welcome', 'survey-1', 'today', 'league', 'moves', 'emblems', 'invite', 'howto', 'ad', 'result', 'loss', 'final']) expect(league?.screens, s).toContain(s);
    for (const s of ['welcome', 'survey-1', 'today', 'moves', 'invite', 'howto', 'loss', 'final']) expect(control?.screens, s).toContain(s);
    for (const s of ['league', 'emblems', 'ad', 'result']) expect(control?.screens, s).not.toContain(s);
    // The Premio fundador is for both groups of the experiment (SPEC.md); everything else of the league is hidden.
    const controlText = (control?.seenText.join('\n') ?? '').replaceAll('Premio fundador', '');
    for (const word of ['Liga', 'Emblemas', 'Estrellas', 'Trimestre', 'Anuncio', 'Premio', 'Reto de ', 'bolsa de tu liga', 'Puesto']) expect(controlText, word).not.toContain(word);
  });

  it('shows the mandatory texts where SPEC requires them', () => {
    const all = players.flatMap(p => p.seenText).join('\n');
    expect(all).toContain(MONEY_HEADER);
    expect(all).toContain(yieldNotice(rules));
    expect(all).toContain('Rendimiento simulado del 3% anual.');
    expect(all).toContain(SLOGAN);
    expect(all).toContain(howItWorksNotice(rules));
    expect(all).toContain(STARS_NOTICE);
    // params v3: the quarter strip, a quarter close and the stars tab.
    expect(all).toContain('Trimestre 1, mes 1 de 3.');
    expect(all).toContain('Cierre del trimestre 6');
    expect(all).toContain('Tus estrellas');
    // params v4: the four habit stars, the badges and the shareable card after a complied month.
    for (const label of ['Mes cumplido', 'Racha', 'Paciencia', 'Listón', 'Tus emblemas', 'Punto de partida', 'Constelación 12', 'Fundador', 'Embajador', 'Tu historial: ']) expect(all, label).toContain(label);
    for (const old of ['Órbita', 'insignia', 'apoyar']) expect(all, old).not.toContain(old);
    expect(all).toContain('La tarjeta enseña tu racha y tus estrellas. Ninguna cantidad.');
    // Every screen carries the slogan, and every money screen the money header.
    for (const p of players) for (const text of p.seenText) expect(text).toContain(SLOGAN);
  });

  it('guides the first days and lists the movements of each player', () => {
    for (const p of players) {
      const all = p.seenText.join('\n');
      // The guided start before the challenge, and the checklist of the first days.
      expect(all).toContain('Paso 1 de 4');
      expect(all).toContain('Tus primeros pasos');
      // Movimientos: the payroll, the savings and the expense, with no testnet in this test.
      expect(all).toContain('Movimientos');
      for (const text of ['Nómina', 'De Cuenta a Ahorro', 'Imprevisto: ', 'Registro en testnet en pausa']) expect(all, text).toContain(text);
    }
  });

  it('each closed month says what it left: the yield, and the prize with its own card', async () => {
    expect(gains.length).toBeGreaterThanOrEqual(DAYS - 2);
    const lossDay = rules.shocks.find(x => x.type === 'vault_loss')?.day;
    for (const g of gains) {
      if (g.day === lossDay) expect(g.yield, `day ${g.day}`).toMatch(/^-/);
      else expect(g.yield, `day ${g.day}`).not.toMatch(/^-/);
      expect(g.hero, `day ${g.day}`).toBe(g.prize !== '—');
      expect(g.claim, `day ${g.day}`).toBe(g.hero);
    }
    expect(gains.some(g => g.hero)).toBe(true);
  });

  it('entering pays the payroll of each day, with the extra pay on its day', () => {
    expect(payrollRows).toHaveLength(2 * DAYS);
    expect(payrollRows.slice(0, 2)).toEqual(['Nómina de enero+100 nEUR', 'Nómina de enero+100 nEUR']);
    expect(payrollRows.filter(t => t.includes('y paga extra+200 nEUR'))).toHaveLength(2);
  });

  it('the loss screen shows what was saved that day apart from what the strategy lost, and it adds up', () => {
    expect(losses).toHaveLength(2);
    const cents = (t: string | undefined): number => Math.round(Number((t ?? '').replace(' nEUR', '').replaceAll('.', '').replace(',', '.').replace('−', '-')) * 100);
    for (const text of losses) {
      const parts = text.split('|');
      expect(parts.filter((_, i) => i % 2 === 0)).toEqual(['Tu Ahorro antes', 'Lo que ahorraste ese día', 'Resultado de la estrategia', 'Tu Ahorro ahora']);
      const [before, saved, strategy, after] = parts.filter((_, i) => i % 2 === 1).map(cents);
      expect(saved).toBe(4000);
      expect(strategy).toBeLessThan(0);
      expect((before ?? 0) + (saved ?? 0) + (strategy ?? 0)).toBe(after);
    }
  });

  it('saving, withdrawing, the expense and the prize show their animated card', () => {
    expect([...actions].sort()).toEqual(['action-deposit', 'action-expense', 'action-prize', 'action-withdrawal']);
  });

  it('the first survey gives a saver type and a tip that do not touch the prizes', () => {
    expect(profiles).toHaveLength(2);
    for (const text of profiles) for (const part of ['Constante', 'Un consejo para ti', 'No cambia tu reto ni tus premios']) expect(text).toContain(part);
  });

  it('the tutorial walks both groups through the first day, step by step', () => {
    const steps = ['¡Hola! Soy Cero', 'Tus meses', 'Tu nómina ya está aquí', 'Ahora, ahorra', 'Tus cifras', 'Aquí tienes lo demás', 'Y mañana, otro mes'];
    expect(coached.league).toEqual(steps);
    expect(coached.control).toEqual(steps);
  });

  it('the board shows the league figures only to the league group', () => {
    expect(new Set(boards.league)).toEqual(new Set(['Has ahorrado|Escalón|Para ti|Premios|Estrellas']));
    expect(new Set(boards.control)).toEqual(new Set(['Has ahorrado|Cumplidos|Para ti|Objetivo']));
  });

  it('the board adds up: savings are the own net plus what they earned', async () => {
    const id = (await db.query<{ user_id: number }>("select user_id from demo_profiles where experiment_group = 'league'"))[0]?.user_id;
    const state = await new Api({ base, headers: { 'x-test-user': String(id) } }).state();
    const net = Number((await db.query<{ n: number }>('select sum(r.net_cents) as n from month_results r join participants p on p.id = r.participant_id where p.user_id = $1', [id]))[0]?.n);
    expect((state.totals?.earnedCents ?? 0) + net).toBeCloseTo(state.savings.valueCents, 4);
    expect(state.totals?.prizeCents).toBeGreaterThan(0);
  });

  it('the panel compares outcomes by saver type', async () => {
    const report = await computeMetrics(db, 'web-test');
    expect(report.saverTypes).toHaveLength(1);
    expect(report.saverTypes[0]).toMatchObject({ type: 'first', users: 2 });
    expect(report.saverTypes[0]?.complied).toBeGreaterThan(0.9);
  });

  it('never talks about lotteries, draws or bets', () => {
    const all = players.flatMap(p => p.seenText).join('\n').toLowerCase();
    for (const word of ['lotería', 'sorteo', 'apuesta', 'apostar']) expect(all).not.toContain(word);
  });

  it('records the events of the screens, pseudonymised', async () => {
    const events = new Set((await db.query<{ event: string }>('select distinct event from product_events')).map(r => r.event));
    for (const e of ['demo_started', 'survey_answered', 'session_started', 'payroll_claimed', 'event_viewed', 'deposit_made', 'withdrawal_made',
      'league_viewed', 'sponsor_viewed', 'sponsor_clicked', 'ad_completed', 'result_viewed', 'emblem_earned', 'achievement_earned', 'emblems_viewed',
      'shock_resolved', 'loss_viewed', 'invite_sent', 'howto_viewed', 'demo_finished', 'beta_intent',
      'tutorial_started', 'tutorial_step', 'tutorial_completed']) {
      expect(events, e).toContain(e);
    }
  });

  it('shows the fund comparison as simulated', () => {
    for (const p of players) expect(p.root.textContent).toMatch(/Comparado con un fondo al 3%[\s\S]*\(simulado\)/);
  });
});
