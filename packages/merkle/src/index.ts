// Merkle tree and proofs for LeaguePool prizes (SPEC.md, "Hoja y árbol"), encoded
// exactly like the contract: a leaf is the SHA-256 of the XDR of the contract type
// `Leaf { index: u32, account: Address, amount: i128 }`, which Soroban serialises as
// an ScMap with symbol keys in sorted order (account, amount, index). Parents hash the
// sorted pair, as OpenZeppelin's `Verifier::<Sha256>::verify` does.
import { createHash } from 'node:crypto';
import { Address, nativeToScVal, xdr } from '@stellar/stellar-base';

/** One prize. `amount` is in on-chain units (7 decimals). */
export interface PrizeLeaf {
  readonly index: number;
  readonly account: string;
  readonly amount: bigint;
}

export interface MerkleTree {
  readonly root: Buffer;
  readonly leaves: readonly Buffer[];
  /** Sibling hashes from the leaf up to the root, for the leaf with this index. */
  proof(index: number): Buffer[];
}

const U32_MAX = 0xffff_ffff;
const I128_MAX = (1n << 127n) - 1n;

function sha256(data: Buffer): Buffer {
  return createHash('sha256').update(data).digest();
}

/** XDR of the leaf as the contract's `leaf.to_xdr(e)` produces it. */
export function leafXdr(leaf: PrizeLeaf): Buffer {
  if (!Number.isInteger(leaf.index) || leaf.index < 0 || leaf.index > U32_MAX) {
    throw new RangeError(`Invalid leaf index: ${String(leaf.index)}`);
  }
  if (leaf.amount <= 0n || leaf.amount > I128_MAX) {
    throw new RangeError(`Invalid leaf amount: ${leaf.amount.toString()}`);
  }
  const entry = (key: string, val: xdr.ScVal): xdr.ScMapEntry => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val });
  return xdr.ScVal.scvMap([
    entry('account', new Address(leaf.account).toScVal()),
    entry('amount', nativeToScVal(leaf.amount, { type: 'i128' })),
    entry('index', xdr.ScVal.scvU32(leaf.index)),
  ]).toXDR();
}

export function leafHash(leaf: PrizeLeaf): Buffer {
  return sha256(leafXdr(leaf));
}

/** SHA-256 of the pair in ascending byte order (OpenZeppelin's commutative hash). */
export function hashPair(a: Buffer, b: Buffer): Buffer {
  return Buffer.compare(a, b) <= 0 ? sha256(Buffer.concat([a, b])) : sha256(Buffer.concat([b, a]));
}

/** Rebuilds the root from a leaf hash and its proof, as the contract does. */
export function verifyProof(proof: readonly Buffer[], root: Buffer, leaf: Buffer): boolean {
  return proof.reduce((node, sibling) => hashPair(node, sibling), leaf).equals(root);
}

/**
 * Builds the tree. Leaf `i` must have `index === i` (the contract marks claims by index).
 * A node without a sibling moves up unchanged.
 */
export function buildTree(prizes: readonly PrizeLeaf[]): MerkleTree {
  if (prizes.length === 0) throw new RangeError('A Merkle tree needs at least one leaf');
  prizes.forEach((prize, position) => {
    if (prize.index !== position) throw new RangeError(`Leaf at position ${String(position)} has index ${String(prize.index)}`);
  });
  const levels: Buffer[][] = [prizes.map(leafHash)];
  for (let level = levels[0] ?? []; level.length > 1; ) {
    const parents: Buffer[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i] as Buffer;
      const right = level[i + 1];
      parents.push(right === undefined ? left : hashPair(left, right));
    }
    levels.push(parents);
    level = parents;
  }
  const leaves = levels[0] ?? [];
  const root = levels[levels.length - 1]?.[0] as Buffer;
  return {
    root,
    leaves,
    proof(index: number): Buffer[] {
      if (!Number.isInteger(index) || index < 0 || index >= leaves.length) throw new RangeError(`No leaf with index ${String(index)}`);
      const proof: Buffer[] = [];
      let position = index;
      for (const level of levels.slice(0, -1)) {
        const sibling = level[position ^ 1];
        if (sibling !== undefined) proof.push(sibling);
        position >>= 1;
      }
      return proof;
    },
  };
}
