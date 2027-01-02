// Moves the control group into the league (SPEC.md, "Grupo de control"): while the experiment is
// off (controlShareBps = 0), the nightly close calls it before closing the day, so that day already
// counts in the league. Savings keep their value, and the closed months are replayed with the
// league engine so that the streak, the quarter and the stars are the ones they would have had.

import { closeMonth, deposit, emptyQuarterState, emptyVault, isQuarterly, sharePrice } from '@n0loss/league-engine';
import type { MonthResult, ParticipantState, QuarterlyParams } from '@n0loss/league-engine';
import { enqueue, groupMoveJobs } from './chain.js';
import type { Db } from './db.js';
import type { Cohort } from './store.js';
import { cohortParams, dayActivity, getCohort, loadParticipants, vaultAt } from './store.js';

/** Closes again, alone and without prizes, the months a participant closed in the control group. */
async function replay(db: Db, cohort: Cohort, params: QuarterlyParams, member: ParticipantState): Promise<{ state: ParticipantState; results: MonthResult[] }> {
  const closed = await db.query<{ day: number; net_cents: number; complied: boolean }>(
    'select day, net_cents, complied from month_results where participant_id = $1 order by day', [member.id]);
  let state: ParticipantState = { ...member, shares: 0, streak: 0, netHistoryCents: [], compliedHistory: [], achievements: [], maxSavingsCents: 0, quarter: emptyQuarterState() };
  let vault = emptyVault();
  const results: MonthResult[] = [];
  for (const month of closed) {
    const day = Number(month.day);
    const activity = (await dayActivity(db, cohort, 'control', day, params))[member.id];
    // The objective of each past day is not stored: a complied month proves it was not above the net.
    const objectiveCents = month.complied ? Math.min(member.objectiveCents, Math.max(params.caps.minObjectiveCents, Number(month.net_cents))) : member.objectiveCents;
    const out = closeMonth({
      params, cohort: { id: cohort.id, seed: cohort.seed, day }, vault, participants: [{ ...state, objectiveCents }], realActivity: activity ? { [member.id]: activity } : {},
    });
    state = out.participants[0] ?? state;
    vault = out.vault;
    results.push(...out.results);
  }
  return { state: { ...state, objectiveCents: member.objectiveCents }, results };
}

/** Moves the control group of an open cohort. Returns how many people moved; safe to repeat. */
export async function moveControlToLeague(db: Db, cohortId: string, now: Date, options: { chain?: boolean } = {}): Promise<number> {
  return db.transaction(async tx => {
    // The close takes the same lock: they never run at the same time on a cohort.
    await tx.query('select 1 from cohorts where id = $1 for update', [cohortId]);
    const cohort = await getCohort(tx, cohortId);
    if (!cohort || cohort.closed) return 0;
    const params = cohortParams(cohort);
    if (!isQuarterly(params) || params.demo.controlShareBps !== 0) return 0;
    const members = (await loadParticipants(tx, cohort.id, 'control')).filter(p => p.userId !== null);
    if (members.length === 0) return 0;

    const lastClosed = cohort.currentDay - 1;
    let control = await vaultAt(tx, cohort.id, 'control', lastClosed);
    let league = await vaultAt(tx, cohort.id, 'league', lastClosed);
    const controlPrice = sharePrice(control);
    for (const p of members) {
      // Whole cents, as every movement: the fraction of a cent stays in the vault it leaves.
      const value = Math.min(control.assetsCents, Math.floor(p.shares * controlPrice + 1e-6));
      control = { ...control, assetsCents: control.assetsCents - value, shares: Math.max(0, control.shares - p.shares) };
      const minted = deposit(league, value);
      league = minted.vault;

      const { state, results } = await replay(tx, cohort, params, p);
      await tx.query(
        `update participants set group_name = 'league', league_from_day = $2, shares = $3, streak = $4, complied_history = $5, quarter_state = $6, achievements = $7
          where id = $1`,
        [p.id, cohort.currentDay, minted.shares, state.streak, state.compliedHistory ?? [], JSON.stringify(state.quarter ?? emptyQuarterState()), state.achievements],
      );
      await tx.query("update demo_profiles set experiment_group = 'league' where user_id = $1", [p.userId]);
      for (const r of results) {
        await tx.query('update month_results set quarter = $3, stars = $4, achievements = $5 where participant_id = $1 and day = $2', [
          p.id, r.day, JSON.stringify(r.quarter ?? null), JSON.stringify(r.stars ?? null), r.newAchievements,
        ]);
      }
      if (options.chain) {
        // What was queued before the move belongs to the control vault; today's net is already there.
        await tx.query(
          "update chain_jobs set payload = payload || '{\"group\":\"control\"}'::jsonb where status <> 'done' and kind in ('vault_deposit', 'vault_withdraw') and payload->>'participantId' = $1",
          [p.id],
        );
        const today = (await tx.query<{ net: string | number }>(
          `select coalesce(sum(case when kind = 'deposit' then cents else -cents end), 0) as net from movements
            where participant_id = $1 and day = $2 and kind in ('deposit', 'withdrawal')`, [p.id, cohort.currentDay]))[0];
        const cents = value + Number(today?.net ?? 0);
        if (cents > 0) await enqueue(tx, groupMoveJobs(p.id, cents), now);
      }
    }
    if (lastClosed >= 1) {
      for (const [group, v] of [['control', control], ['league', league]] as const) {
        await tx.query('update cohort_vault_state set assets_cents = $4, total_shares = $5 where cohort_id = $1 and group_name = $2 and day = $3', [
          cohort.id, group, lastClosed, v.assetsCents, v.shares,
        ]);
      }
    }
    return members.length;
  });
}
