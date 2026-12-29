// The tutorial of the first day (SPEC.md, "Tutorial"): lights up one element of the real Hoy
// screen at a time and says what to press and what happens. It never blocks the page: every
// step can be skipped or passed, and the operations are the participant's own.

import { h } from './dom.js';
import { cero } from './widgets.js';

export interface CoachStep {
  id: string;
  /** Element of the screen to light up; without it the message stands on its own. */
  target?: string;
  title: string;
  text: string;
  /** The participant has to press the lit element. */
  press?: boolean;
  /** Pressing it is enough to move on; otherwise the step ends when `done` is true after the reload. */
  movesOn?: boolean;
  /** Already done today: the step is passed over. */
  done?: boolean;
}

export interface CoachHandlers {
  onStep: (index: number) => void;
  onSkip: (step: CoachStep) => void;
  onEnd: () => void;
}

const MARGIN = 8;

/** Mounts the tutorial over `screen` at `from`; returns null if no step is left to show. */
export function mountCoach(screen: HTMLElement, steps: CoachStep[], from: number, on: CoachHandlers): (() => void) | null {
  const available = (s: CoachStep): boolean => !s.done && (s.target === undefined || screen.querySelector(s.target) !== null);
  const next = (i: number): number => {
    let k = i;
    while (k < steps.length && !available(steps[k] as CoachStep)) k += 1;
    return k;
  };
  let index = next(from);
  if (index >= steps.length) return null;

  const hole = h('div', { class: 'coach-hole', 'aria-hidden': 'true' });
  const bubble = h('section', { class: 'coach-bubble', role: 'dialog', 'aria-labelledby': 'coach-title', 'aria-describedby': 'coach-text', tabindex: -1 });
  const layer = h('div', { class: 'coach', 'data-card': 'coach' }, hole, bubble);

  const targetOf = (): HTMLElement | null => {
    const selector = steps[index]?.target;
    return selector ? screen.querySelector<HTMLElement>(selector) : null;
  };
  const place = (): void => {
    const el = targetOf();
    layer.classList.toggle('coach-plain', el === null);
    if (!el) {
      bubble.classList.remove('coach-top');
      return;
    }
    const r = el.getBoundingClientRect();
    Object.assign(hole.style, { top: `${r.top - MARGIN}px`, left: `${r.left - MARGIN}px`, width: `${r.width + 2 * MARGIN}px`, height: `${r.height + 2 * MARGIN}px` });
    // Below by default; above when it would cover what it points at.
    bubble.classList.toggle('coach-top', r.bottom + MARGIN > window.innerHeight - bubble.offsetHeight - 24);
  };
  const close = (): void => {
    window.removeEventListener('scroll', place);
    window.removeEventListener('resize', place);
    document.removeEventListener('keydown', onKey);
    screen.removeEventListener('click', onPress, true);
    layer.remove();
  };
  const go = (i: number): void => {
    // The notice of the last operation has been read by now, and it could cover the next message.
    screen.querySelector('.notice')?.remove();
    index = next(i);
    if (index >= steps.length) {
      close();
      on.onEnd();
      return;
    }
    render();
  };
  const skip = (): void => {
    const step = steps[index] as CoachStep;
    close();
    on.onSkip(step);
  };
  const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') skip(); };
  const onPress = (e: Event): void => {
    const step = steps[index];
    if (step?.movesOn && targetOf()?.contains(e.target as Node)) queueMicrotask(() => { if (layer.isConnected) go(index + 1); });
  };
  function render(): void {
    const step = steps[index] as CoachStep;
    on.onStep(index);
    const last = next(index + 1) >= steps.length;
    layer.classList.toggle('coach-press', step.press === true);
    bubble.replaceChildren(
      cero(((index + 1) / steps.length) * 21, 21, last ? 'happy' : 'calm'),
      h('div', { class: 'coach-body' },
        h('p', { class: 'coach-count' }, `${index + 1} de ${steps.length}`),
        h('h2', { id: 'coach-title' }, step.title),
        h('p', { id: 'coach-text' }, step.text)),
      h('div', { class: 'coach-nav' },
        last ? null : h('button', { type: 'button', class: 'btn-text', 'data-action': 'coach-skip', onclick: skip }, 'Saltar tutorial'),
        h('button', { type: 'button', class: step.press ? 'btn btn-ghost' : 'btn btn-primary', 'data-action': 'coach-next', onclick: () => go(index + 1) },
          last ? '¡Entendido!' : step.press ? 'Más tarde' : 'Siguiente')));
    const el = targetOf();
    if (el && getComputedStyle(el).position !== 'fixed') document.documentElement.scrollTop += el.getBoundingClientRect().top - 150;
    place();
    bubble.focus({ preventScroll: true });
  }

  screen.append(layer);
  window.addEventListener('scroll', place, { passive: true });
  window.addEventListener('resize', place);
  document.addEventListener('keydown', onKey);
  screen.addEventListener('click', onPress, true);
  render();
  return close;
}
