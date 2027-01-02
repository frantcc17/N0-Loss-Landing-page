// Typed client of the demo API (SPEC.md, "API"). Amounts are integer cents.

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export interface Shock {
  day: number;
  type: 'expense' | 'bonus' | 'vault_loss';
  cents?: number;
  bps?: number;
  label: string;
}

export interface Rules {
  days: number;
  payrollCents: number;
  annualYieldBps: number;
  investedBps: number;
  split: { userBps: number; poolBps: number; treasuryBps: number };
  capCents: number;
  minObjectiveCents: number;
  minBalanceForPrizeCents: number;
  maxAdsPerDay: number;
  adPoolCents: number;
  adSeconds: number;
  /** Real rewarded ads (Ad Manager) when configured; null: the ad is simulated. */
  adProvider?: { kind: 'ad_manager'; unitPath: string; cmpPublisherId: string | null } | null;
  participantsPerLeague: number;
  claimWindowDays: number;
  /** v1/v2: monthly ranking by points; v3: quarterly prize by streak rung and turn. */
  model?: 'monthly' | 'quarterly';
  /** v1/v2: share of active participants that win each month; null in v3. */
  cutBps: number | null;
  calendarChallengeEmblems: number;
  doubleEmblemDays: number[];
  shocks: Shock[];
  /** params v2: the chain for those at the cap; null when the cohort plays v1. */
  chain?: { size: number; months: number; minMonths: number; achievements: { chainTurn: number; chainComplete: number } } | null;
  /** params v3: the quarterly model; null in v1/v2. */
  quarterly?: QuarterlyRules | null;
}

export interface QuarterlyRules {
  monthsPerQuarter: number;
  league: { id: string; name: string; slotsBps: number; upToCents: number };
  leagues: { id: string; name: string; fromCents: number; upToCents: number; slotsBps: number }[];
  rungs: { fromMonths: number; weight: number }[];
  listonRaiseBps: number;
  listonWeightBps: number;
  weeklyMinBps: number;
  sponsorBuysSlots: boolean;
  stars: StarsV3 | HabitStars;
  /** params v4: badges shown but never redeemed. */
  badges?: { embajadorMonths: number } | null;
}

/** Stars of params v3. */
export interface StarsV3 {
  scheme?: undefined;
  orbita: number;
  puntoPartida: number;
  constelacion: { months: number; stars: number }[];
  liston: number;
  regreso: number;
  regresoEveryMonths: number;
  fundador: number;
}

/** Stars of params v4: they reward the habit. */
export interface HabitStars {
  scheme: 'habit';
  mesCumplido: number;
  racha: { everyMonths: number; stars: number };
  paciencia: number;
  liston: number;
  listonLookbackMonths: number;
}

export const isHabitStars = (stars: StarsV3 | HabitStars): stars is HabitStars => stars.scheme === 'habit';

export type StarSource = 'orbita' | 'puntoPartida' | 'constelacion' | 'liston' | 'regreso' | 'fundador' | 'mesCumplido' | 'racha' | 'paciencia';

/** Badges (params v4): Fundador and one Embajador per invited person who complies. */
export interface Badges { fundador: boolean; embajador: number }

/** Your quarter on a close (params v3). */
export interface QuarterResult {
  quarter: number;
  month: number;
  close: boolean;
  rung: number;
  compliedMonths: number;
  countedCents: number;
  recycledCents: number;
  orbitaMonths: number;
  aspirant: boolean;
  liston: boolean;
  quartersWithoutPrize: number;
  weight: number;
  orderInRung: number | null;
}

export interface QuarterPool {
  quarter: number;
  close: boolean;
  aspirants: number;
  baseSlots: number;
  extraSlots: number;
  winners: number;
  sponsorQuarterCents: number;
  averagePrizeCents: number;
  divisions: { rung: number; aspirants: number; slots: number }[];
}

/** The league tab in v3: the quarter as it stands with today's provisional close. */
export interface QuarterLeagueView {
  model: 'quarterly';
  day: number;
  quarter: number;
  monthInQuarter: number;
  monthsPerQuarter: number;
  closeDay: number;
  league: { name: string; slotsBps: number };
  you: {
    complied: boolean;
    streak: number;
    rung: number;
    rungAtClose: number | null;
    compliedMonths: number;
    onTrack: boolean;
    /** Today is not complied yet but still can be: it does not count as failed. */
    todayPending?: boolean;
    quartersWithoutPrize: number;
    positionInRung: number | null;
    rungCandidates: number | null;
    projectedRungSlots: number | null;
    /** On the quarter's last day the slots are the engine's, sponsor's included. */
    slotsIncludeSponsor?: boolean;
    recycledCents: number;
    liston: { baseObjectiveCents: number | null; targetCents: number | null; objectiveCents: number };
    aspirant: boolean | null;
    winner: boolean | null;
    prizeCents: number;
    orbitaMonths: number;
  } | null;
  projection: { active: number; onTrack: number; baseSlots: number; rungs: { rung: number; fromMonths: number; weight: number; onTrack: number; projectedSlots: number }[] };
  quarterPool: QuarterPool | null;
  pool: { yieldCents: number; adsCents: number; sponsorCents: number; carryInCents: number; totalCents: number };
  lastQuarter: (QuarterPool & { day: number; distributedCents: number }) | null;
  sponsor: { name: string; monthlyCents: number; buysSlots: boolean } | null;
}

