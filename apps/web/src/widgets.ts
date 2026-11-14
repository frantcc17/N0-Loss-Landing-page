// Visual widgets of the demo: progress ring, savings jar, day track, ad dots, countdown and
// confetti. Plain DOM and inline SVG; the motion lives in styles.css and is switched off with
// prefers-reduced-motion. Every widget keeps a text equivalent for screen readers.

import { h } from './dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svg(tag: string, attrs: Record<string, string | number>, ...children: SVGElement[]): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

/** Circular progress with a label in the middle. */
export function progressRing(fraction: number, center: string, caption: string, label: string): HTMLElement {
  const f = clamp01(fraction);
  const r = 52;
  const fg = svg('circle', { class: 'ring-fg', cx: 60, cy: 60, r, pathLength: 100, 'stroke-dasharray': '100 100', 'stroke-dashoffset': 100 - f * 100 });
  fg.style.setProperty('--ring-to', String(100 - f * 100));
  return h('div', { class: f >= 1 ? 'ring done' : 'ring', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(f * 100) },
    svg('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' }, svg('circle', { class: 'ring-bg', cx: 60, cy: 60, r }), fg),
    h('div', { class: 'ring-center' }, h('strong', {}, center), h('span', {}, caption)),
  );
}

/** A savings jar that fills up to the cap. */
export function savingsJar(fraction: number): HTMLElement {
  const f = clamp01(fraction);
  const top = 22;
  const bottom = 104;
  const level = bottom - (bottom - top) * f;
  const fill = svg('rect', { class: 'jar-fill', x: 14, y: level, width: 72, height: bottom - level + 2 });
  fill.style.setProperty('--jar-from', String(bottom));
  return h('div', { class: 'jar', 'aria-hidden': 'true' },
    svg('svg', { viewBox: '0 0 100 112' },
      svg('defs', {}, svg('clipPath', { id: 'jar-clip' }, svg('path', { d: 'M28 10h44v10c10 4 16 12 16 24v52c0 8-6 12-14 12H26c-8 0-14-4-14-12V44c0-12 6-20 16-24z' }))),
      svg('g', { 'clip-path': 'url(#jar-clip)' }, svg('rect', { class: 'jar-empty', x: 0, y: 0, width: 100, height: 112 }), fill),
      svg('path', { class: 'jar-glass', d: 'M28 10h44v10c10 4 16 12 16 24v52c0 8-6 12-14 12H26c-8 0-14-4-14-12V44c0-12 6-20 16-24z' }),
      svg('rect', { class: 'jar-lid', x: 24, y: 4, width: 52, height: 8, rx: 3 }),
    ),
  );
}

/** One dot per day of the challenge: done, today and to come. */
export function dayTrack(day: number, days: number): HTMLElement {
  return h('div', { class: 'day-track', role: 'img', 'aria-label': `Día ${day} de ${days}` },
    ...Array.from({ length: days }, (_, i) => h('span', { class: i + 1 < day ? 'dot done' : i + 1 === day ? 'dot today' : 'dot' })));
}

/** Ads watched today out of the daily maximum. */
export function adDots(done: number, max: number): HTMLElement {
  return h('div', { class: 'ad-dots', role: 'img', 'aria-label': `${done} de ${max} anuncios vistos hoy` },
    ...Array.from({ length: max }, (_, i) => h('span', { class: i < done ? 'dot done' : 'dot' })));
}

/** Countdown ring for an ad; `set(left)` updates it each second. */
export function countdownRing(total: number): { el: HTMLElement; set: (left: number) => void } {
  const number = h('strong', { 'data-figure': 'countdown' }, String(total));
  const fg = svg('circle', { class: 'ring-fg', cx: 60, cy: 60, r: 52, pathLength: 100, 'stroke-dasharray': '100 100', 'stroke-dashoffset': 0 });
  const el = h('div', { class: 'ring countdown', 'aria-live': 'off' },
    svg('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' }, svg('circle', { class: 'ring-bg', cx: 60, cy: 60, r: 52 }), fg),
    h('div', { class: 'ring-center' }, number, h('span', {}, 'segundos')),
  );
  return {
    el,
    set(left: number) {
      number.textContent = String(left);
      fg.setAttribute('stroke-dashoffset', String(100 - clamp01((total - left) / total) * 100));
    },
  };
}

/** A short burst of confetti, for an objective reached. */
export function confetti(): HTMLElement {
  return h('div', { class: 'confetti', 'aria-hidden': 'true' }, ...Array.from({ length: 14 }, (_, i) => h('span', { style: `--i:${i}` })));
}
