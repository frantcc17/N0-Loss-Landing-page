// The control group goes into the league (SPEC.md, "Sin grupo de control"): two people who did
// exactly the same, one in each group, must end up the same after the move, on paper and on testnet.
import { randomBytes } from 'node:crypto';
import {
  assignGroup, claimPayroll, deleteMyData, getDemoProfile, getLeague, getResults, getState, getVerification, loadParams, localMidnight,
  makeDeposit, moveControlToLeague, processChainJobs, startDemo,
} from '@n0loss/api/demo';
import type { ChainDeps, Db, DemoDeps } from '@n0loss/api/demo';
import { FakeGateway, centsToUnits } from '@n0loss/stellar-client';
import { beforeAll, describe, expect, it } from 'vitest';
import { runNightlyClose } from '../src/close.js';
import { createAccounts, createTestDatabase } from '../src/simulate.js';

const START = '2027-02-15';
const at = (day: number, hours: number): Date => new Date(localMidnight(START, 'Europe/Madrid').getTime() + ((day - 1) * 24 + hours) * 3_600_000);

interface World { db: Db; deps: DemoDeps; league: number; control: number; gateway: FakeGateway; chain: ChainDeps; setNow: (d: Date) => void; run: () => Promise<unknown> }

/** A cohort born with the experiment on: the first account in the league, the second in control. */
async function world(paramsVersion: 'v2' | 'v4' = 'v4'): Promise<World> {
  const db = await createTestDatabase();
  const [league = 0, control = 0] = await createAccounts(db, 2);
  const params = loadParams(paramsVersion);
  let seed = 1;
  while (!(assignGroup(String(seed), league, params, 5000) === 'league' && assignGroup(String(seed), control, params, 5000) === 'control')) seed += 1;
  let now = at(1, 9);
  const gateway = new FakeGateway({ now: () => Math.floor(now.getTime() / 1000) });
  const chain: ChainDeps = { gateway, encryptionKey: randomBytes(32) };
  const deps: DemoDeps = { db, now: () => now, eventSalt: 's', adminEmails: [], newSeed: () => String(seed), controlShareBps: 5000, paramsVersion, chain };
  for (const id of [league, control]) await startDemo(deps, id, { objectiveCents: 3000, consentMetrics: false });
  const run = (): Promise<unknown> => processChainJobs(db, chain, { now: () => now });
  return { db, deps, league, control, gateway, chain, setNow: d => { now = d; }, run };
}

async function save(w: World, day: number, cents: number, who = [w.league, w.control]): Promise<void> {
  w.setNow(at(day, 10));
  for (const id of who) {
    await claimPayroll(w.deps, id);
    if (cents > 0) await makeDeposit(w.deps, id, cents);
  }
}
const cohortId = async (w: World): Promise<string> => (await w.db.query<{ id: string }>('select id from cohorts'))[0]?.id ?? '';
const savingsOf = async (w: World, id: number): Promise<number> => ((await getState(w.deps, id)).savings as { valueCents: number }).valueCents;
const close = (w: World, day: number, keepControl = false) => {
  w.setNow(at(day + 1, 0.1));
  return runNightlyClose(w.db, at(day + 1, 0.1), { chain: true, keepControl });
};
const vaults = async (db: Db): Promise<Record<string, number>> => Object.fromEntries((await db.query<{ group_name: string; assets_cents: string }>(
  'select distinct on (group_name) group_name, assets_cents from cohort_vault_state order by group_name, day desc')).map(r => [r.group_name, Number(r.assets_cents)]));

