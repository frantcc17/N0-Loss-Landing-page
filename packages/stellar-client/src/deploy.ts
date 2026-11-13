// Testnet deployment of the demo contracts (SPEC.md, "Despliegue en testnet"), the Node
// equivalent of contracts/deploy.sh. Pure helpers live here so they can be tested; the
// network steps are in deploy-testnet.ts.
//
// Keys: read from the environment (ADMIN_SECRET, KEEPER_SECRET, ISSUER_SECRET,
// TREASURY_SECRET) or from a secrets file outside the repository, created on first run.
// Only public addresses and hashes are written inside the repository (contracts/.env.testnet).
import { isAbsolute, relative, resolve } from 'node:path';
import { Keypair, StrKey } from '@stellar/stellar-sdk';

export const TESTNET_RPC_URL = 'https://soroban-testnet.stellar.org';
export const TESTNET_FRIENDBOT_URL = 'https://friendbot.stellar.org';
/** nEUR: classic testnet asset, 7 decimals (SPEC.md, "nEUR"). */
export const NEUR_CODE = 'nEUR';

export const ROLES = ['admin', 'keeper', 'issuer', 'treasury'] as const;
export type Role = (typeof ROLES)[number];
export type RoleKeys = Record<Role, Keypair>;

export function secretVariable(role: Role): string {
  return `${role.toUpperCase()}_SECRET`;
}

/** Parses KEY=VALUE lines, ignoring blanks and comments. */
export function parseEnvFile(text: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) throw new Error(`Invalid line in env file: ${line.slice(0, 40)}`);
    values.set(line.slice(0, eq).trim(), line.slice(eq + 1).trim());
  }
  return values;
}

/**
 * Keys for every role: from `env` first, then from `stored` (the secrets file), otherwise new.
 * `created` lists the roles whose keys are new and must be saved.
 */
export function resolveKeys(env: Readonly<Record<string, string | undefined>>, stored: ReadonlyMap<string, string>): { keys: RoleKeys; created: Role[] } {
  const created: Role[] = [];
  const pick = (role: Role): Keypair => {
    const name = secretVariable(role);
    const secret = env[name] ?? stored.get(name);
    if (secret === undefined || secret === '') {
      created.push(role);
      return Keypair.random();
    }
    if (!StrKey.isValidEd25519SecretSeed(secret)) throw new Error(`${name} is not a valid Stellar secret key`);
    return Keypair.fromSecret(secret);
  };
  const keys = { admin: pick('admin'), keeper: pick('keeper'), issuer: pick('issuer'), treasury: pick('treasury') };
  return { keys, created };
}

export function secretsFile(keys: RoleKeys): string {
  return [
    '# N0Loss demo, Stellar TESTNET keys. Never commit this file or copy it into the repository.',
    '# Admin and keeper keys go only to the keeper environment (SPEC.md, "Seguridad").',
    ...ROLES.map(role => `${secretVariable(role)}=${keys[role].secret()}`),
    '',
  ].join('\n');
}

/** True when `path` is inside `root` (or is `root`). */
export function isInside(root: string, path: string): boolean {
  const rel = relative(resolve(root), resolve(path));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

export interface Deployment {
  readonly network: 'testnet';
  readonly neurAsset: string;
  readonly neurContractId: string;
  readonly leaguePoolId: string;
  readonly demoVaultWasmHash: string;
  readonly addresses: Record<Role, string>;
}

/** Public values only: safe to keep in the (git-ignored) contracts/.env.testnet. */
export function publicEnvFile(d: Deployment, at: Date): string {
  return [
    `# Written by packages/stellar-client deploy:testnet on ${at.toISOString()}. Public data only.`,
    `STELLAR_NETWORK=${d.network}`,
    `NEUR_ASSET=${d.neurAsset}`,
    `NEUR_CONTRACT_ID=${d.neurContractId}`,
    `LEAGUE_POOL_ID=${d.leaguePoolId}`,
    `DEMO_VAULT_WASM_HASH=${d.demoVaultWasmHash}`,
    ...ROLES.map(role => `${role.toUpperCase()}_ADDRESS=${d.addresses[role]}`),
    '',
  ].join('\n');
}

export const README_START = '<!-- testnet-addresses:start -->';
export const README_END = '<!-- testnet-addresses:end -->';

/** Replaces the address table between the markers in contracts/README.md. */
export function readmeWithAddresses(readme: string, d: Deployment, at: Date): string {
  const start = readme.indexOf(README_START);
  const end = readme.indexOf(README_END);
  if (start < 0 || end < start) throw new Error('contracts/README.md has no testnet address markers');
  const link = (id: string): string => `[\`${id}\`](https://stellar.expert/explorer/testnet/contract/${id})`;
  const account = (id: string): string => `[\`${id}\`](https://stellar.expert/explorer/testnet/account/${id})`;
  const table = [
    README_START,
    `Desplegado el ${at.toISOString().slice(0, 10)}.`,
    '',
    '| | Dirección |',
    '| --- | --- |',
    `| nEUR (contrato de activo, \`${d.neurAsset.split(':')[0] ?? ''}\`) | ${link(d.neurContractId)} |`,
    `| LeaguePool | ${link(d.leaguePoolId)} |`,
    `| Hash del wasm de DemoVault | \`${d.demoVaultWasmHash}\` |`,
    `| Emisor de nEUR | ${account(d.addresses.issuer)} |`,
    `| Tesorería | ${account(d.addresses.treasury)} |`,
    `| Admin | ${account(d.addresses.admin)} |`,
    `| Keeper | ${account(d.addresses.keeper)} |`,
  ].join('\n');
  return readme.slice(0, start) + table + '\n' + readme.slice(end);
}
