// Nightly close (SPEC.md, "Cierre nocturno"). Steps 1-5 and 8 run in a single Postgres
// transaction, guarded by close_runs, so a relaunch never duplicates anything: a day already in
// db_done or chain_done is skipped. With testnet on, the same transaction queues step 6 (the
// chain jobs, run by the queue) and step 7 marks chain_done when the last of them is done.

import { closeControlMonth, closeMonth, isQuarterly } from '@n0loss/league-engine';
import { buildTree } from '@n0loss/merkle';
import type { MonthResult } from '@n0loss/league-engine';
import { addDays, awardEmbajadorBadges, buildCloseInputs, closeJobs, daysBetween, dayStart, enqueue, getCohort, loadParams, localDate, moveControlToLeague, openCohorts, recordChallengeDays, simulatedAlias, ttlJob } from '@n0loss/api/demo';
import type { Cohort, Db } from '@n0loss/api/demo';

export type CloseStatus = 'closed' | 'skipped';

const EPOCH_DAYS = 100;

export interface CloseOptions {
  /** Testnet on: queue step 6 of the close (SPEC.md, phase 6). */
  chain?: boolean;
  /** Keep the control group apart even if the params switch the experiment off (tests of the experiment). */
  keepControl?: boolean;
}

export interface CohortCloseReport {
  cohortId: string;
  closedDays: number[];
  /** params v4: Embajador badges given after this night's closes. */
  embajador?: number;
  /** People moved from the control group to the league tonight. */
  movedToLeague?: number;
  error?: string;
}