describe('the control group moves into the league', () => {
  let w: World;
  let before: { savings: number; vaults: Record<string, number>; verify: unknown };

  beforeAll(async () => {
    w = await world();
    await save(w, 1, 5000);
    await close(w, 1, true);
    await save(w, 2, 4000);
    before = { savings: await savingsOf(w, w.control), vaults: await vaults(w.db), verify: await getVerification(w.deps, '1', 1) };
  }, 120_000);

  it('starts from someone without a league', async () => {
    expect((await getDemoProfile(w.db, w.control))?.group).toBe('control');
    expect(before.savings).toBeGreaterThanOrEqual(9000);
  });

  it('moves without creating or losing money, keeping the savings to the cent', async () => {
    expect(await moveControlToLeague(w.db, await cohortId(w), at(2, 12), { chain: true })).toBe(1);
    const state = await getState(w.deps, w.control);
    expect(state).toMatchObject({ group: 'league', leagueFromDay: 2 });
    expect(Math.abs(await savingsOf(w, w.control) - before.savings)).toBeLessThanOrEqual(1);
    const after = await vaults(w.db);
    expect((after.control ?? 0) + (after.league ?? 0)).toBeCloseTo((before.vaults.control ?? 0) + (before.vaults.league ?? 0), 6);
    expect((await getState(w.deps, w.league)).leagueFromDay).toBeNull();
  });

  it('does nothing the second time', async () => {
    const now = await vaults(w.db);
    expect(await moveControlToLeague(w.db, await cohortId(w), at(2, 12), { chain: true })).toBe(0);
    expect(await vaults(w.db)).toEqual(now);
  });

  it('leaves the public verification of the closed day as it was', async () => {
    expect(await getVerification(w.deps, '1', 1)).toEqual(before.verify);
  });

  it('has the streak, the quarter and the stars of who did the same in the league', async () => {
    const [a, b] = [await getLeague(w.deps, w.league), await getLeague(w.deps, w.control)];
    expect(b.streak).toBe(a.streak);
    expect(b.quarter).toEqual(a.quarter);
    const rows = await w.db.query<{ streak: number; complied_history: boolean[]; quarter_state: unknown }>(
      'select streak, complied_history, quarter_state from participants where user_id is not null order by user_id');
    expect(rows[1]).toEqual(rows[0]);
    const [ra, rb] = [await getResults(w.deps, w.league, 1), await getResults(w.deps, w.control, 1)];
    expect(rb.stars).toEqual(ra.stars);
  });

  it('closes the quarter in the league, as an aspirant like the other one', async () => {
    expect((await close(w, 2))[0]?.movedToLeague ?? 0).toBe(0);
    await save(w, 3, 4000);
    await close(w, 3);
    const rows = await w.db.query<{ group_name: string; complied: boolean; aspirant: boolean }>(
      `select p.group_name, r.complied, (r.quarter->>'aspirant')::boolean as aspirant from month_results r join participants p on p.id = r.participant_id
        where r.day = 3 and p.user_id is not null order by p.user_id`);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual(rows[0]);
    expect(rows[1]).toMatchObject({ group_name: 'league', complied: true });
  });
});

describe('on testnet', () => {
  it('takes the savings out of one vault and into the other, also what was still queued', async () => {
    const w = await world();
    await w.run();
    await save(w, 1, 5000);
    await w.run();
    await close(w, 1, true);
    await w.run();
    await save(w, 2, 4000); // left in the queue when the move comes
    const report = await close(w, 2);
    expect(report[0]?.movedToLeague).toBe(1);
    for (let i = 1; i <= 6; i += 1) {
      w.setNow(at(3, i));
      await w.run();
    }
    const bad = await w.db.query("select kind, status, last_error from chain_jobs where status <> 'done'");
    expect(bad).toEqual([]);
    expect((await w.db.query<{ kind: string }>("select kind from chain_jobs where kind like 'group_%' order by id")).map(j => j.kind)).toEqual(['group_exit', 'group_enter']);
    const cohort = (await w.db.query<{ vault_contract: string; control_vault_contract: string }>('select vault_contract, control_vault_contract from cohorts'))[0];
    // Only the seed deposit (1 nEUR) and, at most, cents of yield remain in the control vault.
    const left = await w.gateway.vaultTotalAssets(cohort?.control_vault_contract ?? '');
    expect(left >= centsToUnits(99) && left < centsToUnits(200)).toBe(true);
    expect(await w.gateway.vaultTotalAssets(cohort?.vault_contract ?? '')).toBeGreaterThan(centsToUnits(18_000));
  }, 120_000);
});

describe('who does not move', () => {
  it('new accounts never go to control', () => {
    const params = loadParams('v4');
    for (let id = 1; id <= 500; id += 1) expect(assignGroup('7', id, params)).toBe('league');
  });

  it('someone who deleted their data stays where they were', async () => {
    const w = await world();
    await save(w, 1, 3000);
    await close(w, 1, true);
    w.setNow(at(2, 10));
    await deleteMyData(w.deps, w.control);
    expect(await moveControlToLeague(w.db, await cohortId(w), at(2, 11))).toBe(0);
  }, 60_000);

  it('a monthly cohort keeps the experiment it was born with', async () => {
    const w = await world('v2');
    await save(w, 1, 3000);
    expect((await close(w, 1))[0]?.movedToLeague ?? 0).toBe(0);
    expect((await getDemoProfile(w.db, w.control))?.group).toBe('control');
  }, 60_000);

  it('if the move fails, the day closes as always and nothing is half moved', async () => {
    const w = await world();
    await save(w, 1, 3000);
    await w.db.query("alter table participants add constraint no_move check (league_from_day is null)");
    const report = await close(w, 1);
    expect(report).toHaveLength(1);
    expect((await getDemoProfile(w.db, w.control))?.group).toBe('control');
    expect((await getResults(w.deps, w.control, 1)).complied).toBe(true);
    await w.db.query('alter table participants drop constraint no_move');
    await save(w, 2, 3000);
    expect((await close(w, 2))[0]?.movedToLeague).toBe(1);
  }, 60_000);
});