/** Your place in the chain at the cap (params v2). */
export type ChainView =
  | { status: 'off' | 'none' | 'queued' }
  | {
    status: 'member';
    chainId: string;
    months: number;
    /** Month of the chain that closes today. */
    month: number;
    /** True on the first day: real members pick their turn. */
    choosing: boolean;
    turn: number | null;
    chosenTurn: number | null;
    takenTurns: number[];
    potTodayCents: number;
    holderToday: string | null;
    youCollectToday: boolean;
    members: { alias: string | null; turn: number | null; paid: boolean; left: boolean; you: boolean }[];
  };

export type Group = 'league' | 'control';
export type EmblemSource = 'aspirant' | 'constancy' | 'improvement' | 'streak' | 'challenge' | 'achievements';

export interface DemoState {
  /** params v4: a place reserved for the joint start; nothing moves until `startsOn`. */
  reserved?: boolean;
  startsOn?: string;
  badges?: Badges | null;
  cohortSeq: number;
  rules: Rules;
  pendingSurveys: number[];
  surveyQuestions: Record<string, string[]>;
  day: number;
  simulatedMonth: number;
  calendarChallenge: string | null;
  finished: boolean;
  group: Group;
  alias: string;
  /** Team accounts (ADMIN_EMAILS, TEAM_EMAILS) never aspire to prizes. */
  teamAccount?: boolean;
  /** First day in the league of whoever started without it. */
  leagueFromDay?: number | null;
  /** Asked for the emails of the reto. */
  emailUpdates?: boolean;
  /** Custodied testnet account, once created (phase 6). */
  stellarAccount?: string | null;
  accountCents: number;
  savings: { shares: number; valueCents: number };
  objectiveCents: number;
  objectiveNextCents: number | null;
  netTodayCents: number;
  withdrewToday: boolean;
  payrollClaimed: boolean;
  /** What the savings have earned so far and, in the league, the prizes collected. */
  totals?: { earnedCents: number; prizeCents?: number };
  /** Closed months and whether each was complied. */
  history?: { day: number; complied: boolean }[];
  event: { type: Shock['type']; label: string; cents: number | null; bps: number | null } | null;
  /** True once the day's expense (day 8) has been paid. */
  eventResolved: boolean;
  // League group only.
  adsRemaining?: number;
  /** Premio fundador (both groups): announced amount and progress to qualify. */
  founderPot?: FounderPot | null;
  provisional?: {
    rank?: number | null; tier?: number | null; pointsTotal?: number; prizeCents: number; complied: boolean; maintenance?: boolean;
    /** v3. */
    winner?: boolean; quarter?: QuarterResult | null;
  } | null;
  emblems?: Partial<Record<EmblemSource, number>>;
  /** v3: stars earned so far, by source. */
  stars?: Partial<Record<StarSource, number>>;
  achievements?: string[];
  /** v4: current streak, for the shareable card. */
  streak?: number;
  chain?: ChainView;
}

export type MovementKind = 'payroll' | 'deposit' | 'withdrawal' | 'expense' | 'bonus' | 'prize';

/** One of your movements (GET /demo/movements), with its testnet transaction if any. */
export interface Movement {
  id: string;
  day: number;
  kind: MovementKind;
  cents: number;
  reason: string | null;
  occurredAt: string;
  txHash: string | null;
}

export interface MovementsView {
  /** True when the demo mirrors movements on Stellar testnet. */
  testnet: boolean;
  stellarAccount: string | null;
  movements: Movement[];
}

export interface FounderPot {
  amountCents: number | null;
  asOf: string | null;
  note: string | null;
  totalViews: number;
  myViews: number;
  activeDays: number;
  requiredActiveDays: number;
  eligible: boolean;
}

export interface Points { constancy: number; improvement: number; streak: number; total: number }

export interface LeagueRow { rank: number | null; alias: string; pointsTotal: number; tier: number | null; prizeCents: number; you: boolean }

export interface LeagueView {
  day: number;
  top: LeagueRow[];
  neighbours: LeagueRow[];
  you: { rank: number | null; complied: boolean; eligible: boolean; tier: number | null; prizeCents: number; points: Points; distanceToCut: number | null } | null;
  pool: { yieldCents: number; adsCents: number; sponsorCents: number; carryInCents: number; totalCents: number; chainsCents?: number };
  sponsor: { name: string; monthlyCents: number } | null;
}

