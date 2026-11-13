import { join } from 'node:path';
import { Keypair } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import { README_END, README_START, isInside, parseEnvFile, publicEnvFile, readmeWithAddresses, resolveKeys, secretsFile, type Deployment } from '../src/deploy.js';

const at = new Date('2026-11-13T12:00:00Z');
const keypairs = { admin: Keypair.random(), keeper: Keypair.random(), issuer: Keypair.random(), treasury: Keypair.random() };
const deployment: Deployment = {
  network: 'testnet',
  neurAsset: `nEUR:${keypairs.issuer.publicKey()}`,
  neurContractId: 'CNEUR',
  leaguePoolId: 'CPOOL',
  demoVaultWasmHash: 'ab'.repeat(32),
  addresses: { admin: keypairs.admin.publicKey(), keeper: keypairs.keeper.publicKey(), issuer: keypairs.issuer.publicKey(), treasury: keypairs.treasury.publicKey() },
};

describe('keys', () => {
  it('creates keys only for the roles that have none', () => {
    const { keys, created } = resolveKeys({ ADMIN_SECRET: keypairs.admin.secret() }, new Map([['KEEPER_SECRET', keypairs.keeper.secret()]]));
    expect(keys.admin.publicKey()).toBe(keypairs.admin.publicKey());
    expect(keys.keeper.publicKey()).toBe(keypairs.keeper.publicKey());
    expect(created).toEqual(['issuer', 'treasury']);
  });

  it('prefers the environment over the secrets file and rejects invalid secrets', () => {
    const stored = new Map([['ADMIN_SECRET', Keypair.random().secret()]]);
    expect(resolveKeys({ ADMIN_SECRET: keypairs.admin.secret() }, stored).keys.admin.publicKey()).toBe(keypairs.admin.publicKey());
    expect(() => resolveKeys({ ADMIN_SECRET: 'SNOTAKEY' }, new Map())).toThrow(/ADMIN_SECRET/);
  });

  it('round-trips the secrets file', () => {
    const parsed = parseEnvFile(secretsFile(keypairs));
    expect(resolveKeys({}, parsed).created).toEqual([]);
    expect(parsed.get('TREASURY_SECRET')).toBe(keypairs.treasury.secret());
    expect(() => parseEnvFile('no equals sign')).toThrow();
  });

  it('knows when a path is inside the repository', () => {
    const root = join('/', 'repo');
    expect(isInside(root, join(root, 'contracts', '.env'))).toBe(true);
    expect(isInside(root, root)).toBe(true);
    expect(isInside(root, join('/', 'home', 'me', '.n0loss', 'testnet.env'))).toBe(false);
    expect(isInside(root, join('/', 'repo-other', 'x'))).toBe(false);
  });
});

describe('public outputs', () => {
  it('the public env file holds no secret', () => {
    const text = publicEnvFile(deployment, at);
    for (const kp of Object.values(keypairs)) {
      expect(text).not.toContain(kp.secret());
      expect(text).toContain(kp.publicKey());
    }
    expect(parseEnvFile(text).get('LEAGUE_POOL_ID')).toBe('CPOOL');
  });

  it('replaces only the address table in the README', () => {
    const readme = `# Title\n\nBefore\n${README_START}\nold table\n${README_END}\nAfter\n`;
    const updated = readmeWithAddresses(readme, deployment, at);
    expect(updated).toContain('| LeaguePool | [`CPOOL`](https://stellar.expert/explorer/testnet/contract/CPOOL) |');
    expect(updated).not.toContain('old table');
    expect(updated.startsWith('# Title\n\nBefore\n')).toBe(true);
    expect(updated.endsWith(`${README_END}\nAfter\n`)).toBe(true);
    expect(readmeWithAddresses(updated, deployment, at)).toBe(updated);
    expect(() => readmeWithAddresses('# no markers', deployment, at)).toThrow();
  });
});
