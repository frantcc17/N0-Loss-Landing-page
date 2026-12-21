// Public verification page: recomputes the root in the browser and compares it with the published one.
import { createHash } from 'node:crypto';
import { StrKey } from '@stellar/stellar-base';
import { buildTree } from '@n0loss/merkle';
import { describe, expect, it } from 'vitest';
import { checkRoot, mountVerify } from '../src/verify.js';
import type { VerificationData } from '../src/verify.js';

// jsdom has no WebCrypto digest: the same SHA-256 from Node.
const sha256 = async (d: Uint8Array): Promise<Uint8Array> => new Uint8Array(createHash('sha256').update(d).digest());
const account = (n: number): string => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n));
const leaves = [
  { index: 0, account: account(1), amountCents: 1234, claimTx: 'aa'.repeat(32) },
  { index: 1, account: account(2), amountCents: 500, claimTx: null },
  { index: 2, account: StrKey.encodeContract(Buffer.alloc(32, 3)), amountCents: 77, claimTx: null },
];
const root = buildTree(leaves.map(l => ({ index: l.index, account: l.account, amount: BigInt(l.amountCents) * 100_000n }))).root.toString('hex');
const data = (over: Partial<VerificationData> = {}): VerificationData => ({
  cohort: { seq: 3, startDate: '2026-11-16', paramsVersion: 'v2', seedSha256: 'ff'.repeat(32), seed: null },
  day: 4,
  pool: { totalCents: 90_000, distributedCents: 89_000, epoch: 304, merkleRoot: root, publishTx: 'bb'.repeat(32) },
  leaves,
  results: [
    { alias: 'Ahorrador/a-0001', simulated: false, complied: true, points: { total: 81.7 }, rank: 1, prizeCents: 1234 },
    { alias: 'Ahorrador/a-0002', simulated: true, complied: true, points: { total: 70 }, rank: 2, prizeCents: 0 },
  ],
  ...over,
});

describe('verification page', () => {
  it('matches the root published for the real leaves', async () => {
    expect(await checkRoot(data(), sha256)).toEqual({ kind: 'match', computed: root, published: root });
  });

  it('detects a changed amount and a day without real prizes', async () => {
    const tampered = data({ leaves: leaves.map((l, i) => (i === 1 ? { ...l, amountCents: 501 } : l)) });
    expect((await checkRoot(tampered, sha256)).kind).toBe('mismatch');
    expect((await checkRoot(data({ leaves: [] }), sha256)).kind).toBe('no_leaves');
  });

  it('renders the check, the leaves with explorer links and the seed hash', async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ ok: true, ...data() }), { status: 200 })) as typeof fetch;
    const el = document.createElement('div');
    await mountVerify(el, '/api', '?cohorte=3&dia=4', sha256);
    expect(el.querySelector('[data-check="match"]')).not.toBeNull();
    expect(el.querySelectorAll('.leaves tbody tr')).toHaveLength(3);
    expect(el.querySelector('a[href*="/tx/bbbb"]')).not.toBeNull();
    expect(el.textContent).toContain('La semilla se publica cuando termina la liga');
    expect(el.querySelector('.results summary')?.textContent).toBe('Clasificación del mes (2 participantes, anonimizada)');
    const rows = [...el.querySelectorAll('.results tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent));
    expect(rows).toEqual([['1', 'Ahorrador/a-0001', 'Real', '81,7', '12,34 nEUR'], ['2', 'Ahorrador/a-0002', 'Simulado', '70', '—']]);
  });

  it('shows the form alone without a day, and the error of a day not closed', async () => {
    const empty = document.createElement('div');
    await mountVerify(empty, '/api', '', sha256);
    expect(empty.querySelector('form')).not.toBeNull();
    expect(empty.querySelector('[data-check]')).toBeNull();
    globalThis.fetch = (async () => new Response(JSON.stringify({ ok: false, message: 'Ese día todavía no se ha cerrado.' }), { status: 404 })) as typeof fetch;
    const missing = document.createElement('div');
    await mountVerify(missing, '/api', '?cohorte=3&dia=30', sha256);
    expect(missing.textContent).toContain('Ese día todavía no se ha cerrado.');
  });

  it('shows a quarter close of params v3: aspirants, slots, rung and turn', async () => {
    const quarterly = data({
      cohort: { seq: 4, startDate: '2026-12-22', paramsVersion: 'v3', seedSha256: 'ff'.repeat(32), seed: null },
      day: 6,
      pool: { totalCents: 150_000, distributedCents: 149_900, epoch: 406, merkleRoot: root, publishTx: 'bb'.repeat(32), quarter: { quarter: 2, close: true, aspirants: 610, baseSlots: 270, extraSlots: 94, winners: 364 } },
      results: [
        { alias: 'Ahorrador/a-0001', simulated: false, complied: true, points: { total: 0 }, rank: 1, prizeCents: 1234, quarter: { rung: 2, aspirant: true, quartersWithoutPrize: 1, close: true } },
        { alias: 'Ahorrador/a-0002', simulated: true, complied: false, points: { total: 0 }, rank: null, prizeCents: 0, quarter: { rung: 0, aspirant: false, quartersWithoutPrize: 2, close: true } },
      ],
    });
    globalThis.fetch = (async () => new Response(JSON.stringify({ ok: true, ...quarterly }), { status: 200 })) as typeof fetch;
    const el = document.createElement('div');
    await mountVerify(el, '/api', '?cohorte=4&dia=6', sha256);
    expect(el.querySelector('[data-check="match"]')).not.toBeNull();
    expect(el.textContent).toContain('610 aspirantes; 364 premiados (270 plazas de la liga y 94 del patrocinador)');
    expect(el.querySelector('.results summary')?.textContent).toBe('Reparto del trimestre (2 participantes, anonimizada)');
    const rows = [...el.querySelectorAll('.results tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent));
    expect(rows).toEqual([['1', 'Ahorrador/a-0001', 'Real', '2', '1', 'Sí', '12,34 nEUR'], ['—', 'Ahorrador/a-0002', 'Simulado', '—', '2', 'No', '—']]);

    const closePool = { totalCents: 150_000, distributedCents: 0, epoch: 405, merkleRoot: null, publishTx: null };
    const middle = data({ pool: { ...closePool, quarter: { quarter: 2, close: false, aspirants: 0, baseSlots: 0, extraSlots: 0, winners: 0 } }, leaves: [] });
    globalThis.fetch = (async () => new Response(JSON.stringify({ ok: true, ...middle }), { status: 200 })) as typeof fetch;
    const mid = document.createElement('div');
    await mountVerify(mid, '/api', '?cohorte=4&dia=5', sha256);
    expect(mid.textContent).toContain('la bolsa se reparte al cerrar el trimestre');
  });
});
