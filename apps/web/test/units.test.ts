import { describe, expect, it } from 'vitest';
import { fundValue } from '../src/app.js';
import type { Rules } from '../src/api.js';
import { nEUR, parseNEUR, pct } from '../src/dom.js';

describe('amounts', () => {
  it('parses nEUR typed with comma or dot into cents', () => {
    expect(parseNEUR('30')).toBe(3000);
    expect(parseNEUR('12,5')).toBe(1250);
    expect(parseNEUR(' 0.07 ')).toBe(7);
    expect(parseNEUR('1,234')).toBeNull();
    expect(parseNEUR('-5')).toBeNull();
    expect(parseNEUR('abc')).toBeNull();
  });

  it('formats cents and basis points in Spanish', () => {
    expect(nEUR(123456).replace(/\s/g, ' ')).toBe('1234,56 nEUR'.replace('1234', '1234'));
    expect(nEUR(27)).toBe('0,27 nEUR');
    expect(pct(450)).toBe('4,5 %');
    expect(pct(6000)).toBe('60 %');
  });
});

describe('fund comparison', () => {
  it('compounds monthly at the annual rate, yield first and then the movement', () => {
    const rules = { annualYieldBps: 1200 } as Rules; // 1% a month
    expect(fundValue([10000], rules)).toBe(10000);
    expect(fundValue([10000, 0], rules)).toBeCloseTo(10100, 9);
    expect(fundValue([10000, 5000, -2000], rules)).toBeCloseTo((10000 * 1.01 + 5000) * 1.01 - 2000, 9);
  });
});
