// Visual widgets of the demo: progress ring, savings jar, day track, ad dots, countdown and
// confetti. Plain DOM and inline SVG; the motion lives in styles.css and is switched off with
// prefers-reduced-motion. Every widget keeps a text equivalent for screen readers.

import { h, nEUR } from './dom.js';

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

// ---------------------------------------------------------------- v3 redesign widgets

const polar = (cx: number, cy: number, r: number, deg: number): [number, number] => {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
};

/** SVG arc path from one angle to another (degrees, 0 at the top, clockwise). */
export function arcPath(cx: number, cy: number, r: number, from: number, to: number): string {
  const [x1, y1] = polar(cx, cy, r, from);
  const [x2, y2] = polar(cx, cy, r, to);
  const large = to - from > 180 ? 1 : 0;
  const f = (n: number): string => n.toFixed(2);
  return `M${f(x1)} ${f(y1)}A${r} ${r} 0 ${large} 1 ${f(x2)} ${f(y2)}`;
}

export interface DialOptions {
  day: number;
  days: number;
  /** Months of a quarter, to group the ticks; null keeps them evenly spaced. */
  monthsPerQuarter: number | null;
  /** Closed months: complied or not. */
  history: readonly { day: number; complied: boolean }[];
  /** Today's objective, 0 to 1. */
  progress: number;
  center: string;
  caption: string;
}

/**
 * The month dial (21 months with params v4, 30 before): one tick per month of the challenge around the edge, grouped by quarter,
 * and today's objective as the inner ring. Text equivalents for screen readers.
 */
export function monthDial(o: DialOptions): HTMLElement {
  const f = clamp01(o.progress);
  const complied = new Map(o.history.map(x => [x.day, x.complied]));
  const slot = 360 / o.days;
  const ticks: SVGElement[] = [];
  for (let d = 1; d <= o.days; d += 1) {
    const q = o.monthsPerQuarter;
    const first = q ? (d - 1) % q === 0 : false;
    const last = q ? d % q === 0 : false;
    const from = (d - 1) * slot + (first ? 3 : 1.1);
    const to = d * slot - (last ? 3 : 1.1);
    const state = d === o.day ? 'today' : complied.get(d) === true ? 'done' : complied.has(d) ? 'missed' : 'next';
    ticks.push(svg('path', { class: `tick tick-${state}`, d: arcPath(120, 120, 108, from, to) }));
  }
  const done = o.history.filter(x => x.complied).length;
  const closed = o.history.length;
  const inner = svg('circle', { class: 'dial-fg', cx: 120, cy: 120, r: 84, pathLength: 100, 'stroke-dasharray': '100 100', 'stroke-dashoffset': 100 - f * 100 });
  return h('div', { class: f >= 1 ? 'dial done' : 'dial' },
    svg('svg', { viewBox: '0 0 240 240', role: 'img', 'aria-label': `Mes ${o.day} de ${o.days}. Has cumplido ${done} de ${closed} meses cerrados.` },
      svg('g', { class: 'ticks' }, ...ticks),
      svg('circle', { class: 'dial-bg', cx: 120, cy: 120, r: 84 }),
      inner),
    h('div', { class: 'dial-center', role: 'progressbar', 'aria-label': 'Progreso de tu objetivo de hoy', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(f * 100) },
      h('strong', {}, o.center), h('span', {}, o.caption)),
  );
}

/** The streak ladder: one step per rung, taller with its weight; yours marked. */
export function rungLadder(rungs: readonly { fromMonths: number; weight: number }[], mine: number): HTMLElement {
  const max = Math.max(1, ...rungs.map(r => r.weight));
  return h('ol', { class: 'ladder', 'aria-label': 'Escalones de racha' },
    ...rungs.map((r, i) => {
      const rung = i + 1;
      const label = `${r.fromMonths} meses de racha, peso ×${r.weight}${rung === mine ? ', tu escalón' : ''}`;
      return h('li', { class: rung === mine ? 'step mine' : rung < mine ? 'step passed' : 'step', 'aria-label': label },
        h('span', { class: 'step-weight', 'aria-hidden': 'true' }, `×${r.weight}`),
        h('span', { class: 'step-bar', style: `height:${Math.round(24 + (76 * r.weight) / max)}%`, 'aria-hidden': 'true' }),
        h('span', { class: 'step-label', 'aria-hidden': 'true' }, `${r.fromMonths} m`));
    }));
}

