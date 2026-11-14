// Widgets of the Today screen: values and accessible equivalents.
import { describe, expect, it } from 'vitest';
import { adDots, confetti, countdownRing, dayTrack, progressRing, savingsJar } from '../src/widgets.js';

describe('widgets', () => {
  it('the progress ring reports its value and clamps it', () => {
    const ring = progressRing(0.6, '60 %', 'del objetivo', 'Progreso');
    expect(ring.getAttribute('role')).toBe('progressbar');
    expect(ring.getAttribute('aria-valuenow')).toBe('60');
    expect(ring.querySelector('.ring-fg')?.getAttribute('stroke-dashoffset')).toBe('40');
    expect(ring.classList.contains('done')).toBe(false);
    const full = progressRing(3, '100 %', 'cumplido', 'Progreso');
    expect(full.getAttribute('aria-valuenow')).toBe('100');
    expect(full.classList.contains('done')).toBe(true);
    expect(progressRing(Number.NaN, '', '', 'x').getAttribute('aria-valuenow')).toBe('0');
  });

  it('the savings jar fills in proportion to the cap', () => {
    const level = (f: number): number => Number(savingsJar(f).querySelector('.jar-fill')?.getAttribute('y'));
    expect(level(0)).toBe(104);
    expect(level(1)).toBe(22);
    expect(level(0.5)).toBe(63);
    expect(level(2)).toBe(22);
  });

  it('the day track marks past days, today and the days to come', () => {
    const track = dayTrack(4, 30);
    expect(track.getAttribute('aria-label')).toBe('Día 4 de 30');
    expect(track.querySelectorAll('.dot')).toHaveLength(30);
    expect(track.querySelectorAll('.dot.done')).toHaveLength(3);
    expect(track.querySelectorAll('.dot.today')).toHaveLength(1);
  });

  it('ad dots and the countdown ring follow the ads', () => {
    const dots = adDots(2, 3);
    expect(dots.getAttribute('aria-label')).toBe('2 de 3 anuncios vistos hoy');
    expect(dots.querySelectorAll('.dot.done')).toHaveLength(2);
    const countdown = countdownRing(15);
    countdown.set(5);
    expect(countdown.el.querySelector('[data-figure="countdown"]')?.textContent).toBe('5');
    expect(Number(countdown.el.querySelector('.ring-fg')?.getAttribute('stroke-dashoffset'))).toBeCloseTo(100 - (10 / 15) * 100, 9);
    expect(confetti().querySelectorAll('span')).toHaveLength(14);
  });
});
