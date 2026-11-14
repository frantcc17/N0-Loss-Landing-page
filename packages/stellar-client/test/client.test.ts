import { randomBytes } from 'node:crypto';
import { buildTree } from '@n0loss/merkle';
import { describe, expect, it } from 'vitest';
import { FakeGateway, centsToUnits, decryptSecret, encryptSecret, parseEncryptionKey, testnetConfigFromEnv, unitsToCents } from '../src/index.js';

describe('secrets at rest', () => {
  const key = randomBytes(32);

  it('round-trips a secret and never stores it in clear', () => {
    const secret = 'SBEXAMPLESECRETKEYTHATISNOTREALAAAAAAAAAAAAAAAAAAAAAAAA';
    const blob = encryptSecret(secret, key);
    expect(blob.toString('utf8')).not.toContain(secret);
    expect(decryptSecret(blob, key)).toBe(secret);
    expect(encryptSecret(secret, key).equals(blob)).toBe(false); // random IV
  });

  it('rejects a wrong key, a tampered blob and a bad key setting', () => {
    const blob = encryptSecret('S...', key);
    expect(() => decryptSecret(blob, randomBytes(32))).toThrow();
    const tampered = Buffer.from(blob);
    tampered[tampered.length - 1] = (tampered[tampered.length - 1] ?? 0) ^ 1;
    expect(() => decryptSecret(tampered, key)).toThrow();
    expect(() => parseEncryptionKey(undefined)).toThrow(/not set/);
    expect(() => parseEncryptionKey(Buffer.alloc(16).toString('base64'))).toThrow(/32 bytes/);
    expect(parseEncryptionKey(key.toString('base64')).equals(key)).toBe(true);
  });
});

describe('units and configuration', () => {
  it('converts cents to 7-decimal units and back', () => {
    expect(centsToUnits(100)).toBe(10_000_000n);
    expect(unitsToCents(10_000_099n)).toBe(100);
    expect(() => centsToUnits(-1)).toThrow(RangeError);
    expect(() => centsToUnits(1.5)).toThrow(RangeError);
  });

  it('reads the testnet settings from the environment and names what is missing', () => {
    const env = {
      ISSUER_SECRET: 'S1', ADMIN_SECRET: 'S2', KEEPER_SECRET: 'S3', TREASURY_ADDRESS: 'G1',
      NEUR_CONTRACT_ID: 'C1', LEAGUE_POOL_ID: 'C2', DEMO_VAULT_WASM_HASH: 'ab',
    };
    expect(testnetConfigFromEnv(env)).toMatchObject({ rpcUrl: 'https://soroban-testnet.stellar.org', neurCode: 'nEUR', accountStartingXlm: '5' });
    expect(() => testnetConfigFromEnv({ ...env, KEEPER_SECRET: undefined })).toThrow(/KEEPER_SECRET/);
  });
});

describe('FakeGateway reproduces the contracts', () => {
  const vaultConfig = { poolBps: 3000, treasuryBps: 1000, capAccountUnits: centsToUnits(100_000), capTotalUnits: centsToUnits(75_000_000) };

  async function setup() {
    let now = 1_000;
    const chain = new FakeGateway({ now: () => now });
    const user = chain.newSecret();
    await chain.createAccount(user);
    await chain.trustNeur(user);
    const { contractId: vault } = await chain.deployVault(vaultConfig);
    await chain.mint(chain.keeperAccount, centsToUnits(100));
    await chain.seedDeposit(vault, centsToUnits(100));
    return { chain, user, vault, account: chain.publicKeyOf(user), setNow: (t: number) => { now = t; } };
  }

  it('mints the payroll, deposits, splits a gain 60/30/10 and withdraws', async () => {
    const { chain, user, vault, account } = await setup();
    await chain.mint(account, centsToUnits(10_000));
    await chain.deposit(user, vault, centsToUnits(9_900));
    expect(await chain.vaultTotalAssets(vault)).toBe(centsToUnits(10_000));
    await chain.mint(vault, centsToUnits(100)); // the month's yield
    await chain.reportYield(vault, 101n);
    expect((await chain.epochInfo(101n)).fundedUnits).toBe(centsToUnits(30));
    expect(chain.balanceOf(chain.treasury)).toBe(centsToUnits(10));
    expect(await chain.vaultTotalAssets(vault)).toBe(centsToUnits(10_060));
    await chain.withdraw(user, vault, centsToUnits(1_000));
    expect(chain.balanceOf(account)).toBeGreaterThan(centsToUnits(1_100 - 1));
  });

  it('pays a prize once against a published root, and refuses bad proofs and expired epochs', async () => {
    const { chain, account, setNow } = await setup();
    const other = chain.publicKeyOf(chain.newSecret());
    const tree = buildTree([{ index: 0, account, amount: centsToUnits(500) }, { index: 1, account: other, amount: centsToUnits(300) }]);
    await expect(chain.publishRoot(202n, tree.root.toString('hex'), centsToUnits(800), 2_000)).rejects.toThrow('NotFunded');
    await chain.mint(chain.keeperAccount, centsToUnits(800));
    await chain.fundPool(202n, centsToUnits(800));
    await chain.publishRoot(202n, tree.root.toString('hex'), centsToUnits(800), 2_000);
    const proof = tree.proof(0).map(p => p.toString('hex'));
    await expect(chain.claim(202n, 0, account, centsToUnits(501), proof)).rejects.toThrow('InvalidProof');
    await chain.claim(202n, 0, account, centsToUnits(500), proof);
    expect(chain.balanceOf(account)).toBe(centsToUnits(500));
    await expect(chain.claim(202n, 0, account, centsToUnits(500), proof)).rejects.toThrow('AlreadyClaimed');
    setNow(3_000);
    await expect(chain.claim(202n, 1, other, centsToUnits(300), tree.proof(1).map(p => p.toString('hex')))).rejects.toThrow('Expired');
  });

  it('reports each hash before returning and can fail on purpose', async () => {
    const { chain, account } = await setup();
    const seen: string[] = [];
    const hash = await chain.mint(account, 1n, h => { seen.push(h); });
    expect(seen).toEqual([hash]);
    expect(await chain.txState(hash)).toBe('success');
    expect(await chain.txState('00')).toBe('missing');
    chain.failNext.push('mint');
    await expect(chain.mint(account, 1n)).rejects.toThrow('simulated network failure');
    await expect(chain.mint(chain.publicKeyOf(chain.newSecret()), 1n)).rejects.toThrow('does not trust');
  });
});
