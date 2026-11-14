// The same leaf encoding and tree as index.ts, with no Node or SDK dependency, for the public
// verification page: the browser recomputes the root with WebCrypto. test/portable.test.ts
// checks it byte for byte against the @stellar/stellar-base encoding used by the keeper.

export type Sha256 = (data: Uint8Array) => Promise<Uint8Array>;

/** WebCrypto SHA-256 (browsers and Node 20). */
export const webSha256: Sha256 = async data => new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', data));

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const VERSION_ACCOUNT = 6 << 3; // "G..."
const VERSION_CONTRACT = 2 << 3; // "C..."

function crc16xmodem(bytes: Uint8Array): number {
  let crc = 0;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i += 1) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

/** Decodes a G... or C... address: its type and its 32 bytes, checking the checksum. */
export function decodeAddress(strkey: string): { type: 'account' | 'contract'; key: Uint8Array } {
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of strkey) {
    const v = BASE32.indexOf(ch);
    if (v < 0) throw new Error('Invalid address');
    value = (value << 5) | v;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >> bits) & 0xff);
    }
  }
  const raw = Uint8Array.from(out);
  if (raw.length !== 35) throw new Error('Invalid address');
  const payload = raw.subarray(0, 33);
  const checksum = (raw[33] ?? 0) | ((raw[34] ?? 0) << 8);
  if (crc16xmodem(payload) !== checksum) throw new Error('Invalid address checksum');
  const version = payload[0];
  if (version !== VERSION_ACCOUNT && version !== VERSION_CONTRACT) throw new Error('Unsupported address');
  return { type: version === VERSION_ACCOUNT ? 'account' : 'contract', key: payload.slice(1) };
}

class XdrWriter {
  private readonly parts: number[] = [];
  u32(n: number): this {
    this.parts.push((n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
    return this;
  }
  u64(n: bigint): this {
    for (let shift = 56n; shift >= 0n; shift -= 8n) this.parts.push(Number((n >> shift) & 0xffn));
    return this;
  }
  bytes(b: Uint8Array): this {
    this.parts.push(...b);
    return this;
  }
  string(s: string): this {
    const b = new TextEncoder().encode(s);
    this.u32(b.length).bytes(b);
    for (let i = b.length; i % 4 !== 0; i += 1) this.parts.push(0);
    return this;
  }
  done(): Uint8Array {
    return Uint8Array.from(this.parts);
  }
}

// ScVal discriminants of the Stellar XDR.
const SCV_U32 = 3;
const SCV_I128 = 10;
const SCV_SYMBOL = 15;
const SCV_MAP = 17;
const SCV_ADDRESS = 18;

/** XDR of `Leaf { index: u32, account: Address, amount: i128 }`: an ScMap with sorted symbol keys. */
export function portableLeafXdr(leaf: { index: number; account: string; amount: bigint }): Uint8Array {
  if (!Number.isInteger(leaf.index) || leaf.index < 0 || leaf.index > 0xffffffff) throw new RangeError('Invalid leaf index');
  if (leaf.amount <= 0n || leaf.amount >= 1n << 127n) throw new RangeError('Invalid leaf amount');
  const { type, key } = decodeAddress(leaf.account);
  const w = new XdrWriter().u32(SCV_MAP).u32(1).u32(3);
  w.u32(SCV_SYMBOL).string('account').u32(SCV_ADDRESS);
  if (type === 'account') w.u32(0).u32(0).bytes(key); // ScAddress account → PublicKey ed25519
  else w.u32(1).bytes(key); // ScAddress contract → Hash
  w.u32(SCV_SYMBOL).string('amount').u32(SCV_I128).u64(leaf.amount >> 64n).u64(leaf.amount & ((1n << 64n) - 1n));
  w.u32(SCV_SYMBOL).string('index').u32(SCV_U32).u32(leaf.index);
  return w.done();
}

const compare = (a: Uint8Array, b: Uint8Array): number => {
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) if (a[i] !== b[i]) return (a[i] ?? 0) - (b[i] ?? 0);
  return a.length - b.length;
};

export async function portableHashPair(a: Uint8Array, b: Uint8Array, sha256: Sha256 = webSha256): Promise<Uint8Array> {
  const [lo, hi] = compare(a, b) <= 0 ? [a, b] : [b, a];
  const joined = new Uint8Array(64);
  joined.set(lo);
  joined.set(hi, 32);
  return sha256(joined);
}

/** The root of the leaves, in index order, as buildTree in index.ts builds it. */
export async function portableRoot(leaves: readonly { index: number; account: string; amount: bigint }[], sha256: Sha256 = webSha256): Promise<Uint8Array> {
  if (leaves.length === 0) throw new RangeError('A Merkle tree needs at least one leaf');
  let level = await Promise.all([...leaves].sort((x, y) => x.index - y.index).map(l => sha256(portableLeafXdr(l))));
  while (level.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i] as Uint8Array;
      const right = level[i + 1];
      next.push(right === undefined ? left : await portableHashPair(left, right, sha256));
    }
    level = next;
  }
  return level[0] as Uint8Array;
}

export const toHex = (b: Uint8Array): string => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
