// Indicators of the internal panel (SPEC.md, "Indicadores del panel"), split by group,
// cohort and channel, with the proposed thresholds evaluated as green or red.
//
// Event-based indicators (retention, sponsor) only count users who consented to
// metrics, since without consent no event is recorded (SPEC.md, "Privacidad").

import type { Db } from './db.js';
import { loadParams } from './params.js';
import { anonId, SURVEYS_BY_KIND } from './service.js';

export type Status = 'green' | 'red' | 'na';
export type GroupName = 'league' | 'control';

export interface MetricsFilter {
  /** Cohort number (cohorts.seq). */
  cohort?: number;
  /** utm_source of the start, or "(directo)" for none. */
  channel?: string;
  /** Only cohorts of one variant of the anti-attack experiment (params v2). */
  antiAttack?: boolean;
}

/** The anti-attack experiment (params v2): the same indicators for each variant. */
export interface ExperimentArm {
  antiAttack: boolean;
  cohorts: number;
  users: number;
  indicators: Indicator[];
}

/** Indicators compared between the two variants of the experiment. */
export const EXPERIMENT_INDICATORS = ['retention_d7', 'retention_d30', 'complied_days', 'savings_rate', 'concentration', 'tie_entries', 'chain_members', 'chain_paid'] as const;

export interface Indicator {
  id: string;
  label: string;
  /** Value per group (ratios in 0-1, amounts in cents, counts as numbers); null without data. */
  values: Partial<Record<GroupName | 'all', number | null>>;
  threshold: string;
  status: Status;
}

export interface FunnelRow {
  channel: string;
  campaign: string | null;
  started: number;
  firstPayroll: number;
  firstDeposit: number;
  day7: number;
  day30: number;
  betaIntent: number;
}

/** The same outcomes by saver type (the `saving_style` answer of day 1), to see who the reto helps. */
export interface SaverTypeRow {
  type: string;
  users: number;
  /** Complied months / closed months. */
  complied: number | null;
  /** With a movement on day 7, among those whose day 7 has closed. */
  day7: number | null;
  /** Would deposit real money, among those who answered the final survey. */
  depositIntent: number | null;
}

export interface MetricsReport {
  saverTypes: SaverTypeRow[];
  filter: MetricsFilter;
  users: Record<GroupName, number>;
  indicators: Indicator[];
  funnel: { confirmedWaitlist: number; visits: null; byChannel: FunnelRow[] };
  cohorts: { seq: number; startDate: string; currentDay: number; closed: boolean; antiAttack: boolean }[];
  channels: string[];
  /** Only in the unfiltered-by-variant report. */
  experiment?: ExperimentArm[];
}

export const DIRECT_CHANNEL = '(directo)';

/** Correct answers of the risk survey, asked on the loss day (SPEC.md, "Encuestas"). */
export const RISK_ANSWERS: Readonly<Record<string, string>> = { custody: 'n0loss', yield_guaranteed: 'no', can_lose_savings: 'yes' };

/** Midpoint in euros of each "how much would you put with real money" band. */
export const DEPOSIT_BAND_EUROS: Readonly<Record<string, number>> = { '0': 0, '1-100': 50, '101-300': 200, '301-1000': 650, '1000+': 1000 };

// Proposed thresholds (SPEC.md, "Indicadores del panel").
const THRESHOLDS = {
  retentionD30GapPoints: 0.08,
  compliedGapPoints: 0.1,
  waitlistToDemo: 0.25,
  startToFirstDeposit: 0.6,
  riskUnderstanding: 0.8,
  invitationsPerActive: 0.3,
  adsPerUserDay: 0.8,
  depositIntentShare: 0.3,
  depositIntentMedianEuros: 300,
  concentrationAlert: 0.4,
  tieEntryAlert: 0.2,
} as const;

interface UserRow {
  userId: number;
  group: GroupName;
  cohortId: string;
  participantId: string;
  /** Last day of the user's cohort (30 with params v1-v3, 21 with v4). */
  lastDay: number;
  consent: boolean;
  channel: string;
  campaign: string | null;
  anon: string;
}

const ratio = (num: number, den: number): number | null => (den > 0 ? num / den : null);
const statusOf = (ok: boolean | null): Status => (ok === null ? 'na' : ok ? 'green' : 'red');
const pctPoints = (v: number): string => `${Math.round(v * 100)} puntos`;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] ?? 0) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
}

