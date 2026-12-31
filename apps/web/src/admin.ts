// Internal metrics panel (SPEC.md, "Indicadores del panel"): indicators by group with the
// thresholds in green or red, filters by cohort and channel, the funnel by channel and
// the CSV export of product_events. Only for the emails in ADMIN_EMAILS.

import { ApiError } from './api.js';
import { SAVER_TYPES } from './texts.js';
import { h, num } from './dom.js';

export interface AdminIndicator {
  id: string;
  label: string;
  values: Partial<Record<'league' | 'control' | 'all', number | null>>;
  threshold: string;
  status: 'green' | 'red' | 'na';
}

export interface AdminReport {
  users: { league: number; control: number };
  indicators: AdminIndicator[];
  funnel: { confirmedWaitlist: number; visits: null; byChannel: { channel: string; campaign: string | null; started: number; firstPayroll: number; firstDeposit: number; day7: number; day30: number; betaIntent: number }[] };
  /** Outcomes by the saver type of the day-1 survey. */
  saverTypes: { type: string; users: number; complied: number | null; day7: number | null; depositIntent: number | null }[];
  cohorts: { seq: number; startDate: string; currentDay: number; closed: boolean; antiAttack?: boolean }[];
  channels: string[];
  closeRunsPendingOrFailed: number;
  /** Premio fundador (founderPot): last amount announced, completed ads and who qualifies. */
  founderPot?: { amountCents: number | null; asOf: string | null; note: string | null; totalViews: number; qualified: number; requiredActiveDays: number };
  /** Testnet queue (phase 6). */
  chainJobs?: { pending: number; failed: number; oldestPendingAt: string | null };
  /** Anti-attack experiment (params v2): indicators of cohorts with and without the fixes. */
  experiment?: { antiAttack: boolean; cohorts: number; users: number; indicators: AdminIndicator[] }[];
}

const PERCENT_INDICATORS = new Set(['retention_d1', 'retention_d7', 'retention_d30', 'complied_days', 'tutorial_completed', 'savings_rate', 'waitlist_to_demo', 'start_to_first_deposit', 'risk_understanding', 'deposit_intent_share', 'concentration', 'tie_entries']);
const STATUS_LABEL = { green: 'En verde', red: 'En rojo', na: 'Sin datos' } as const;

export function formatValue(id: string, value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  if (PERCENT_INDICATORS.has(id)) return `${num(value * 100)} %`;
  if (id === 'deposit_intent_median') return `${num(value, 0)} €`;
  if (id === 'sponsor_views' || id === 'sponsor_clicks' || id === 'chain_members') return num(value, 0);
  if (id === 'chain_paid') return `${num(value / 100, 2)} nEUR`;
  return num(value, 2);
}

/** Premio fundador: what has been announced and a form to announce the next prize, which N0Loss funds. */
function founderPotSection(pot: NonNullable<AdminReport['founderPot']>, onPublish?: (input: { amountCents: number; asOf: string; note: string }) => void): HTMLElement {
  const amount = h('input', { type: 'text', inputmode: 'decimal', name: 'pot-amount', 'aria-label': 'Importe del premio en euros' });
  const asOf = h('input', { type: 'date', name: 'pot-date', 'aria-label': 'Fecha del importe' });
  const note = h('input', { type: 'text', name: 'pot-note', maxlength: 300, 'aria-label': 'Nota (opcional)' });
  return h('section', { class: 'card founder-pot-admin', 'data-section': 'founder-pot' },
    h('h2', {}, 'Premio fundador'),
    h('p', {}, 'Lo paga N0Loss con sus fondos, al menos una vez al año. Los ingresos de los vídeos son de N0Loss: anuncia aquí el importe del próximo premio.'),
    h('p', {}, pot.amountCents === null
      ? 'Todavía no se ha anunciado ningún importe.'
      : `Anunciado: ${num(pot.amountCents / 100, 2)} € a ${pot.asOf ?? '—'}${pot.note ? ` (${pot.note})` : ''}.`),
    h('p', { class: 'help' }, `Vídeos completados en el reto: ${num(pot.totalViews, 0)}. Personas que ya cumplen el requisito (${pot.requiredActiveDays} días con ahorro, sin cuentas del equipo): ${num(pot.qualified, 0)}.`),
    onPublish ? h('form', { class: 'shortcuts', onsubmit: (e: Event) => {
      e.preventDefault();
      const cents = Math.round(Number(amount.value.replace(',', '.')) * 100);
      if (!Number.isFinite(cents) || cents < 0) return;
      onPublish({ amountCents: cents, asOf: asOf.value, note: note.value });
    } },
    h('label', { class: 'field' }, 'Importe del próximo premio (€)', amount),
    h('label', { class: 'field' }, 'Fecha del anuncio', asOf),
    h('label', { class: 'field' }, 'Nota', note),
    h('button', { type: 'submit', class: 'btn btn-primary', 'data-action': 'publish-pot' }, 'Anunciar importe')) : null,
  );
}

