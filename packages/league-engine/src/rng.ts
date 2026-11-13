// Seeded random number generation, bit-compatible with NumPy's
// `np.random.default_rng(seed)` (SeedSequence + PCG64 XSL-RR 128/64).
// Bit compatibility lets the golden tests reproduce reference/sim_reference.py
// draw by draw. Spawn keys derive independent per-participant streams from a
// cohort seed, exactly as NumPy's SeedSequence.spawn() would.

const MASK32 = 0xffffffffn;
const MASK64 = 0xffffffffffffffffn;
const MASK128 = (1n << 128n) - 1n;

// SeedSequence constants (numpy/random/bit_generator.pyx).
const INIT_A = 0x43b0d7e5;
const MULT_A = 0x931e8875;
const INIT_B = 0x8b51f9dd;
const MULT_B = 0x58f38ded;
const MIX_MULT_L = 0xca01f9dd;
const MIX_MULT_R = 0x4973f715;
const XSHIFT = 16;
const POOL_SIZE = 4;

// PCG64 default 128-bit multiplier.
const PCG_MULT = 0x2360ed051fc65da44385df649fccf645n;

const mul32 = (a: number, b: number): number => Math.imul(a, b) >>> 0;

/** Splits a non-negative integer into little-endian 32-bit words (at least one word). */
function toUint32Words(value: bigint): number[] {
  if (value < 0n) throw new RangeError('Seed values must be non-negative');
  const words: number[] = [];
  let rest = value;
  do {
    words.push(Number(rest & MASK32));
    rest >>= 32n;
  } while (rest > 0n);
  return words;
}

function hashmix(value: number, hashConst: { v: number }): number {
  let v = (value ^ hashConst.v) >>> 0;
  hashConst.v = mul32(hashConst.v, MULT_A);
  v = mul32(v, hashConst.v);
  v = (v ^ (v >>> XSHIFT)) >>> 0;
  return v;
}

function mix(x: number, y: number): number {
  let result = (mul32(MIX_MULT_L, x) - mul32(MIX_MULT_R, y)) >>> 0;
  result = (result ^ (result >>> XSHIFT)) >>> 0;
  return result;
}

/** NumPy SeedSequence: entropy plus an optional spawn key, mixed into a 4-word pool. */
export function seedSequenceState(entropy: bigint, spawnKey: readonly number[] = [], nWords64 = 2): bigint[] {
  const entropyWords = toUint32Words(entropy);
  if (spawnKey.length > 0) {
    // NumPy pads the run entropy to the pool size before appending the spawn key.
    while (entropyWords.length < POOL_SIZE) entropyWords.push(0);
    for (const key of spawnKey) entropyWords.push(...toUint32Words(BigInt(key)));
  }
  const pool = new Array<number>(POOL_SIZE).fill(0);
  const hashConst = { v: INIT_A };
  for (let i = 0; i < POOL_SIZE; i += 1) {
    pool[i] = hashmix(entropyWords[i] ?? 0, hashConst);
  }
  for (let src = 0; src < POOL_SIZE; src += 1) {
    for (let dst = 0; dst < POOL_SIZE; dst += 1) {
      if (src !== dst) pool[dst] = mix(pool[dst] ?? 0, hashmix(pool[src] ?? 0, hashConst));
    }
  }
  for (let src = POOL_SIZE; src < entropyWords.length; src += 1) {
    for (let dst = 0; dst < POOL_SIZE; dst += 1) {
      pool[dst] = mix(pool[dst] ?? 0, hashmix(entropyWords[src] ?? 0, hashConst));
    }
  }
  // generate_state(n, uint64): 2n uint32 words, paired little-endian.
  const words32: number[] = [];
  let h = INIT_B;
  for (let i = 0; i < nWords64 * 2; i += 1) {
    let data = (pool[i % POOL_SIZE] ?? 0) ^ h;
    h = mul32(h, MULT_B);
    data = mul32(data >>> 0, h);
    data = (data ^ (data >>> XSHIFT)) >>> 0;
    words32.push(data);
  }
  const out: bigint[] = [];
  for (let i = 0; i < nWords64; i += 1) {
    out.push((BigInt(words32[2 * i + 1] ?? 0) << 32n) | BigInt(words32[2 * i] ?? 0));
  }
  return out;
}

/** A source of uniform doubles in [0, 1). */
export interface Rng {
  random(): number;
  uniform(low: number, high: number): number;
}

/** PCG64 (XSL-RR 128/64), seeded like NumPy's PCG64(SeedSequence(...)). */
export class Pcg64 implements Rng {
  private state: bigint;
  private readonly inc: bigint;

  constructor(entropy: bigint, spawnKey: readonly number[] = []) {
    const [s0, s1, i0, i1] = seedSequenceState(entropy, spawnKey, 4);
    const initState = ((s0 ?? 0n) << 64n) | (s1 ?? 0n);
    const initSeq = ((i0 ?? 0n) << 64n) | (i1 ?? 0n);
    this.inc = ((initSeq << 1n) | 1n) & MASK128;
    this.state = 0n;
    this.step();
    this.state = (this.state + initState) & MASK128;
    this.step();
  }

  private step(): void {
    this.state = (this.state * PCG_MULT + this.inc) & MASK128;
  }

  /** Next raw 64-bit output. */
  nextUint64(): bigint {
    this.step();
    const value = ((this.state >> 64n) ^ this.state) & MASK64;
    const rot = this.state >> 122n;
    return ((value >> rot) | (value << ((64n - rot) & 63n))) & MASK64;
  }

  /** Double in [0, 1) with 53 random bits, as NumPy's Generator.random(). */
  random(): number {
    return Number(this.nextUint64() >> 11n) * (1 / 9007199254740992);
  }

  /** As NumPy's Generator.uniform(low, high): low + (high - low) * random(). */
  uniform(low: number, high: number): number {
    return low + (high - low) * this.random();
  }
}

/** Parses a cohort seed: a non-negative decimal integer string. */
export function parseSeed(seed: string): bigint {
  if (!/^\d+$/.test(seed)) throw new RangeError(`Cohort seed must be a non-negative integer string, got "${seed}"`);
  return BigInt(seed);
}
