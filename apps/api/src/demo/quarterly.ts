// Views of the quarterly model (params v3, SPEC.md "Modelo trimestral") for the API: the rules
// the web shows, the participant's standing in the quarter and their stars. Every number comes
// from the params or from the engine's provisional close (CLAUDE.md).

import { divideSlots, playedLeague, roundHalfEven, rungOf } from '@n0loss/league-engine';
import type { CloseMonthOutput, ParticipantState, QuarterlyParams } from '@n0loss/league-engine';
import type { Db } from './db.js';

const BPS = 10_000;

/** What the web needs to explain and show the quarterly model. */
export function quarterlyRules(params: QuarterlyParams): Record<string, unknown> {
  const league = playedLeague(params);
  return {
    monthsPerQuarter: params.quarterly.monthsPerQuarter,
    league: { id: league.id, name: league.name, slotsBps: league.slotsBps, upToCents: league.upToCents },
    leagues: params.leagues,
    rungs: params.quarterly.rungs,
    listonRaiseBps: params.quarterly.listonRaiseBps,
    listonWeightBps: params.quarterly.listonWeightBps,
    weeklyMinBps: params.quarterly.weeklyMinBps,
    sponsorBuysSlots: params.quarterly.sponsorBuysSlots,
    stars: params.stars,
  };
}

/** Stars earned so far, by source, from the stored closes. */
export async function starTotals(db: Db, participantId: string): Promise<Record<string, number>> {
  const rows = await db.query<{ stars: Record<string, number> | null }>('select stars from month_results where participant_id = $1', [participantId]);
  const totals: Record<string, number> = {};
  for (const row of rows) for (const [k, v] of Object.entries(row.stars ?? {})) totals[k] = (totals[k] ?? 0) + Number(v);
  return totals;
}

interface Preview { out: CloseMonthOutput; aliases: Map<string, string> }

/**
 * The quarter as it stands with today's provisional close. On the quarter's last day the engine
 * already decides aspirants and prizes; on the other days, whoever has complied every month so
 * far is on track, and the slots are projected with today's numbers (without the sponsor's).
 */