export function renderReport(report: AdminReport, filter: { cohort: string; channel: string }, onFilter: (f: { cohort: string; channel: string }) => void, onPublishPot?: (input: { amountCents: number; asOf: string; note: string }) => void): HTMLElement {
  const cohort = h('select', { name: 'cohort', 'aria-label': 'Cohorte' }, h('option', { value: '' }, 'Todas las cohortes'),
    ...report.cohorts.map(c => h('option', { value: String(c.seq), selected: String(c.seq) === filter.cohort }, `Cohorte ${c.seq} · ${c.startDate} · día ${c.currentDay}${c.closed ? ' (cerrada)' : ''}`)));
  const channel = h('select', { name: 'channel', 'aria-label': 'Canal' }, h('option', { value: '' }, 'Todos los canales'),
    ...report.channels.map(c => h('option', { value: c, selected: c === filter.channel }, c)));
  const apply = () => onFilter({ cohort: cohort.value, channel: channel.value });
  cohort.addEventListener('change', apply);
  channel.addEventListener('change', apply);
  return h('main', { class: 'reto admin', 'data-screen': 'admin' },
    h('h1', {}, 'Panel de métricas de la demo'),
    h('div', { class: 'shortcuts' }, cohort, channel),
    h('p', { class: 'help' }, `Usuarios: ${report.users.league} en la liga y ${report.users.control} en control. Cierres pendientes o fallidos: ${report.closeRunsPendingOrFailed}.`),
    report.chainJobs ? h('p', { class: report.chainJobs.failed > 0 ? 'help warn' : 'help', 'data-figure': 'chain-jobs' },
      `Transacciones de testnet: ${report.chainJobs.pending} pendientes y ${report.chainJobs.failed} fallidas${report.chainJobs.oldestPendingAt ? ` (la más antigua, de ${new Date(report.chainJobs.oldestPendingAt).toLocaleString('es-ES')})` : ''}.`) : null,
    h('table', { class: 'ranking indicators' },
      h('thead', {}, h('tr', {}, ...['Indicador', 'Liga', 'Control', 'Total', 'Umbral', 'Estado'].map(t => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...report.indicators.map(i => h('tr', { 'data-indicator': i.id },
        h('td', {}, i.label),
        h('td', {}, formatValue(i.id, i.values.league)),
        h('td', {}, formatValue(i.id, i.values.control)),
        h('td', {}, formatValue(i.id, i.values.all)),
        h('td', {}, i.threshold),
        h('td', {}, h('span', { class: `status status-${i.status}` }, STATUS_LABEL[i.status])),
      ))),
    ),
    h('h2', {}, 'Por forma de ahorrar'),
    h('p', { class: 'help' }, 'Según la encuesta del día 1. Con menos de 30 personas por fila, tómalo como una pista, no como una conclusión.'),
    h('table', { class: 'ranking saver-types' },
      h('thead', {}, h('tr', {}, ...['Perfil', 'Personas', 'Meses cumplidos', 'Activos el día 7', 'Pondrían dinero real'].map(t => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...report.saverTypes.map(r => h('tr', { 'data-saver': r.type },
        h('td', {}, SAVER_TYPES[r.type]?.name ?? 'Sin responder'), h('td', {}, r.users),
        ...[r.complied, r.day7, r.depositIntent].map(v => h('td', {}, v === null ? '—' : `${num(v * 100, 0)} %`)))))),
    report.founderPot ? founderPotSection(report.founderPot, onPublishPot) : null,
    report.experiment ? experimentTable(report.experiment) : null,
    h('h2', {}, 'Embudo por canal y campaña'),
    h('p', { class: 'help' }, `Lista de espera confirmada: ${report.funnel.confirmedWaitlist}. Las visitas están en Vercel Analytics.`),
    h('table', { class: 'ranking funnel' },
      h('thead', {}, h('tr', {}, ...['Canal', 'Campaña', 'Inicio', 'Primera nómina (al entrar)', 'Primer ahorro', 'Día 7', 'Último día', 'Intención de beta'].map(t => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...report.funnel.byChannel.map(r => h('tr', {},
        h('td', {}, r.channel), h('td', {}, r.campaign ?? '—'), h('td', {}, r.started), h('td', {}, r.firstPayroll),
        h('td', {}, r.firstDeposit), h('td', {}, r.day7), h('td', {}, r.day30), h('td', {}, r.betaIntent)))),
    ),
    h('p', {}, h('a', { class: 'btn btn-secondary', href: '/api/admin/events.csv', 'data-action': 'export-csv' }, 'Descargar product_events en CSV')),
  );
}

/** Cohorts with the anti-attack fixes (even) against those without them (odd), group by group. */
function experimentTable(arms: NonNullable<AdminReport['experiment']>): HTMLElement {
  const withFixes = arms.find(a => a.antiAttack);
  const without = arms.find(a => !a.antiAttack);
  const value = (arm: typeof withFixes, id: string, group: 'league' | 'control'): string => formatValue(id, arm?.indicators.find(i => i.id === id)?.values[group]);
  return h('section', { class: 'experiment' },
    h('h2', {}, 'Experimento de los arreglos antiataque'),
    h('p', { class: 'help' }, `Cohortes pares con los arreglos: ${withFixes?.cohorts ?? 0} (${withFixes?.users ?? 0} usuarios). Impares sin ellos: ${without?.cohorts ?? 0} (${without?.users ?? 0} usuarios).`),
    h('table', { class: 'ranking experiment-table' },
      h('thead', {}, h('tr', {}, ...['Indicador', 'Liga con arreglos', 'Liga sin arreglos', 'Control con arreglos', 'Control sin arreglos'].map(t => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...(withFixes?.indicators ?? without?.indicators ?? []).map(i => h('tr', { 'data-experiment': i.id },
        h('td', {}, i.label),
        h('td', {}, value(withFixes, i.id, 'league')),
        h('td', {}, value(without, i.id, 'league')),
        h('td', {}, value(withFixes, i.id, 'control')),
        h('td', {}, value(without, i.id, 'control')),
      )))),
  );
}

/** Loads the report and renders it into `root`; reloads when the filters change. */
export async function mountAdmin(root: HTMLElement, base = '/api', headers: Record<string, string> = {}, filter = { cohort: '', channel: '' }): Promise<void> {
  const params = new URLSearchParams();
  if (filter.cohort) params.set('cohort', filter.cohort);
  if (filter.channel) params.set('channel', filter.channel);
  const res = await fetch(`${base}/admin/metrics${params.size ? `?${params}` : ''}`, { credentials: 'include', headers });
  const json = (await res.json().catch(() => ({}))) as AdminReport & { ok?: boolean; code?: string; message?: string };
  if (!res.ok || json.ok === false) {
    const err = new ApiError(res.status, json.code ?? 'error', json.message ?? 'No se ha podido cargar el panel.');
    root.replaceChildren(h('main', { class: 'reto', 'data-screen': 'admin-error' },
      h('h1', {}, 'Panel de métricas'),
      h('p', {}, err.status === 401 ? 'Inicia sesión con una cuenta de administración.' : err.message),
      err.status === 401 ? h('a', { class: 'btn btn-primary', href: '/cuenta?next=/reto/admin' }, 'Iniciar sesión') : null));
    return;
  }
  const publish = async (input: { amountCents: number; asOf: string; note: string }): Promise<void> => {
    await fetch(`${base}/admin/founder-pot`, {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ amountCents: input.amountCents, asOf: input.asOf || undefined, note: input.note || undefined }),
    });
    await mountAdmin(root, base, headers, filter);
  };
  root.replaceChildren(renderReport(json, filter, next => void mountAdmin(root, base, headers, next), input => void publish(input)));
}
