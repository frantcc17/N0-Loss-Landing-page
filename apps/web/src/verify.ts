// Public verification page (/reto/verificar?cohorte=N&dia=D, SPEC.md phase 6): fetches the
// anonymised data of a closed day and recomputes, in the browser, the Merkle root of the real
// prizes, to compare it with the one published in LeaguePool on Stellar testnet.

import { portableRoot, toHex } from '@n0loss/merkle/portable';
import type { Sha256 } from '@n0loss/merkle/portable';
import { h, nEUR, num } from './dom.js';
import { MONEY_HEADER } from './texts.js';

const UNITS_PER_CENT = 100_000n;
const EXPLORER = 'https://stellar.expert/explorer/testnet';

export interface VerificationData {
  cohort: { seq: number; startDate: string; paramsVersion: string; seedSha256: string; seed: string | null };
  day: number;
  pool: {
    totalCents: number; distributedCents: number; epoch: number | null; merkleRoot: string | null; publishTx: string | null;
    /** params v3: the quarter's slots, decided on its last close. */
    quarter?: { quarter: number; close: boolean; aspirants: number; baseSlots: number; extraSlots: number; winners: number } | null;
  } | null;
  leaves: { index: number; account: string; amountCents: number; claimTx: string | null }[];
  results: {
    alias: string; simulated: boolean; complied: boolean; points: { total: number }; rank: number | null; prizeCents: number;
    /** params v3. */
    quarter?: { rung: number; aspirant: boolean; quartersWithoutPrize: number; close: boolean } | null;
  }[];
}

export type Check = { kind: 'match' | 'mismatch'; computed: string; published: string } | { kind: 'no_leaves' };

/** Recomputes the root of the leaves and compares it with the published one. */
export async function checkRoot(data: VerificationData, sha256?: Sha256): Promise<Check> {
  if (data.leaves.length === 0 || !data.pool?.merkleRoot) return { kind: 'no_leaves' };
  const leaves = data.leaves.map(l => ({ index: l.index, account: l.account, amount: BigInt(l.amountCents) * UNITS_PER_CENT }));
  const computed = toHex(await portableRoot(leaves, sha256));
  return { kind: computed === data.pool.merkleRoot ? 'match' : 'mismatch', computed, published: data.pool.merkleRoot };
}

const short = (s: string): string => (s.length > 14 ? `${s.slice(0, 6)}…${s.slice(-6)}` : s);
const link = (href: string, text: string): HTMLAnchorElement => h('a', { href, target: '_blank', rel: 'noopener' }, text);

function form(cohort: string, day: string): HTMLElement {
  return h('form', { class: 'card verify-form', method: 'get' },
    h('label', { class: 'field' }, 'Número de liga (cohorte)', h('input', { type: 'number', name: 'cohorte', min: 1, value: cohort, required: true })),
    h('label', { class: 'field' }, 'Día cerrado', h('input', { type: 'number', name: 'dia', min: 1, max: 30, value: day, required: true })),
    h('button', { type: 'submit', class: 'btn btn-primary' }, 'Verificar'),
  );
}