export async function computeMetrics(db: Db, salt: string, filter: MetricsFilter = {}): Promise<MetricsReport> {
  const cohortRows = await db.query<{ id: string; seq: number; start_date: string; current_day: number; closed: boolean; anti_attack: boolean; params_version: string }>(
    'select id, seq, start_date::text as start_date, current_day, closed, anti_attack, params_version from cohorts order by seq',
  );
  const lastDayOf = new Map(cohortRows.map(c => [String(c.id), loadParams(c.params_version).demo.days]));
  const cohorts = cohortRows.map(c => ({ id: String(c.id), seq: Number(c.seq), startDate: String(c.start_date), currentDay: Number(c.current_day), closed: Boolean(c.closed), antiAttack: Boolean(c.anti_attack) }));
  const cohortIds = new Set(cohorts.filter(c => (filter.cohort === undefined || c.seq === filter.cohort) && (filter.antiAttack === undefined || c.antiAttack === filter.antiAttack)).map(c => c.id));

  const allUsers = (await db.query<{ user_id: number; experiment_group: string; cohort_id: string; participant_id: string; consent_metrics: boolean; utm_source: string | null; utm_campaign: string | null }>(
    `select d.user_id, d.experiment_group, d.cohort_id, p.id as participant_id, d.consent_metrics, d.utm_source, d.utm_campaign
       from demo_profiles d join participants p on p.cohort_id = d.cohort_id and p.user_id = d.user_id`,
  )).map((r): UserRow => ({
    userId: Number(r.user_id), group: r.experiment_group === 'control' ? 'control' : 'league', cohortId: String(r.cohort_id),
    participantId: String(r.participant_id), lastDay: lastDayOf.get(String(r.cohort_id)) ?? 30, consent: Boolean(r.consent_metrics), channel: r.utm_source ?? DIRECT_CHANNEL,
    campaign: r.utm_campaign, anon: anonId(salt, Number(r.user_id)),
  }));
  const channels = [...new Set(allUsers.map(u => u.channel))].sort();
  const users = allUsers.filter(u => cohortIds.has(u.cohortId) && (filter.channel === undefined || u.channel === filter.channel));
  const byGroup = (g: GroupName) => users.filter(u => u.group === g);
  const participantIds = users.map(u => u.participantId);
  const userIds = users.map(u => u.userId);

  // Raw data of the selected users.
  const events = participantIds.length ? await db.query<{ anon_id: string; event: string; day: number | null }>(
    'select anon_id, event, day from product_events where anon_id = any($1::text[])', [users.map(u => u.anon)],
  ) : [];
  const results = participantIds.length ? await db.query<{ participant_id: string; day: number; complied: boolean; net_cents: number; chain: { payoutCents?: number } | null }>(
    'select participant_id, day, complied, net_cents, chain from month_results where participant_id = any($1::uuid[])', [participantIds],
  ) : [];
  const moves = participantIds.length ? await db.query<{ participant_id: string; kind: string; day: number; cents: number }>(
    "select participant_id, kind, day, cents from movements where participant_id = any($1::uuid[])", [participantIds],
  ) : [];
  const ads = participantIds.length ? await db.query<{ participant_id: string; n: number }>(
    'select participant_id, count(*)::int as n from ad_views where completed and participant_id = any($1::uuid[]) group by participant_id', [participantIds],
  ) : [];
  const answers = userIds.length ? await db.query<{ user_id: number; day: number; question: string; answer: string }>(
    'select user_id, day, question, answer from survey_answers where user_id = any($1::bigint[])', [userIds],
  ) : [];
  const invites = userIds.length ? await db.query<{ user_id: number; n: number }>(
    `select a.id as user_id, count(ra.id)::int as n
       from account_users a join waitlist w on w.id = a.waitlist_id
       left join waitlist r on r.referred_by = w.ref_code and w.ref_code is not null
       left join account_users ra on ra.waitlist_id = r.id and ra.referral_qualified_at is not null
      where a.id = any($1::bigint[]) group by a.id`, [userIds],
  ) : [];
  const confirmedWaitlist = Number((await db.query<{ n: number }>('select count(*)::int as n from waitlist where confirmed_at is not null'))[0]?.n ?? 0);

  const anonOf = new Map(users.map(u => [u.anon, u]));
  const eventsOf = (u: UserRow) => events.filter(e => e.anon_id === u.anon);
  const resultsOf = (u: UserRow) => results.filter(r => String(r.participant_id) === u.participantId);
  const movesOf = (u: UserRow) => moves.filter(m => String(m.participant_id) === u.participantId);
  // By survey, not by day: the risk and final surveys move with the length of the cohort.
  const answersOf = (u: UserRow, kind: 'risk' | 'final') => {
    const questions: readonly string[] = SURVEYS_BY_KIND[kind];
    return answers.filter(a => Number(a.user_id) === u.userId && questions.includes(a.question));
  };
  void anonOf;

  // Retention Dn: consenting users with session_started on day n / consenting users who started.
  // 'last' is each user's last day of the reto (30 or 21, by cohort).
  const retention = (g: GroupName, n: number | 'last'): number | null => {
    const consenting = byGroup(g).filter(u => u.consent);
    return ratio(consenting.filter(u => eventsOf(u).some(e => e.event === 'session_started' && Number(e.day) === (n === 'last' ? u.lastDay : n))).length, consenting.length);
  };
  const compliedShare = (g: GroupName): number | null => {
    const rs = byGroup(g).flatMap(resultsOf);
    return ratio(rs.filter(r => r.complied).length, rs.length);
  };
  const savingsRate = (g: GroupName): number | null => {
    const ms = byGroup(g).flatMap(movesOf);
    const income = ms.filter(m => m.kind === 'payroll' || m.kind === 'bonus').reduce((s, m) => s + Number(m.cents), 0);
    const net = ms.reduce((s, m) => s + (m.kind === 'deposit' ? Number(m.cents) : m.kind === 'withdrawal' ? -Number(m.cents) : 0), 0);
    return ratio(net, income);
  };
  const riskShare = (g: GroupName): number | null => {
    const answered = byGroup(g).map(u => answersOf(u, 'risk')).filter(a => a.length > 0);
    const correct = answered.filter(a => Object.entries(RISK_ANSWERS).every(([q, ok]) => a.find(x => x.question === q)?.answer === ok));
    return ratio(correct.length, answered.length);
  };
  const activeUsers = (g: GroupName) => byGroup(g).filter(u => movesOf(u).length > 0);
  const invitationsPerActive = (g: GroupName): number | null => {
    const active = activeUsers(g);
    const total = active.reduce((s, u) => s + Number(invites.find(i => Number(i.user_id) === u.userId)?.n ?? 0), 0);
    return ratio(total, active.length);
  };
  const adsPerUserDay = (): number | null => {
    const league = byGroup('league');
    const userDays = league.reduce((s, u) => s + resultsOf(u).length, 0);
    const completed = league.reduce((s, u) => s + Number(ads.find(a => String(a.participant_id) === u.participantId)?.n ?? 0), 0);
    return ratio(completed, userDays);
  };
  const depositIntent = (g: GroupName): { share: number | null; medianEuros: number | null } => {
    const bands = byGroup(g).map(u => answersOf(u, 'final').find(a => a.question === 'real_deposit_band')?.answer).filter((b): b is string => b !== undefined);
    const withIntent = bands.filter(b => (DEPOSIT_BAND_EUROS[b] ?? 0) > 0);
    return { share: ratio(withIntent.length, bands.length), medianEuros: median(withIntent.map(b => DEPOSIT_BAND_EUROS[b] ?? 0)) };
  };
  const eventCount = (g: GroupName, name: string) => byGroup(g).reduce((s, u) => s + eventsOf(u).filter(e => e.event === name).length, 0);

  // Concentration and tie-break entries, over the whole league of the selected cohorts (real and simulated).
  const league = cohortIds.size ? await db.query<{ cohort_id: string; participant_id: string; day: number; pts_total: number; rank: number | null; winner: boolean; prize_cents: number; quarterly: boolean }>(
    `select p.cohort_id, r.participant_id, r.day, r.pts_total::float as pts_total, r.rank, r.winner, r.prize_cents, r.quarter is not null as quarterly
       from month_results r join participants p on p.id = r.participant_id
      where p.group_name = 'league' and p.cohort_id = any($1::uuid[])`, [[...cohortIds]],
  ) : [];
  const prizeByParticipant = new Map<string, number>();
  for (const r of league) prizeByParticipant.set(String(r.participant_id), (prizeByParticipant.get(String(r.participant_id)) ?? 0) + Number(r.prize_cents));
  const prizes = [...prizeByParticipant.values()].sort((a, b) => b - a);
  const totalPrizes = prizes.reduce((s, v) => s + v, 0);
  const topCount = Math.ceil(prizes.length * 0.1);
  const concentration = ratio(prizes.slice(0, topCount).reduce((s, v) => s + v, 0), totalPrizes);
  let winners = 0;
  let tieEntries = 0;
  const byDay = new Map<string, typeof league>();
  // v3 has no points: prizes go by rung and turn, so there is no tie-break to measure.
  for (const r of league.filter(x => !x.quarterly)) {
    const key = `${String(r.cohort_id)}:${Number(r.day)}`;
    byDay.set(key, [...(byDay.get(key) ?? []), r]);
  }
  for (const rows of byDay.values()) {
    const won = rows.filter(r => r.winner);
    const firstOut = rows.filter(r => !r.winner && r.rank !== null).sort((a, b) => Number(a.rank) - Number(b.rank))[0];
    winners += won.length;
    // A winner "enters by tie-break" if the best eligible non-winner has the same points.
    if (firstOut) tieEntries += won.filter(r => Number(r.pts_total) === Number(firstOut.pts_total)).length;
  }
  const tieShare = ratio(tieEntries, winners);

  const both = (f: (g: GroupName) => number | null) => ({ league: f('league'), control: f('control') });
  const gap = (v: { league: number | null; control: number | null }) => (v.league === null || v.control === null ? null : v.league - v.control);
  const d30 = both(g => retention(g, 'last'));
  const complied = both(compliedShare);
  const started = users.length;
  const firstDeposit = users.filter(u => movesOf(u).some(m => m.kind === 'deposit')).length;
  const intentLeague = depositIntent('league');
  const intentControl = depositIntent('control');
  const intentAll = { share: ratio(
    users.filter(u => (DEPOSIT_BAND_EUROS[answersOf(u, 'final').find(a => a.question === 'real_deposit_band')?.answer ?? '0'] ?? 0) > 0).length,
    users.filter(u => answersOf(u, 'final').some(a => a.question === 'real_deposit_band')).length,
  ), medianEuros: median(users.map(u => answersOf(u, 'final').find(a => a.question === 'real_deposit_band')?.answer).filter((b): b is string => b !== undefined && (DEPOSIT_BAND_EUROS[b] ?? 0) > 0).map(b => DEPOSIT_BAND_EUROS[b] ?? 0)) };

  // Chain at the cap (params v2): real users who were in a chain, and what they collected.
  const chainMembers = byGroup('league').filter(u => resultsOf(u).some(r => r.chain !== null)).length;
  const chainPaid = byGroup('league').reduce((s, u) => s + resultsOf(u).reduce((t, r) => t + Number(r.chain?.payoutCents ?? 0), 0), 0);

  const indicators: Indicator[] = [
    { id: 'retention_d1', label: 'Retención D1', values: both(g => retention(g, 1)), threshold: 'Comparativa', status: 'na' },
    { id: 'retention_d7', label: 'Retención D7', values: both(g => retention(g, 7)), threshold: 'Comparativa', status: 'na' },
    {
      id: 'retention_d30', label: 'Retención el último día', values: d30,
      threshold: `Liga ${pctPoints(THRESHOLDS.retentionD30GapPoints)} o más por encima de control`,
      status: statusOf(gap(d30) === null ? null : (gap(d30) ?? 0) >= THRESHOLDS.retentionD30GapPoints - 1e-9),
    },
    {
      id: 'complied_days', label: 'Días cumplidos (proporción)', values: complied,
      threshold: `Liga ${pctPoints(THRESHOLDS.compliedGapPoints)} o más por encima de control`,
      status: statusOf(gap(complied) === null ? null : (gap(complied) ?? 0) >= THRESHOLDS.compliedGapPoints - 1e-9),
    },
    {
      id: 'tutorial_completed', label: 'Tutorial terminado / empezado', values: both(g => {
        const began = byGroup(g).filter(u => eventsOf(u).some(e => e.event === 'tutorial_started'));
        return ratio(began.filter(u => eventsOf(u).some(e => e.event === 'tutorial_completed')).length, began.length);
      }), threshold: 'Comparativa', status: 'na',
    },
    { id: 'savings_rate', label: 'Tasa de ahorro (ahorro neto / nóminas)', values: both(savingsRate), threshold: 'Comparativa', status: 'na' },
    {
      id: 'waitlist_to_demo', label: 'Lista de espera → inicio de la demo', values: { all: ratio(started, confirmedWaitlist) },
      threshold: '25 % o más', status: statusOf(confirmedWaitlist ? started / confirmedWaitlist >= THRESHOLDS.waitlistToDemo : null),
    },
    {
      id: 'start_to_first_deposit', label: 'Inicio → primer ahorro', values: { all: ratio(firstDeposit, started) },
      threshold: '60 % o más', status: statusOf(started ? firstDeposit / started >= THRESHOLDS.startToFirstDeposit : null),
    },
    {
      id: 'risk_understanding', label: 'Comprensión del riesgo (aciertan las 3 del día de la pérdida)', values: both(riskShare),
      threshold: '80 % o más', status: statusOf(((): boolean | null => {
        const all = [...byGroup('league'), ...byGroup('control')].map(u => answersOf(u, 'risk')).filter(a => a.length > 0);
        if (all.length === 0) return null;
        return all.filter(a => Object.entries(RISK_ANSWERS).every(([q, ok]) => a.find(x => x.question === q)?.answer === ok)).length / all.length >= THRESHOLDS.riskUnderstanding;
      })()),
    },
    {
      id: 'invitations', label: 'Invitaciones válidas por usuario activo', values: both(invitationsPerActive),
      threshold: '0,3 o más', status: statusOf(((): boolean | null => {
        const active = [...activeUsers('league'), ...activeUsers('control')];
        if (active.length === 0) return null;
        return active.reduce((s, u) => s + Number(invites.find(i => Number(i.user_id) === u.userId)?.n ?? 0), 0) / active.length >= THRESHOLDS.invitationsPerActive;
      })()),
    },
    {
      id: 'ads', label: 'Anuncios completados por usuario y día (liga)', values: { league: adsPerUserDay() },
      threshold: '0,8 o más', status: statusOf(adsPerUserDay() === null ? null : (adsPerUserDay() ?? 0) >= THRESHOLDS.adsPerUserDay),
    },
    { id: 'sponsor_views', label: 'Impresiones del patrocinador', values: { league: eventCount('league', 'sponsor_viewed') }, threshold: 'Para la propuesta a patrocinadores', status: 'na' },
    { id: 'sponsor_clicks', label: 'Clics en el patrocinador', values: { league: eventCount('league', 'sponsor_clicked') }, threshold: 'Para la propuesta a patrocinadores', status: 'na' },
    {
      id: 'deposit_intent_share', label: 'Intención de depósito real (porcentaje)', values: { league: intentLeague.share, control: intentControl.share, all: intentAll.share },
      threshold: '30 % o más', status: statusOf(intentAll.share === null ? null : intentAll.share >= THRESHOLDS.depositIntentShare),
    },
    {
      id: 'deposit_intent_median', label: 'Intención de depósito real (mediana, euros)', values: { league: intentLeague.medianEuros, control: intentControl.medianEuros, all: intentAll.medianEuros },
      threshold: '300 € o más', status: statusOf(intentAll.medianEuros === null ? null : intentAll.medianEuros >= THRESHOLDS.depositIntentMedianEuros),
    },
    {
      id: 'concentration', label: 'Parte de la bolsa del 10 % que más cobra', values: { league: concentration },
      threshold: 'Alerta por encima del 40 %', status: statusOf(concentration === null ? null : concentration <= THRESHOLDS.concentrationAlert),
    },
    {
      id: 'tie_entries', label: 'Premiados que entran por desempate', values: { league: tieShare },
      threshold: 'Alerta por encima del 20 %', status: statusOf(tieShare === null ? null : tieShare <= THRESHOLDS.tieEntryAlert),
    },
    { id: 'chain_members', label: 'Usuarios que han entrado en una cadena del tope', values: { league: chainMembers }, threshold: 'Comparativa', status: 'na' },
    { id: 'chain_paid', label: 'Cobrado en las cadenas del tope (usuarios reales)', values: { league: chainPaid }, threshold: 'Comparativa', status: 'na' },
  ];

  // Funnel by channel and campaign (visits come from Vercel Analytics, outside this database).
  const keys = new Map<string, { channel: string; campaign: string | null }>();
  for (const u of users) keys.set(`${u.channel}\u0000${u.campaign ?? ''}`, { channel: u.channel, campaign: u.campaign });
  const byChannel: FunnelRow[] = [...keys.values()].map(({ channel, campaign }) => {
    const us = users.filter(u => u.channel === channel && u.campaign === campaign);
    const activeOn = (u: UserRow, day: number) => movesOf(u).some(m => Number(m.day) === day);
    return {
      channel, campaign,
      started: us.length,
      firstPayroll: us.filter(u => movesOf(u).some(m => m.kind === 'payroll')).length,
      firstDeposit: us.filter(u => movesOf(u).some(m => m.kind === 'deposit')).length,
      day7: us.filter(u => activeOn(u, 7)).length,
      day30: us.filter(u => activeOn(u, u.lastDay)).length,
      betaIntent: us.filter(u => eventsOf(u).some(e => e.event === 'beta_intent') || (DEPOSIT_BAND_EUROS[answersOf(u, 'final').find(a => a.question === 'real_deposit_band')?.answer ?? '0'] ?? 0) > 0).length,
    };
  }).sort((a, b) => b.started - a.started || a.channel.localeCompare(b.channel));

  const styleOf = new Map(answers.filter(a => a.question === 'saving_style').map(a => [Number(a.user_id), a.answer]));
  const saverTypes: SaverTypeRow[] = [...new Set(users.map(u => styleOf.get(u.userId) ?? 'unknown'))].sort().map(type => {
    const us = users.filter(u => (styleOf.get(u.userId) ?? 'unknown') === type);
    const rs = us.flatMap(resultsOf);
    const reached7 = us.filter(u => resultsOf(u).some(r => Number(r.day) >= 7));
    const bands = us.map(u => answersOf(u, 'final').find(a => a.question === 'real_deposit_band')?.answer).filter((b): b is string => b !== undefined);
    return {
      type, users: us.length,
      complied: ratio(rs.filter(r => r.complied).length, rs.length),
      day7: ratio(reached7.filter(u => movesOf(u).some(m => Number(m.day) === 7)).length, reached7.length),
      depositIntent: ratio(bands.filter(b => (DEPOSIT_BAND_EUROS[b] ?? 0) > 0).length, bands.length),
    };
  });

  const report: MetricsReport = {
    saverTypes,
    filter,
    users: { league: byGroup('league').length, control: byGroup('control').length },
    indicators,
    funnel: { confirmedWaitlist, visits: null, byChannel },
    cohorts: cohorts.map(({ seq, startDate, currentDay, closed, antiAttack }) => ({ seq, startDate, currentDay, closed, antiAttack })),
    channels,
  };
  if (filter.antiAttack === undefined && filter.cohort === undefined) {
    const ids = new Set<string>(EXPERIMENT_INDICATORS);
    report.experiment = await Promise.all([true, false].map(async antiAttack => {
      const arm = await computeMetrics(db, salt, { ...filter, antiAttack });
      return {
        antiAttack,
        cohorts: cohorts.filter(c => c.antiAttack === antiAttack).length,
        users: arm.users.league + arm.users.control,
        indicators: arm.indicators.filter(i => ids.has(i.id)),
      };
    }));
  }
  return report;
}

/** product_events as CSV (pseudonymous: no user ids or emails). */
export async function eventsCsv(db: Db): Promise<string> {
  const rows = await db.query<{ id: number; anon_id: string; event: string; props: unknown; group_name: string | null; cohort_seq: number | null; day: number | null; at: unknown }>(
    `select e.id, e.anon_id, e.event, e.props, e.group_name, c.seq as cohort_seq, e.day, e.at
       from product_events e left join cohorts c on c.id = e.cohort_id order by e.id`,
  );
  const cell = (v: unknown): string => {
    const text = v === null || v === undefined ? '' : typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v instanceof Date ? v.toISOString() : String(v);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const header = 'id,anon_id,event,props,group,cohort,day,at';
  return [header, ...rows.map(r => [r.id, r.anon_id, r.event, r.props, r.group_name, r.cohort_seq, r.day, r.at].map(cell).join(','))].join('\n') + '\n';
}