export async function quarterlyLeagueView(db: Db, params: QuarterlyParams, cohort: { id: string; currentDay: number }, me: string, preview: Preview): Promise<Record<string, unknown>> {
  const q = params.quarterly;
  const day = cohort.currentDay;
  const monthInQuarter = ((day - 1) % q.monthsPerQuarter) + 1;
  const quarter = Math.floor((day - 1) / q.monthsPerQuarter) + 1;
  const closeDay = quarter * q.monthsPerQuarter;
  const league = playedLeague(params);
  const out = preview.out;
  const active = new Set(out.results.map(r => r.participantId));
  const states = out.participants.filter(p => active.has(p.id));
  const mine = out.results.find(r => r.participantId === me) ?? null;
  const myState = out.participants.find(p => p.id === me) ?? null;
  const rungCount = q.rungs.length;

  // On track: every month of the quarter so far complied and, with the months left, a full rung of streak.
  const left = q.monthsPerQuarter - monthInQuarter;
  const firstRung = q.rungs[0]?.fromMonths ?? 0;
  const onTrack = (p: ParticipantState): boolean => {
    const history = p.compliedHistory ?? [];
    const sofar = history.slice(-monthInQuarter);
    return !p.excludedFromPrizes && sofar.length === monthInQuarter && sofar.every(Boolean) && p.streak + left >= firstRung;
  };
  // The rung a participant on track will have at the close if they keep complying.
  const rungAtClose = (p: ParticipantState): number => Math.max(1, rungOf(p.streak + left, q.rungs));
  // The turn before today's close: on a quarter's last day the preview has already moved it.
  const results = new Map(out.results.map(r => [r.participantId, r]));
  const turnOf = (p: ParticipantState): number => results.get(p.id)?.quarter?.quartersWithoutPrize ?? p.quarter?.quartersWithoutPrize ?? 0;
  const candidates = states.filter(onTrack);
  const byRung = Array.from({ length: rungCount }, (_, i) => candidates
    .filter(p => rungAtClose(p) === i + 1)
    .sort((a, b) => turnOf(b) - turnOf(a) || a.joinedDay - b.joinedDay || states.indexOf(a) - states.indexOf(b)));
  const baseSlots = roundHalfEven((states.length * league.slotsBps) / BPS);
  // On the quarter's last day the engine has decided the divisions (sponsor slots included).
  const closeDivisions = out.pool.quarter?.close ? out.pool.quarter.divisions : null;
  const projected = closeDivisions ? closeDivisions.map(d => d.slots) : divideSlots(Math.min(baseSlots, candidates.length), byRung.map(g => g.length));

  let you: Record<string, unknown> | null = null;
  if (mine && myState) {
    const track = onTrack(myState);
    const rung = track ? rungAtClose(myState) : rungOf(myState.streak, q.rungs);
    const group = byRung[rung - 1] ?? [];
    const position = track ? (mine.quarter?.close ? mine.quarter.orderInRung : group.findIndex(p => p.id === me) + 1) : null;
    const qs = myState.quarter;
    you = {
      complied: mine.complied,
      streak: myState.streak,
      rung: rungOf(myState.streak, q.rungs),
      rungAtClose: track ? rung : null,
      compliedMonths: mine.quarter?.compliedMonths ?? 0,
      onTrack: track,
      quartersWithoutPrize: mine.quarter?.quartersWithoutPrize ?? turnOf(myState),
      positionInRung: position,
      rungCandidates: track ? group.length : null,
      projectedRungSlots: track ? (projected[rung - 1] ?? 0) : null,
      slotsIncludeSponsor: closeDivisions !== null,
      recycledCents: mine.quarter?.recycledCents ?? 0,
      liston: {
        baseObjectiveCents: qs?.baseObjectiveCents ?? null,
        targetCents: qs?.baseObjectiveCents ? Math.ceil((qs.baseObjectiveCents * (BPS + q.listonRaiseBps)) / BPS) : null,
        objectiveCents: myState.objectiveCents,
      },
      // Decided by the engine on the quarter's last day.
      aspirant: mine.quarter?.close ? mine.quarter.aspirant : null,
      winner: mine.quarter?.close ? mine.winner : null,
      prizeCents: mine.prizeCents,
      orbitaMonths: mine.quarter?.orbitaMonths ?? 0,
    };
  }

  const last = await db.query<{ quarter: Record<string, unknown> | null; distributed_cents: number; day: number }>(
    "select quarter, distributed_cents, day from pools where cohort_id = $1 and group_name = 'league' and day < $2 and quarter->>'close' = 'true' order by day desc limit 1",
    [cohort.id, day],
  );
  const lastQuarter = last[0]?.quarter ? { ...last[0].quarter, day: Number(last[0].day), distributedCents: Number(last[0].distributed_cents) } : null;

  return {
    model: 'quarterly',
    day,
    quarter,
    monthInQuarter,
    monthsPerQuarter: q.monthsPerQuarter,
    closeDay,
    league: { name: league.name, slotsBps: league.slotsBps },
    you,
    projection: {
      active: states.length,
      onTrack: candidates.length,
      baseSlots,
      rungs: byRung.map((g, i) => ({ rung: i + 1, fromMonths: q.rungs[i]?.fromMonths ?? 0, weight: q.rungs[i]?.weight ?? 0, onTrack: g.length, projectedSlots: projected[i] ?? 0 })),
    },
    quarterPool: out.pool.quarter ?? null,
    pool: out.pool,
    lastQuarter,
    sponsor: params.sponsor.enabled ? { name: params.sponsor.name, monthlyCents: params.sponsor.monthlyCents, buysSlots: q.sponsorBuysSlots } : null,
  };
}