export async function mountVerify(root: HTMLElement, base = '/api', search = location.search, sha256?: Sha256): Promise<void> {
  const q = new URLSearchParams(search);
  const cohort = q.get('cohorte') ?? '';
  const day = q.get('dia') ?? '';
  const page = (...content: (Node | null)[]): HTMLElement => h('main', { class: 'reto', 'data-screen': 'verify' },
    h('p', { class: 'money-header', role: 'note' }, MONEY_HEADER),
    h('h1', {}, 'Verifica un cierre'),
    h('p', {}, 'Cada noche, los premios de cada liga se publican en Stellar testnet como una raíz de Merkle. Esta página la vuelve a calcular en tu navegador con los datos públicos del cierre: si coincide, nadie ha cambiado los premios.'),
    form(cohort, day),
    ...content.filter((c): c is Node => c !== null),
  );
  if (!/^\d+$/.test(cohort) || !/^\d+$/.test(day)) {
    root.replaceChildren(page());
    return;
  }
  let data: VerificationData;
  try {
    const res = await fetch(`${base}/verify/${cohort}/${day}`);
    const json = (await res.json()) as VerificationData & { ok?: boolean; message?: string };
    if (!res.ok || json.ok === false) throw new Error(json.message ?? 'No se ha podido cargar ese cierre.');
    data = json;
  } catch (err) {
    root.replaceChildren(page(h('p', { class: 'notice notice-error', role: 'status' }, err instanceof Error ? err.message : 'No se ha podido cargar ese cierre.')));
    return;
  }
  const check = await checkRoot(data, sha256);
  const status = check.kind === 'match'
    ? h('p', { class: 'notice', role: 'status', 'data-check': 'match' }, '✓ La raíz calculada en tu navegador coincide con la publicada.')
    : check.kind === 'mismatch'
      ? h('p', { class: 'notice notice-error', role: 'status', 'data-check': 'mismatch' }, '✗ La raíz calculada no coincide con la publicada.')
      : data.pool?.quarter && !data.pool.quarter.close
        ? h('p', { class: 'notice', role: 'status', 'data-check': 'no_leaves' }, 'Ese día no se reparte nada: la bolsa se reparte al cerrar el trimestre.')
        : h('p', { class: 'notice', role: 'status', 'data-check': 'no_leaves' }, 'Ese día no hubo premios para participantes reales: no se publicó raíz.');
  const p = data.pool;
  const quarterly = Boolean(p?.quarter);
  root.replaceChildren(page(
    status,
    h('section', { class: 'card' },
      h('h2', {}, `Liga ${String(data.cohort.seq)} · día ${String(data.day)}`),
      h('dl', { class: 'figures' },
        h('dt', {}, 'Época en LeaguePool'), h('dd', {}, p?.epoch ?? '—'),
        h('dt', {}, quarterly ? 'Bolsa del trimestre' : 'Bolsa del mes'), h('dd', {}, p ? nEUR(p.totalCents) : '—'),
        p?.quarter?.close ? h('dt', {}, 'Aspirantes y premiados') : null,
        p?.quarter?.close ? h('dd', {}, `${num(p.quarter.aspirants, 0)} aspirantes; ${num(p.quarter.winners, 0)} premiados (${num(p.quarter.baseSlots, 0)} plazas de la liga y ${num(p.quarter.extraSlots, 0)} del patrocinador)`) : null,
        h('dt', {}, 'Premios reales en la raíz'), h('dd', {}, nEUR(data.leaves.reduce((s, l) => s + l.amountCents, 0))),
      ),
      check.kind !== 'no_leaves' ? h('p', { class: 'mono' }, `Publicada: ${check.published}`) : null,
      check.kind !== 'no_leaves' ? h('p', { class: 'mono' }, `Calculada: ${check.computed}`) : null,
      p?.publishTx ? h('p', {}, 'Transacción de publicación: ', link(`${EXPLORER}/tx/${p.publishTx}`, short(p.publishTx))) : null,
    ),
    data.leaves.length > 0 ? h('table', { class: 'ranking leaves' }, h('caption', {}, 'Hojas del árbol (premios reales)'),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Hoja'), h('th', { scope: 'col' }, 'Cuenta'), h('th', { scope: 'col' }, 'Importe'), h('th', { scope: 'col' }, 'Cobro'))),
      h('tbody', {}, ...data.leaves.map(l => h('tr', {},
        h('td', {}, l.index),
        h('td', {}, link(`${EXPLORER}/account/${l.account}`, short(l.account))),
        h('td', {}, nEUR(l.amountCents)),
        h('td', {}, l.claimTx ? link(`${EXPLORER}/tx/${l.claimTx}`, 'ver') : 'pendiente'),
      )))) : null,
    quarterly && data.results.length > 0 ? h('details', { class: 'card results' },
      h('summary', {}, `${p?.quarter?.close ? 'Reparto del trimestre' : 'Situación del trimestre'} (${String(data.results.length)} participantes, anonimizada)`),
      h('p', { class: 'help' }, 'Solo alias, escalón, turno e importes. Los participantes simulados están marcados. Dentro de cada escalón cobra primero quien lleva más trimestres sin premio.'),
      h('table', { class: 'ranking' },
        h('thead', {}, h('tr', {}, ...['Orden', 'Alias', 'Tipo', 'Escalón', 'Trimestres sin premio', 'Aspirante', 'Premio'].map(c => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, ...data.results.map(r => h('tr', {},
          h('td', {}, r.rank ?? '—'),
          h('td', {}, r.alias),
          h('td', {}, r.simulated ? 'Simulado' : 'Real'),
          h('td', {}, r.quarter?.rung ? num(r.quarter.rung, 0) : '—'),
          h('td', {}, num(r.quarter?.quartersWithoutPrize ?? 0, 0)),
          h('td', {}, r.quarter?.close ? (r.quarter.aspirant ? 'Sí' : 'No') : '—'),
          h('td', {}, r.prizeCents > 0 ? nEUR(r.prizeCents) : '—'),
        )))),
    ) : null,
    !quarterly && data.results.length > 0 ? h('details', { class: 'card results' },
      h('summary', {}, `Clasificación del mes (${String(data.results.length)} participantes, anonimizada)`),
      h('p', { class: 'help' }, 'Solo alias, puntos e importes. Los participantes simulados están marcados.'),
      h('table', { class: 'ranking' },
        h('thead', {}, h('tr', {}, ...['Puesto', 'Alias', 'Tipo', 'Puntos', 'Premio'].map(c => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, ...data.results.map(r => h('tr', {},
          h('td', {}, r.rank ?? '—'),
          h('td', {}, r.alias),
          h('td', {}, r.simulated ? 'Simulado' : 'Real'),
          h('td', {}, num(r.points.total)),
          h('td', {}, r.prizeCents > 0 ? nEUR(r.prizeCents) : '—'),
        )))),
    ) : null,
    h('section', { class: 'card' },
      h('h2', {}, 'Semilla de la liga'),
      h('p', { class: 'mono' }, `SHA-256: ${data.cohort.seedSha256}`),
      h('p', {}, data.cohort.seed
        ? `Semilla: ${data.cohort.seed}. Con ella y los parámetros ${data.cohort.paramsVersion} se pueden repetir todos los cierres.`
        : 'La semilla se publica cuando termina la liga; hasta entonces, solo su hash, para que nadie pueda anticipar a los participantes simulados.'),
    ),
  ));
}