/** A horizontal meter with a text label for screen readers. */
export function meter(fraction: number, label: string): HTMLElement {
  const f = clamp01(fraction);
  return h('div', { class: 'meter', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(f * 100) },
    h('span', { style: `width:${Math.round(f * 100)}%` }));
}

/** One dot per month, grouped by quarter: complied, missed, today and to come. */
export function monthDots(o: { day: number; days: number; group: number; history: { day: number; complied: boolean }[]; reached: boolean }): HTMLElement {
  const complied = new Map(o.history.map(x => [x.day, x.complied]));
  const state = (d: number): string => (complied.get(d) === true || (d === o.day && o.reached) ? 'done' : complied.has(d) ? 'missed' : d === o.day ? 'today' : 'next');
  const done = o.history.filter(x => x.complied).length;
  const groups = Array.from({ length: Math.ceil(o.days / o.group) }, (_, g) =>
    h('span', { class: 'dot-group' }, ...Array.from({ length: Math.min(o.group, o.days - g * o.group) }, (__, i) => {
      const s = state(g * o.group + i + 1);
      return h('span', { class: `month-dot month-${s}` }, s === 'done' ? icon('check') : null);
    })));
  return h('div', { class: 'month-dots', role: 'img', 'aria-label': `Mes ${o.day} de ${o.days}. Has cumplido ${done} de ${o.history.length} meses cerrados.` }, ...groups);
}

/** What an operation did: money moving from one place to another. */
export interface ActionCard {
  kind: 'payroll' | 'deposit' | 'withdrawal' | 'expense' | 'prize';
  text: string;
  cents: number;
  from: string;
  to: string;
}

/** The animated card shown after an operation: a coin travels from one place to the other. */
export function actionCard(card: ActionCard): HTMLElement {
  return h('section', { class: `notice action-card action-${card.kind}`, role: 'status', 'data-card': 'action' },
    icon(card.kind),
    h('div', { class: 'action-main' },
      h('p', {}, card.text),
      h('div', { class: 'action-flow' },
        h('span', {}, card.from),
        h('span', { class: 'action-track', 'aria-hidden': 'true' }, h('span', { class: 'coin' })),
        h('span', {}, card.to))),
    h('strong', { class: 'action-amount', 'aria-hidden': 'true' }, nEUR(card.cents)));
}

/**
 * Cero, the N0Loss character: the 0 of the name, drawn with one cell per month of the reto.
 * `lit` cells are on. Decorative: whatever it says is always next to it as text.
 */
export function cero(lit: number, total: number, mood: 'calm' | 'happy' = 'calm'): HTMLElement {
  const oval = { cx: 60, cy: 74, rx: 58, ry: 44, pathLength: total, 'stroke-dasharray': '0.74 0.26', transform: 'rotate(-90 60 74)' };
  const on = Math.max(0, Math.min(total, Math.round(lit)));
  // One dash per lit cell, then a gap to the end.
  const dashes = on > 0 ? `${Array.from({ length: on }, () => '0.74 0.26').join(' ')} 0 ${total}` : `0 ${total}`;
  return h('span', { class: `cero cero-${mood}`, 'aria-hidden': 'true' },
    svg('svg', { viewBox: '0 0 120 148' },
      svg('ellipse', { class: 'cero-off', ...oval }),
      svg('ellipse', { class: 'cero-on', ...oval, 'stroke-dasharray': dashes }),
      svg('g', { class: 'cero-eyes' }, svg('ellipse', { cx: 47, cy: 68, rx: 5, ry: 8 }), svg('ellipse', { cx: 73, cy: 68, rx: 5, ry: 8 })),
      svg('path', { class: 'cero-mouth', d: mood === 'happy' ? 'M46 86q14 15 28 0' : 'M51 88q9 6 18 0' })));
}