/** Closes `day` of a cohort. Idempotent: returns 'skipped' if it was already closed. */
export async function closeCohortDay(db: Db, cohortId: string, day: number, now: Date, options: CloseOptions = {}): Promise<CloseStatus> {
  // 1. Mark the run as running (committed, so the API answers 409 meanwhile).
  const previous = await db.query<{ status: string }>('select status from close_runs where cohort_id = $1 and day = $2', [cohortId, day]);
  const status = previous[0]?.status;
  if (status === 'db_done' || status === 'chain_done') return 'skipped';
  await db.query(
    `insert into close_runs (cohort_id, day, status, started_at) values ($1, $2, 'running', $3)
     on conflict (cohort_id, day) do update set status = 'running', started_at = $3, error = null, finished_at = null`,
    [cohortId, day, now],
  );

  try {
    return await db.transaction(async tx => {
      // Same lock as moveControlToLeague, so nobody changes group halfway through a close.
      await tx.query('select 1 from cohorts where id = $1 for update', [cohortId]);
      const locked = await tx.query<{ status: string }>('select status from close_runs where cohort_id = $1 and day = $2 for update', [cohortId, day]);
      if (locked[0]?.status !== 'running') return 'skipped';
      const cohort = await getCohort(tx, cohortId);
      if (!cohort || cohort.closed || cohort.currentDay !== day) return 'skipped';

      // 2-3. Load the state and run the engine.
      const inputs = await buildCloseInputs(tx, cohort, day);
      const league = closeMonth(inputs.league);
      const control = closeControlMonth(inputs.control);
      const params = inputs.params;

      // 4. Persist everything in this transaction.
      if (inputs.newSimulated.length > 0) {
        await tx.query(
          `insert into participants (id, cohort_id, sim_profile, sim_index, alias, group_name, joined_day, objective_cents)
           select x.id, $1, x.sim_profile, x.sim_index, x.alias, 'league', x.joined_day, x.objective_cents
             from jsonb_to_recordset($2::jsonb) as x(id uuid, sim_profile text, sim_index int, alias text, joined_day int, objective_cents int)`,
          [cohort.id, JSON.stringify(inputs.newSimulated.map(p => ({
            id: p.id, sim_profile: p.simProfile, sim_index: p.simIndex, alias: p.alias, joined_day: p.joinedDay, objective_cents: p.objectiveCents,
          })))],
        );
      }

      // v2: simulated participants created by the engine to complete a chain.
      const known = new Set(inputs.league.participants.map(p => p.id));
      const created = league.participants.filter(p => !known.has(p.id));
      if (created.length > 0) {
        await tx.query(
          `insert into participants (id, cohort_id, sim_profile, sim_index, alias, group_name, joined_day, objective_cents)
           select x.id, $1, x.sim_profile, x.sim_index, x.alias, 'league', x.joined_day, x.objective_cents
             from jsonb_to_recordset($2::jsonb) as x(id uuid, sim_profile text, sim_index int, alias text, joined_day int, objective_cents int)`,
          [cohort.id, JSON.stringify(created.map(p => ({
            id: p.id, sim_profile: p.simProfile, sim_index: p.simIndex, alias: simulatedAlias(cohort.seed, p.simIndex ?? 0),
            joined_day: p.joinedDay, objective_cents: p.objectiveCents,
          })))],
        );
      }

      const activeLeague = new Set(league.results.map(r => r.participantId));
      const activeControl = new Set(control.results.map(r => r.participantId));
      const states = [
        ...league.participants.map(p => ({ p, net: activeLeague.has(p.id) ? p.netHistoryCents[p.netHistoryCents.length - 1] ?? null : null })),
        ...control.participants.map(p => ({ p, net: activeControl.has(p.id) ? p.netHistoryCents[p.netHistoryCents.length - 1] ?? null : null })),
      ];
      await tx.query(
        `update participants t set shares = x.shares, streak = x.streak, best_avg3_cents = x.best_avg3, max_savings_cents = x.max_savings,
                achievements = x.achievements, complied_history = x.complied_history,
                streak_grace_quarter = x.streak_grace_quarter, comeback_quarter = x.comeback_quarter, quarter_state = x.quarter_state,
                net_history_cents = case when x.net is null then t.net_history_cents else array_append(t.net_history_cents, x.net) end
           from jsonb_to_recordset($1::jsonb) as x(id uuid, shares numeric, streak int, best_avg3 numeric, max_savings numeric, achievements text[], net int,
                complied_history boolean[], streak_grace_quarter int, comeback_quarter int, quarter_state jsonb)
          where t.id = x.id`,
        [JSON.stringify(states.map(({ p, net }) => ({
          id: p.id, shares: p.shares, streak: p.streak, best_avg3: p.bestAvg3Cents, max_savings: p.maxSavingsCents, achievements: p.achievements, net,
          complied_history: p.compliedHistory ?? [], streak_grace_quarter: p.streakGraceQuarter ?? null, comeback_quarter: p.comebackQuarter ?? null,
          quarter_state: p.quarter ?? null,
        })))],
      );

      const start = dayStart(cohort, day, params);
      const completionAt = (r: MonthResult): string | null =>
        r.completionHour === null ? null : new Date(start.getTime() + r.completionHour * 3_600_000).toISOString();
      const resultRows = [
        ...league.results.map(r => ({
          participant_id: r.participantId, net_cents: r.netCents, savings_cents: r.savingsCents, complied: r.complied,
          completion_at: completionAt(r), pts_constancy: r.ptsConstancy, pts_improvement: r.ptsImprovement, pts_streak: r.ptsStreak,
          pts_total: r.ptsTotal, rank: r.rank, tier: r.tier, winner: r.winner, prize_cents: r.prizeCents, emblems: r.emblems,
          achievements: r.newAchievements, challenge_done: r.challengeDone, in_league: r.inLeague, maintenance: r.maintenance, queued: r.queued, chain: r.chain,
          quarter: r.quarter ?? null, stars: r.stars ?? null,
        })),
        ...control.results.map(r => ({
          participant_id: r.participantId, net_cents: r.netCents, savings_cents: r.savingsCents, complied: r.complied,
          completion_at: null, pts_constancy: 0, pts_improvement: 0, pts_streak: 0, pts_total: 0, rank: null, tier: null,
          winner: false, prize_cents: 0, emblems: {}, achievements: [], challenge_done: false, in_league: true, maintenance: false, queued: false, chain: null,
          quarter: null, stars: null,
        })),
      ];
      await tx.query(
        `insert into month_results (participant_id, day, net_cents, savings_cents, complied, completion_at, pts_constancy, pts_improvement,
                                    pts_streak, pts_total, rank, tier, winner, prize_cents, emblems, achievements, challenge_done,
                                    in_league, maintenance, queued, chain, quarter, stars)
         select x.participant_id, $1, x.net_cents, x.savings_cents, x.complied, x.completion_at, x.pts_constancy, x.pts_improvement,
                x.pts_streak, x.pts_total, x.rank, x.tier, x.winner, x.prize_cents, x.emblems, x.achievements, x.challenge_done,
                x.in_league, x.maintenance, x.queued, x.chain, x.quarter, x.stars
           from jsonb_to_recordset($2::jsonb) as x(participant_id uuid, net_cents int, savings_cents numeric, complied boolean,
                completion_at timestamptz, pts_constancy numeric, pts_improvement numeric, pts_streak numeric, pts_total numeric,
                rank int, tier int, winner boolean, prize_cents int, emblems jsonb, achievements text[], challenge_done boolean,
                in_league boolean, maintenance boolean, queued boolean, chain jsonb, quarter jsonb, stars jsonb)`,
        [day, JSON.stringify(resultRows)],
      );

      const epoch = cohort.seq * EPOCH_DAYS + day;
      await tx.query(
        `insert into pools (cohort_id, group_name, day, yield_cents, ads_cents, sponsor_cents, carry_in_cents, total_cents,
                            distributed_cents, carry_out_cents, treasury_cents, loss_cents, epoch, chains_cents, chain_leftover_cents, quarter)
         values ($1, 'league', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $16, $17, $18),
                ($1, 'control', $2, $13, 0, 0, 0, $13, 0, $13, $14, $15, null, 0, 0, null)`,
        [cohort.id, day, league.pool.yieldCents, league.pool.adsCents, league.pool.sponsorCents, league.pool.carryInCents,
          league.pool.totalCents, league.pool.distributedCents, league.pool.carryOutCents, league.treasuryCents, league.lossCents, epoch,
          control.unsharedPoolCents, control.treasuryCents, control.lossCents, league.pool.chainsCents, league.pool.chainLeftoverCents,
          league.pool.quarter ? JSON.stringify(league.pool.quarter) : null],
      );
      // v2: chains and queue as the engine leaves them (Infinity hours are stored as null).
      await tx.query('insert into cohort_chain_state (cohort_id, day, chains, queue) values ($1, $2, $3, $4)', [
        cohort.id, day, JSON.stringify(league.chains), JSON.stringify(league.chainQueue),
      ]);
      for (const [group, vault] of [['league', league.vault], ['control', control.vault]] as const) {
        await tx.query(
          `insert into cohort_vault_state (cohort_id, group_name, day, assets_cents, total_shares, high_water_price, loss_mode)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [cohort.id, group, day, vault.assetsCents, vault.shares, vault.highWaterPrice, vault.lossMode],
        );
      }

      // One claim per real participant who collects: league prize plus chain payout. Leaf indexes follow the Merkle leaves.
      const leafIndex = new Map(league.merkleLeaves.map(l => [l.account, l.index]));
      const claims = league.results
        .map(r => {
          const chain = r.chain?.payoutCents ?? 0;
          return { r, cents: r.prizeCents + chain, source: r.prizeCents > 0 && chain > 0 ? 'both' : chain > 0 ? 'chain' : 'league' };
        })
        .filter(({ r, cents }) => cents > 0 && inputs.meta.get(r.participantId)?.simulated === false)
        .map(({ r, cents, source }, i) => {
          const account = inputs.league.participants.find(p => p.id === r.participantId)?.stellarAccount ?? null;
          return { participant_id: r.participantId, amount_cents: cents, leaf_index: account ? (leafIndex.get(account) ?? i) : i, source };
        });
      if (claims.length > 0) {
        await tx.query(
          `insert into claims (participant_id, day, amount_cents, leaf_index, source)
           select x.participant_id, $1, x.amount_cents, x.leaf_index, x.source
             from jsonb_to_recordset($2::jsonb) as x(participant_id uuid, amount_cents int, leaf_index int, source text)`,
          [day, JSON.stringify(claims)],
        );
      }

      // The Merkle tree of the real leaves (packages/merkle, same encoding as LeaguePool): root in
      // the pool row, each proof in its claim.
      if (league.merkleLeaves.length > 0) {
        const tree = buildTree(league.merkleLeaves.map(l => ({ index: l.index, account: l.account, amount: l.amountStroops })));
        await tx.query("update pools set merkle_root = $3 where cohort_id = $1 and group_name = 'league' and day = $2", [cohort.id, day, tree.root.toString('hex')]);
        const byAccount = new Map(inputs.league.participants.filter(p => p.stellarAccount).map(p => [p.stellarAccount, p.id]));
        for (const leaf of league.merkleLeaves) {
          await tx.query('update claims set leaf_index = $3, proof = $4, on_chain = true, account = $5 where participant_id = $1 and day = $2', [
            byAccount.get(leaf.account), day, leaf.index, tree.proof(leaf.index).map(p => p.toString('hex')), leaf.account,
          ]);
        }
      }
      // 6 (queued). The testnet side of the close, in order, run by the chain queue.
      if (options.chain) {
        const lossDay = params.events.shocks.some(s => s.type === 'vault_loss' && s.day === day);
        await enqueue(tx, closeJobs(cohort.id, day, lossDay, league.merkleLeaves.length > 0), now);
      }

      // 8. Objective decreases take effect from the next day; advance the day or close the cohort.
      await tx.query(
        `update participants p set objective_cents = d.objective_next_cents from demo_profiles d
          where d.cohort_id = $1 and d.objective_next_cents is not null and p.cohort_id = d.cohort_id and p.user_id = d.user_id`,
        [cohort.id],
      );
      await tx.query('update demo_profiles set objective_cents = objective_next_cents, objective_next_cents = null where cohort_id = $1 and objective_next_cents is not null', [cohort.id]);
      const last = day >= params.demo.days;
      await tx.query('update cohorts set current_day = $2, closed = $3 where id = $1', [cohort.id, last ? day : day + 1, last]);
      if (last) await tx.query('update demo_profiles set finished_at = $2 where cohort_id = $1 and finished_at is null', [cohort.id, now]);

      // 5. db_done: from here the web shows the result.
      await tx.query("update close_runs set status = 'db_done', finished_at = $3 where cohort_id = $1 and day = $2", [cohort.id, day, now]);
      return 'closed';
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.query("update close_runs set status = 'failed', error = $3, finished_at = $4 where cohort_id = $1 and day = $2", [cohortId, day, message, now]);
    throw err;
  }
}

/** Is `day` of the cohort over at `now` (its local date has passed)? */
export function isDayOver(cohort: Cohort, day: number, now: Date): boolean {
  const timeZone = loadParams(cohort.paramsVersion).demo.timezone;
  return daysBetween(addDays(cohort.startDate, day - 1), localDate(now, timeZone)) >= 1;
}

/**
 * Closes every open cohort up to `now`, catching up on missed nights. A failure in
 * one cohort does not stop the others.
 */
export async function runNightlyClose(db: Db, now: Date, options: CloseOptions = {}): Promise<CohortCloseReport[]> {
  const reports: CohortCloseReport[] = [];
  // Idempotency keys are kept a week: enough for any retry.
  await db.query('delete from idempotency_keys where created_at < $1', [new Date(now.getTime() - 7 * 86_400_000)]);
  const open = await openCohorts(db);
  if (options.chain) {
    // The keeper extends the life of the open cohorts' vaults every night (SPEC.md, "Cierre nocturno").
    const vaults = await db.query<{ vault_contract: string | null; control_vault_contract: string | null }>(
      'select vault_contract, control_vault_contract from cohorts where not closed',
    );
    const contracts = vaults.flatMap(v => [v.vault_contract, v.control_vault_contract]).filter((c): c is string => Boolean(c));
    await enqueue(db, [ttlJob(now.toISOString().slice(0, 10), contracts)], now);
  }
  for (const initial of open) {
    const report: CohortCloseReport = { cohortId: initial.id, closedDays: [] };
    reports.push(report);
    if (!options.keepControl) {
      // Before closing, so the day that ends already counts in the league. If it fails, the day
      // closes as always and the move is tried again the next night.
      try {
        const moved = await moveControlToLeague(db, initial.id, now, options);
        if (moved > 0) report.movedToLeague = moved;
      } catch (err) {
        console.error('[close] moveControlToLeague', err instanceof Error ? err.message : err);
      }
    }
    try {
      let cohort: Cohort | null = initial;
      while (cohort && !cohort.closed && isDayOver(cohort, cohort.currentDay, now)) {
        const day = cohort.currentDay;
        if ((await closeCohortDay(db, cohort.id, day, now, options)) === 'closed') report.closedDays.push(day);
        const next: Cohort | null = await getCohort(db, cohort.id);
        if (!next || next.currentDay === day) break;
        cohort = next;
      }
      // params v4: whoever invited someone who has now complied enough months gets Embajador.
      const params = loadParams(initial.paramsVersion);
      if (report.closedDays.length > 0 && isQuarterly(params) && params.badges) {
        const given = await awardEmbajadorBadges(db, initial.id, params.badges.embajadorMonths, now);
        if (given > 0) report.embajador = given;
      }
    } catch (err) {
      report.error = err instanceof Error ? err.message : String(err);
    }
  }
  // Valid invitations. The months are already closed: a failure here is retried the next night.
  try {
    await recordChallengeDays(db, now);
  } catch (err) {
    console.error('[close] recordChallengeDays', err instanceof Error ? err.message : err);
  }
  return reports;
}
