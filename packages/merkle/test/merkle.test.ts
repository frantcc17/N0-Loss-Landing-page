import { createHash } from 'node:crypto';
import { StrKey, xdr } from '@stellar/stellar-base';
import { describe, expect, it } from 'vitest';
import { buildTree, hashPair, leafHash, leafXdr, verifyProof, type PrizeLeaf } from '../src/index.js';

const G = (seed: number): string => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, seed));
const leaves = (n: number): PrizeLeaf[] => Array.from({ length: n }, (_, i) => ({ index: i, account: G(i + 1), amount: BigInt(i + 1) * 1_000_000n }));

describe('leaf encoding', () => {
  it('is an ScMap with the contract struct fields in sorted key order', () => {
    const value = xdr.ScVal.fromXDR(leafXdr({ index: 7, account: G(9), amount: 5n }));
    const map = value.map() ?? [];
    expect(map.map(e => e.key().sym().toString())).toEqual(['account', 'amount', 'index']);
    expect(map[2]?.val().u32()).toBe(7);
  });

  it('hashes the XDR with SHA-256', () => {
    const leaf = { index: 0, account: G(1), amount: 10n };
    expect(leafHash(leaf)).toEqual(createHash('sha256').update(leafXdr(leaf)).digest());
  });

  it('changes with any field', () => {
    const base = { index: 0, account: G(1), amount: 10n };
    const hashes = [base, { ...base, index: 1 }, { ...base, account: G(2) }, { ...base, amount: 11n }].map(l => leafHash(l).toString('hex'));
    expect(new Set(hashes).size).toBe(4);
  });

  it('rejects invalid indices and amounts', () => {
    expect(() => leafXdr({ index: -1, account: G(1), amount: 1n })).toThrow(RangeError);
    expect(() => leafXdr({ index: 2 ** 32, account: G(1), amount: 1n })).toThrow(RangeError);
    expect(() => leafXdr({ index: 0, account: G(1), amount: 0n })).toThrow(RangeError);
    expect(() => leafXdr({ index: 0, account: G(1), amount: 1n << 127n })).toThrow(RangeError);
    expect(() => leafXdr({ index: 0, account: 'not-an-address', amount: 1n })).toThrow();
  });
});

describe('tree', () => {
  it('hashes pairs commutatively', () => {
    const [a, b] = [Buffer.alloc(32, 1), Buffer.alloc(32, 2)];
    expect(hashPair(a, b)).toEqual(hashPair(b, a));
    expect(hashPair(a, b)).toEqual(createHash('sha256').update(Buffer.concat([a, b])).digest());
  });

  it('with one leaf, the root is the leaf and the proof is empty', () => {
    const tree = buildTree(leaves(1));
    expect(tree.root).toEqual(tree.leaves[0]);
    expect(tree.proof(0)).toEqual([]);
  });

  it.each([2, 3, 5, 8, 13, 100])('every proof verifies with %i leaves', n => {
    const tree = buildTree(leaves(n));
    for (let i = 0; i < n; i++) {
      expect(verifyProof(tree.proof(i), tree.root, tree.leaves[i] as Buffer)).toBe(true);
      expect(tree.proof(i).length).toBeLessThanOrEqual(Math.ceil(Math.log2(n)));
    }
  });

  it('a proof does not verify a tampered leaf or another root', () => {
    const tree = buildTree(leaves(6));
    const tampered = leafHash({ index: 2, account: G(3), amount: 3_000_001n });
    expect(verifyProof(tree.proof(2), tree.root, tampered)).toBe(false);
    expect(verifyProof(tree.proof(2), buildTree(leaves(7)).root, tree.leaves[2] as Buffer)).toBe(false);
  });

  it('rejects empty trees, out-of-order indices and unknown proofs', () => {
    expect(() => buildTree([])).toThrow(RangeError);
    expect(() => buildTree([{ index: 1, account: G(1), amount: 1n }])).toThrow(RangeError);
    expect(() => buildTree(leaves(3)).proof(3)).toThrow(RangeError);
  });
});