const ICONS: Record<string, string> = {
  check: 'm6 12.5 4 4 8-9',
  payroll: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  deposit: 'M12 4v11m-4-4 4 4 4-4M5 19h14',
  withdrawal: 'M12 15V4m-4 4 4-4 4 4M5 19h14',
  expense: 'M13 3 5 13h6l-1 8 8-10h-6z',
  bonus: 'M12 5v14M5 12h14',
  prize: 'm12 4 2.4 5 5.6.6-4.2 3.8 1.2 5.5L12 16l-5 2.9 1.2-5.5L4 9.6 9.6 9z',
  link: 'M14 5h5v5M19 5l-8 8M10 7H5v12h12v-5',
  today: 'M12 3v2M12 19v2M3 12h2M19 12h2M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  league: 'M6 20V12M12 20V6M18 20v-4M4 20h16',
  moves: 'M4 7h13m-3-3 3 3-3 3M20 17H7m3-3-3 3 3 3',
  star: 'm12 4 2.4 5 5.6.6-4.2 3.8 1.2 5.5L12 16l-5 2.9 1.2-5.5L4 9.6 9.6 9z',
  invite: 'M15 19v-1a4 4 0 0 0-8 0v1M11 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 8v6M16 11h6',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01',
};

/** A small line icon; decorative. */
export function icon(name: keyof typeof ICONS | string): HTMLElement {
  return h('span', { class: `icon icon-${name}`, 'aria-hidden': 'true' },
    svg('svg', { viewBox: '0 0 24 24' }, svg('path', { d: ICONS[name] ?? ICONS.bonus ?? '' })));
}

/** What the shareable card says (params v4): streak and stars, never an amount. */
export interface ShareCard {
  streak: number;
  stars: number;
  /** Optional second line, e.g. "Trimestre 2 cumplido". */
  milestone?: string | null;
}

const escXml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The sentence of the card: "Llevo 6 meses de racha en N0Loss". */
export const shareSentence = (streak: number): string => `Llevo ${streak === 1 ? '1 mes' : `${streak} meses`} de racha en N0Loss`;

/**
 * The shareable card as a self-contained SVG (1080×1350, the 4:5 of social feeds). It is drawn
 * to a canvas to download or share as PNG, so it uses system fonts and no external images.
 */
export function shareCardSvg(card: ShareCard): string {
  const streak = Math.max(0, Math.floor(card.streak));
  const stars = Math.max(0, Math.floor(card.stars));
  const dots = Array.from({ length: 12 }, (_, i) => {
    const x = 120 + i * 72;
    const on = i < Math.min(streak, 12);
    return `<circle cx="${x}" cy="1010" r="22" fill="${on ? '#4ADE80' : 'none'}" stroke="${on ? '#4ADE80' : '#3E5A47'}" stroke-width="4"/>`;
  }).join('');
  const font = "font-family=\"Geist, 'Helvetica Neue', Arial, sans-serif\"";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
<rect width="1080" height="1350" fill="#10160F"/>
<rect x="48" y="48" width="984" height="1254" rx="56" fill="#17301F"/>
<text x="120" y="190" ${font} font-size="56" font-weight="700" fill="#F2EEE5"><tspan fill="#4ADE80">N0</tspan>Loss</text>
<text x="120" y="600" ${font} font-size="380" font-weight="800" fill="#4ADE80" letter-spacing="-12">${streak}</text>
<text x="120" y="700" ${font} font-size="64" font-weight="600" fill="#F2EEE5">${streak === 1 ? 'mes' : 'meses'} de racha</text>
<text x="120" y="800" ${font} font-size="44" fill="#C9D3C4">${escXml(shareSentence(streak))}</text>
${card.milestone ? `<text x="120" y="870" ${font} font-size="44" fill="#C9D3C4">${escXml(card.milestone)}</text>` : ''}
${dots}
<text x="120" y="1150" ${font} font-size="48" font-weight="600" fill="#F2EEE5">★ ${stars} ${stars === 1 ? 'estrella' : 'estrellas'}</text>
<text x="120" y="1230" ${font} font-size="34" fill="#8FA58A">Reto de ahorro de 21 días en n0loss.com/reto</text>
</svg>`;
}
