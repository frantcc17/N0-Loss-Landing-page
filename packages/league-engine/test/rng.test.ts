import { describe, expect, it } from 'vitest';
import { Pcg64, parseSeed, seedSequenceState } from '../src/rng.js';

// Values printed by NumPy 2.1.3: np.random.default_rng(seed).random() ×3 and .uniform(5, 30).
const NUMPY: Record<string, number[]> = {
  '0': [0.6369616873214543, 0.2697867137638703, 0.04097352393619469, 5.413190888213228],
  '7': [0.625095466604667, 0.8972138009695755, 0.7756856902451935, 10.630179749764796],
  '123456789': [0.02771273928251694, 0.9067000554840227, 0.8813935546997342, 20.622431885522715],
  '1180591620717411303429': [0.19448009399688115, 0.2709437716855956, 0.5934518420369859, 8.854820137795894],
};

describe('Pcg64 (NumPy default_rng compatible)', () => {
  for (const [seed, expected] of Object.entries(NUMPY)) {
    it(`reproduces NumPy for seed ${seed}`, () => {
      const rng = new Pcg64(BigInt(seed));
      expect([rng.random(), rng.random(), rng.random(), rng.uniform(5, 30)]).toEqual(expected);
    });
  }

  it('reproduces SeedSequence(7, spawn_key=(3, 12))', () => {
    const rng = new Pcg64(7n, [3, 12]);
    expect([rng.random(), rng.random(), rng.random()]).toEqual([0.17110408837592017, 0.12689090739408038, 0.011616021902415286]);
  });

  it('matches the NumPy PCG64 state for seed 7 after seeding', () => {
    // np.random.default_rng(7).bit_generator.state['state']['inc']
    const [, , i0, i1] = seedSequenceState(7n, [], 4);
    const inc = ((((i0 ?? 0n) << 64n) | (i1 ?? 0n)) << 1n | 1n) & ((1n << 128n) - 1n);
    expect(inc).toBe(261136684632268670825940853076396136793n);
  });

  it('is deterministic and gives different streams for different spawn keys', () => {
    const a = new Pcg64(42n, [1, 2]);
    const b = new Pcg64(42n, [1, 2]);
    const c = new Pcg64(42n, [1, 3]);
    const draws = (r: Pcg64) => [r.random(), r.random()];
    expect(draws(a)).toEqual(draws(b));
    expect(draws(new Pcg64(42n, [1, 2]))).not.toEqual(draws(c));
  });

  it('draws doubles in [0, 1)', () => {
    const rng = new Pcg64(1n);
    for (let i = 0; i < 1000; i += 1) {
      const x = rng.random();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('parseSeed', () => {
  it('accepts decimal integer strings', () => {
    expect(parseSeed('18446744073709551617')).toBe(18446744073709551617n);
  });
  it('rejects anything else', () => {
    expect(() => parseSeed('-1')).toThrow(RangeError);
    expect(() => parseSeed('abc')).toThrow(RangeError);
  });
  it('rejects negative entropy', () => {
    expect(() => seedSequenceState(-1n)).toThrow(RangeError);
  });
});
