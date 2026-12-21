// Real rewarded ads (their revenue is N0Loss income; it funds the Premio fundador): Google Ad Manager's rewarded format for the web
// (Google Publisher Tag), with Google's consent message (Privacy & messaging) loaded first.
// Rewarding a view is allowed in this format and not in ordinary display ads.

export type AdOutcome = 'granted' | 'closed' | 'no_fill' | 'unavailable';

/** Plays one rewarded ad and says how it ended. */
export interface AdPlayer {
  play(): Promise<AdOutcome>;
}

export interface AdManagerConfig {
  unitPath: string;
  cmpPublisherId: string | null;
}

/** Minimal shape of googletag used here. */
interface GptEvent {
  slot: unknown;
  isEmpty?: boolean;
  makeRewardedVisible?: () => void;
}
interface GoogleTag {
  cmd: { push(fn: () => void): void };
  enums: { OutOfPageFormat: { REWARDED: unknown } };
  defineOutOfPageSlot(path: string, format: unknown): { addService(s: unknown): unknown } | null;
  pubads(): { addEventListener(name: string, fn: (e: GptEvent) => void): void; removeEventListener?(name: string, fn: (e: GptEvent) => void): void };
  enableServices(): void;
  display(slot: unknown): void;
  destroySlots(slots: unknown[]): void;
}

const GPT_SRC = 'https://securepubads.g.doubleclick.net/tag/js/gpt.js';
/** No ad ready in this time: treated as no fill. */
export const READY_TIMEOUT_MS = 20_000;

const loaded = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
  let p = loaded.get(src);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.async = true;
      el.onload = () => resolve();
      el.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
      document.head.append(el);
    });
    loaded.set(src, p);
  }
  return p;
}

function googletag(): GoogleTag {
  const w = window as unknown as { googletag?: Partial<GoogleTag> };
  w.googletag ??= { cmd: [] as unknown as GoogleTag['cmd'] };
  return w.googletag as GoogleTag;
}

/**
 * A player for Ad Manager's rewarded unit. `load` is injectable for tests; by default it adds
 * the consent message script (if configured) and then GPT.
 */
export function adManagerPlayer(config: AdManagerConfig, load: (src: string) => Promise<void> = loadScript): AdPlayer {
  return {
    async play(): Promise<AdOutcome> {
      try {
        if (config.cmpPublisherId) await load(`https://fundingchoicesmessages.google.com/i/${encodeURIComponent(config.cmpPublisherId)}?ers=1`);
        await load(GPT_SRC);
      } catch {
        return 'unavailable';
      }
      const gt = googletag();
      return new Promise<AdOutcome>(resolve => {
        gt.cmd.push(() => {
          const slot = gt.defineOutOfPageSlot(config.unitPath, gt.enums.OutOfPageFormat.REWARDED);
          if (!slot) {
            resolve('unavailable'); // the browser or page does not support rewarded ads
            return;
          }
          slot.addService(gt.pubads());
          let granted = false;
          let settled = false;
          const finish = (outcome: AdOutcome): void => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            gt.destroySlots([slot]);
            resolve(outcome);
          };
          const timer = setTimeout(() => finish('no_fill'), READY_TIMEOUT_MS);
          const pubads = gt.pubads();
          pubads.addEventListener('rewardedSlotReady', e => {
            if (e.slot !== slot) return;
            clearTimeout(timer);
            e.makeRewardedVisible?.();
          });
          pubads.addEventListener('rewardedSlotGranted', e => {
            if (e.slot === slot) granted = true;
          });
          pubads.addEventListener('rewardedSlotClosed', e => {
            if (e.slot === slot) finish(granted ? 'granted' : 'closed');
          });
          pubads.addEventListener('slotRenderEnded', e => {
            if (e.slot === slot && e.isEmpty) finish('no_fill');
          });
          gt.enableServices();
          gt.display(slot);
        });
      });
    },
  };
}
