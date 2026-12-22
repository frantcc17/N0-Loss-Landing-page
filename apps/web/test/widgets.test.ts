// Widgets of the Today screen: values and accessible equivalents.
import { describe, expect, it } from 'vitest';
import { adDots, arcPath, confetti, countdownRing, dayTrack, meter, monthDial, progressRing, rungLadder, savingsJar } from '../src/widgets.js';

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

  it('the month dial marks complied, missed, today and coming months, and the objective', () => {
    const dial = monthDial({ day: 5, days: 30, monthsPerQuarter: 3, history: [{ day: 1, complied: true }, { day: 2, complied: false }, { day: 3, complied: true }, { day: 4, complied: true }], progress: 0.5, center: '50 %', caption: 'del objetivo' });
    expect(dial.querySelectorAll('.tick')).toHaveLength(30);
    expect(dial.querySelectorAll('.tick-done')).toHaveLength(3);
    expect(dial.querySelectorAll('.tick-missed')).toHaveLength(1);
    expect(dial.querySelectorAll('.tick-today')).toHaveLength(1);
    expect(dial.querySelector('svg')?.getAttribute('aria-label')).toBe('Mes 5 de 30. Has cumplido 3 de 4 meses cerrados.');
    expect(dial.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('50');
    expect(dial.querySelector('.dial-fg')?.getAttribute('stroke-dashoffset')).toBe('50');
    expect(monthDial({ day: 1, days: 30, monthsPerQuarter: null, history: [], progress: 2, center: '', caption: '' }).classList.contains('done')).toBe(true);
  });

  it('arcs run clockwise from the top, with the large flag past half a turn', () => {
    expect(arcPath(120, 120, 100, 0, 90)).toBe('M120.00 20.00A100 100 0 0 1 220.00 120.00');
    expect(arcPath(120, 120, 100, 0, 270)).toContain(' 0 1 1 ');
  });

  it('the ladder marks your rung and the meter clamps its value', () => {
    const ladder = rungLadder([{ fromMonths: 3, weight: 1 }, { fromMonths: 6, weight: 2 }, { fromMonths: 9, weight: 4 }, { fromMonths: 12, weight: 8 }], 2);
    expect(ladder.querySelectorAll('.step')).toHaveLength(4);
    expect(ladder.querySelector('.step.mine')?.getAttribute('aria-label')).toBe('6 meses de racha, peso ×2, tu escalón');
    expect(ladder.querySelectorAll('.step.passed')).toHaveLength(1);
    expect(meter(1.7, 'x').getAttribute('aria-valuenow')).toBe('100');
    expect(meter(0.25, 'x').querySelector('span')?.getAttribute('style')).toBe('width:25%');
  });
});
