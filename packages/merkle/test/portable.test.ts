// The browser version must encode and hash exactly like the SDK-based one (and so, like LeaguePool).
import { StrKey } from '@stellar/stellar-base';
import { describe, expect, it } from 'vitest';
import { buildTree, leafXdr } from '../src/index.js';
import { decodeAddress, portableLeafXdr, portableRoot, toHex } from '../src/portable.js';
import { FIXTURE_LEAVES } from './rust-fixture.js';

describe('portable Merkle (browser)', () => {
  it('encodes every fixture leaf byte for byte like @stellar/stellar-base', () => {
    for (const leaf of FIXTURE_LEAVES) expect(toHex(portableLeafXdr(leaf))).toBe(leafXdr(leaf).toString('hex'));
  });

  it('computes the same root as buildTree for 1 to 9 leaves', async () => {
    for (let n = 1; n <= 9; n += 1) {
      const leaves = FIXTURE_LEAVES.concat(FIXTURE_LEAVES.map((l, i) => ({ ...l, index: i + FIXTURE_LEAVES.length }))).slice(0, n);
      expect(toHex(await portableRoot(leaves))).toBe(buildTree(leaves).root.toString('hex'));
    }
  });

  it('decodes addresses and rejects bad checksums and types', () => {
    const g = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 7));
    expect(decodeAddress(g)).toEqual({ type: 'account', key: new Uint8Array(32).fill(7) });
    const c = StrKey.encodeContract(Buffer.alloc(32, 9));
    expect(decodeAddress(c).type).toBe('contract');
    const broken = g.slice(0, -1) + (g.endsWith('A') ? 'B' : 'A');
    expect(() => decodeAddress(broken)).toThrow();
    expect(() => decodeAddress(StrKey.encodeEd25519SecretSeed(Buffer.alloc(32, 1)))).toThrow('Unsupported');
    expect(() => decodeAddress('G0')).toThrow();
    expect(() => portableLeafXdr({ index: 0, account: g, amount: 0n })).toThrow(RangeError);
  });
});
