// Real rewarded ads (Google Ad Manager), N0Loss income, and the Premio fundador card: the player with a fake googletag,
// and the app counting a video only when the network grants the reward.
import type { AddressInfo } from 'node:net';
import express from 'express';
import { CURRENT_PARAMS_VERSION, assignGroup, createDemoRouter, loadParams, localMidnight } from '@n0loss/api/demo';
import type { Db } from '@n0loss/api/demo';
import { createAccounts, createTestDatabase } from '@n0loss/keeper/src/simulate.js';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { adManagerPlayer } from '../src/ads.js';
import type { AdOutcome } from '../src/ads.js';
import { Api } from '../src/api.js';
import { DemoApp } from '../src/app.js';
import { EventQueue } from '../src/events.js';

type Listener = (e: { slot: unknown; isEmpty?: boolean; makeRewardedVisible?: () => void }) => void;

/** A googletag that plays the given script of events once the slot is displayed. */
function fakeGoogletag(script: (emit: (name: string, extra?: Record<string, unknown>) => void) => void, supported = true): { visible: number; destroyed: number; loaded: string[] } {
  const listeners = new Map<string, Listener[]>();
  const stats = { visible: 0, destroyed: 0, loaded: [] as string[] };
  let slot: object | null = null;
  const emit = (name: string, extra: Record<string, unknown> = {}): void => {
    for (const fn of listeners.get(name) ?? []) fn({ slot, makeRewardedVisible: () => { stats.visible += 1; }, ...extra });
  };
  (window as unknown as { googletag: unknown }).googletag = {
    cmd: { push: (fn: () => void) => fn() },
    enums: { OutOfPageFormat: { REWARDED: 'REWARDED' } },
    defineOutOfPageSlot: () => (supported ? (slot = { addService: () => slot }) : null),
    pubads: () => ({ addEventListener: (name: string, fn: Listener) => listeners.set(name, [...(listeners.get(name) ?? []), fn]) }),
    enableServices: () => undefined,
    display: () => script(emit),
    destroySlots: () => { stats.destroyed += 1; },
  };
  return stats;
}

const config = { unitPath: '/123/n0loss_reto', cmpPublisherId: 'pub-123' };

afterEach(() => {
  delete (window as unknown as { googletag?: unknown }).googletag;
});

describe('Ad Manager rewarded player', () => {
  it('loads the consent message before GPT and grants when the network grants', async () => {
    const stats = fakeGoogletag(emit => {
      emit('rewardedSlotReady');
      emit('rewardedSlotGranted');
      emit('rewardedSlotClosed');
    });
    const loaded: string[] = [];
    const outcome = await adManagerPlayer(config, async src => { loaded.push(src); }).play();
    expect(outcome).toBe('granted');
    expect(loaded).toEqual(['https://fundingchoicesmessages.google.com/i/pub-123?ers=1', 'https://securepubads.g.doubleclick.net/tag/js/gpt.js']);
    expect(stats).toMatchObject({ visible: 1, destroyed: 1 });
  });

  it('closed before the reward, no fill, unsupported and a script that fails', async () => {
    const play = (): Promise<AdOutcome> => adManagerPlayer(config, async () => undefined).play();
    fakeGoogletag(emit => { emit('rewardedSlotReady'); emit('rewardedSlotClosed'); });
    expect(await play()).toBe('closed');
    fakeGoogletag(emit => emit('slotRenderEnded', { isEmpty: true }));
    expect(await play()).toBe('no_fill');
    fakeGoogletag(() => undefined, false);
    expect(await play()).toBe('unavailable');
    expect(await adManagerPlayer(config, async () => { throw new Error('blocked'); }).play()).toBe('unavailable');
  });
});

describe('the app with real ads', () => {
  let db: Db;
  let server: ReturnType<express.Express['listen']>;
  let root: HTMLElement;
  let outcome: AdOutcome = 'granted';
  let minutes = 0; // a minute passes while each video plays
  const now = new Date(localMidnight('2027-02-15', 'Europe/Madrid').getTime() + 10 * 3_600_000);

  beforeAll(async () => {
    db = await createTestDatabase();
    const [userId = 0] = await createAccounts(db, 1);
    let seed = 1;
    while (assignGroup(String(seed), userId, loadParams(CURRENT_PARAMS_VERSION), 5000) !== 'control') seed += 1;
    const app = express();
    app.use(createDemoRouter({
      db, now: () => new Date(now.getTime() + minutes * 60_000), eventSalt: 's', adminEmails: [], newSeed: () => String(seed), controlShareBps: 5000, startEnabled: true,
      adProvider: { kind: 'ad_manager', unitPath: '/123/n0loss_reto', cmpPublisherId: null },
      authenticate: async () => ({ userId, email: 'x@example.com' }),
    }));
    server = app.listen(0);
    const api = new Api({ base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    await api.start(3000, false);
    root = document.createElement('div');
    const demo = new DemoApp(root, {
      api, events: new EventQueue(api), wait: async () => undefined, storage: null, origin: 'https://n0loss.com', loginUrl: '/cuenta',
      adPlayer: () => ({ play: async () => {
        minutes += 1;
        return outcome;
      } }),
    });
    await demo.refresh();
    await settle();
    // Day 1 opens with the initial survey.
    for (const radio of root.querySelectorAll<HTMLInputElement>('.option-card:first-of-type input')) radio.checked = true;
    await click('survey-submit');
    await click('profile-continue');
    await click('coach-skip');
  }, 120_000);

  afterAll(() => {
    server.close();
  });

  async function settle(): Promise<void> {
    for (let i = 0; i < 2000; i += 1) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (root.dataset.busy === 'false') break;
    }
  }
  async function click(action: string): Promise<void> {
    const el = root.querySelector<HTMLElement>(`[data-action="${action}"]`);
    if (!el) throw new Error(`No "${action}": ${root.textContent?.slice(0, 200) ?? ''}`);
    el.click();
    await settle();
  }

  it('shows the videos and the Premio fundador to the control group too, without tying the prize to the videos', () => {
    expect(root.querySelector('.fold-body.ads')?.textContent).toContain('No suman a la bolsa, no dan estrellas ni emblemas y no cuentan para el Premio fundador.');
    const card = root.querySelector('[data-card="founder-pot"]')?.textContent ?? '';
    expect(card).toContain('Premio fundador');
    expect(card).toContain('N0Loss lo anunciará antes del reparto');
    expect(card).toContain('al menos una vez al año');
    expect(card).not.toContain('Vídeos vistos');
    expect(root.querySelector('[data-card="founder-pot"]')?.textContent).toContain('Para optar, ahorra en el reto al menos 7 días distintos (recibir la nómina o ver vídeos no cuenta)');
  });

  it('a video closed before the end does not count; a granted one does', async () => {
    outcome = 'closed';
    await click('ad');
    expect(root.textContent).toContain('Has cerrado el vídeo antes de terminar: no cuenta.');
    expect(root.querySelector('.ad-dots')?.getAttribute('aria-label')).toBe('0 de 3 anuncios vistos hoy');
    outcome = 'granted';
    await click('ad');
    expect(root.textContent).toContain('Vídeo completado.');
    expect(root.querySelector('.ad-dots')?.getAttribute('aria-label')).toBe('1 de 3 anuncios vistos hoy');
  });
});