export interface DayResult {
  day: number;
  netCents: number;
  savingsCents: number;
  /** What the savings earned or lost that month (league only), before rounding. */
  earnedCents?: number;
  complied: boolean;
  points?: Points;
  rank?: number | null;
  tier?: number | null;
  prizeCents?: number;
  claim?: { amountCents: number; claimed: boolean; source?: 'league' | 'chain' | 'both'; txHash?: string | null } | null;
  inLeague?: boolean;
  /** At the cap: played the league with the maintenance rule. */
  maintenance?: boolean;
  chain?: { chainId: string; turn: number | null; months: number; month: number; left: boolean; payoutCents: number } | null;
  emblems?: Partial<Record<EmblemSource, number>>;
  achievements?: string[];
  challengeDone?: boolean;
  /** v3: the quarter and the stars of this close. */
  quarter?: QuarterResult | null;
  stars?: Partial<Record<StarSource, number>> | null;
  pool?: { yieldCents: number; adsCents: number; sponsorCents: number; carryInCents: number; totalCents: number; distributedCents?: number; carryOutCents?: number; quarter?: QuarterPool | null } | null;
}

export interface Account { authenticated: boolean; email: string | null; ref_code: string | null; challenge_days_required?: number }

export interface ApiOptions {
  /** API prefix, "/api" in production. */
  base: string;
  /** Extra headers (tests use them to authenticate). */
  headers?: Record<string, string>;
}

/** A key per request for the idempotent endpoints. */
function newKey(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}

export class Api {
  constructor(private readonly options: ApiOptions) {}

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(this.options.base + path, {
      method,
      credentials: 'include',
      // Every write carries its own key: a repeated request (a retry, a double tap) changes nothing.
      headers: { 'Content-Type': 'application/json', ...(method === 'GET' ? {} : { 'Idempotency-Key': newKey() }), ...this.options.headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string; message?: string };
    if (!res.ok || json.ok === false) {
      throw new ApiError(res.status, json.code ?? 'error', json.message ?? 'No se ha podido completar la operación. Inténtalo de nuevo.');
    }
    return json as T;
  }

  state = (): Promise<DemoState> => this.request('GET', '/demo/state');
  /** Public: places reserved for the joint start (homepage counter). */
  reservations = () => this.request<{ startsOn: string | null; count: number }>('GET', '/demo/reservations');
  start = (objectiveCents: number, consentMetrics: boolean, utm: { source?: string; campaign?: string } = {}, emailUpdates = false) =>
    this.request<{ group: Group; day: number; startsOn?: string; reserved?: boolean }>('POST', '/demo/start', { objectiveCents, consentMetrics, utmSource: utm.source, utmCampaign: utm.campaign, emailUpdates });
  payroll = () => this.request<{ accountCents: number; bonusCents: number }>('POST', '/demo/payroll');
  deposit = (amountCents: number) => this.request<{ accountCents: number; savingsCents: number; netTodayCents: number; objectiveReached: boolean }>('POST', '/demo/deposit', { amountCents });
  withdraw = (amountCents: number, reason: string) => this.request<{ accountCents: number; savingsCents: number }>('POST', '/demo/withdraw', { amountCents, reason });
  objective = (objectiveCents: number) => this.request<{ objectiveCents: number; objectiveNextCents: number | null }>('PUT', '/demo/objective', { objectiveCents });
  emails = (enabled: boolean) => this.request<{ emailUpdates: boolean }>('PUT', '/demo/emails', { enabled });
  adStart = (adId: string) => this.request<{ viewId: string; minSeconds: number }>('POST', `/demo/ads/${encodeURIComponent(adId)}/start`);
  adComplete = (adId: string) => this.request<{ adsRemaining: number; poolCents: number }>('POST', `/demo/ads/${encodeURIComponent(adId)}/complete`);
  resolveShock = (fromSavingsCents: number) => this.request<{ accountCents: number; savingsCents: number }>('POST', '/demo/shock/resolve', { fromSavingsCents });
  league = (): Promise<LeagueView | QuarterLeagueView> => this.request('GET', '/demo/league');
  claim = (day: number) => this.request<{ day: number; amountCents: number; claimed: true; txHash: string | null }>('POST', `/demo/claims/${day}`);
  chainTurn = (turn: number) => this.request<{ chainId: string; turn: number }>('POST', '/demo/chain/turn', { turn });
  results = (day: number): Promise<DayResult> => this.request('GET', `/demo/results/${day}`);
  movements = (): Promise<MovementsView> => this.request('GET', '/demo/movements');
  survey = (day: number, answers: Record<string, string>) => this.request<{ saved: number }>('POST', '/demo/survey', { day, answers });
  events = (events: { event: string; props?: Record<string, unknown> }[]) => this.request<{ accepted: number }>('POST', '/events', { events });
  deleteData = () => this.request<{ deleted: true }>('POST', '/demo/delete-data');
  logout = () => this.request<{ authenticated: false }>('POST', '/account/logout');
  account = (): Promise<Account> => this.request('GET', '/account/me');
  referral = (code: string) => this.request<{ invited: number; registered?: number }>('GET', `/waitlist/referral?code=${encodeURIComponent(code)}`);
}
