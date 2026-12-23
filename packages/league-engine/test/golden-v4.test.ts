// Golden test of the quarterly model (params v4): the whole 30-day challenge with 1,000 simulated
// participants, sponsor and the day-22 loss, must match reference/sim_reference_v3.py with use_params("v4") to the cent.
// Fixture regenerated with: python3 reference/make_golden_v4.py 7
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { closeMonth, createSimulatedParticipants } from '../src/close-month.js';
import type { CloseMonthOutput, ParticipantState } from '../src/close-month.js';
import { parseParams } from '../src/params.js';
import type { QuarterlyParams } from '../src/params.js';
import { getProfile } from '../src/profiles.js';
import { emptyStars } from '../src/quarterly.js';
import type { StarKey, StarsBySource } from '../src/quarterly.js';
import { emptyVault, sharePrice } from '../src/vault.js';

interface GoldenAgent { profile: string; prizeCents: number; quartersWon: number; streak: number; balanceCents: number; stars: StarsBySource }
interface GoldenQuarter { quarter: number; poolCents: number; aspirants: number; baseSlots: number; extraSlots: number; winners: number; distributedCents: number; divisions: { rung: number; aspirants: number; slots: number }[] }
interface Golden {
  agents: GoldenAgent[];
  monthly: { month: number; active: number; complied: number; poolCents: number }[];
  quarters: GoldenQuarter[];
  vault: { assetsCents: number; carryCents: number; treasuryCents: number };
}

const root = fileURLToPath(new URL('../../../', import.meta.url));
const golden = JSON.parse(readFileSync(new URL('./fixtures/golden_v4_s7.json', import.meta.url), 'utf8')) as Golden;
const params = parseParams(JSON.parse(readFileSync(`${root}config/params.v4.json`, 'utf8'))) as QuarterlyParams;

interface Season { outputs: CloseMonthOutput[]; participants: ParticipantState[]; treasuryCents: number }
let season: Season;

beforeAll(() => {
  let participants = createSimulatedParticipants(params.demo.participantsPerLeague);
  let vault = emptyVault();
  let carry = 0;
  let treasuryCents = 0;
  const outputs: CloseMonthOutput[] = [];
  for (let day = 1; day <= params.demo.days; day += 1) {
    const out = closeMonth({ params, cohort: { id: 'golden', seed: '7', day }, vault, participants, realActivity: {}, carryInCents: carry });
    outputs.push(out);
    participants = out.participants;
    vault = out.vault;
    carry = out.pool.carryOutCents;
    treasuryCents += out.treasuryCents;
  }
  season = { outputs, participants, treasuryCents };
});

describe('golden v4: reference/sim_reference_v3.py with use_params("v4"), seed 7, 30 days, 1,000 participants', () => {
  it('has the same participants and profiles', () => {
    expect(season.participants.map(p => getProfile(p.simProfile ?? 'constant').label)).toEqual(golden.agents.map(a => a.profile));
  });

  it('matches active, compliance and the pool every month', () => {
    golden.monthly.forEach((g, i) => {
      const out = season.outputs[i];
      expect({ month: g.month, active: out?.results.length, complied: out?.results.filter(r => r.complied).length, poolCents: out?.pool.totalCents })
        .toEqual(g);
    });
  });

  it('matches every quarter: aspirants, slots, divisions, winners and what is paid', () => {
    for (const g of golden.quarters) {
      const out = season.outputs[g.quarter * params.quarterly.monthsPerQuarter - 1];
      const q = out?.pool.quarter;
      expect({
        quarter: q?.quarter, poolCents: out?.pool.totalCents, aspirants: q?.aspirants, baseSlots: q?.baseSlots, extraSlots: q?.extraSlots,
        winners: q?.winners, distributedCents: out?.pool.distributedCents, divisions: q?.divisions,
      }).toEqual(g);
    }
  });

  it('matches every participant to the cent: prizes, quarters won, streak, balance and stars', () => {
    const price = sharePrice(season.outputs[season.outputs.length - 1]?.vault ?? emptyVault());
    const prizes = new Map<string, { cents: number; won: number; stars: StarsBySource }>();
    for (const out of season.outputs) {
      for (const r of out.results) {
        const p = prizes.get(r.participantId) ?? { cents: 0, won: 0, stars: emptyStars(params.stars) };
        p.cents += r.prizeCents;
        p.won += r.winner ? 1 : 0;
        for (const [k, v] of Object.entries(r.stars ?? {})) p.stars[k as StarKey] = (p.stars[k as StarKey] ?? 0) + (v ?? 0);
        prizes.set(r.participantId, p);
      }
    }
    const agents = season.participants.map(p => ({
      profile: getProfile(p.simProfile ?? 'constant').label,
      prizeCents: prizes.get(p.id)?.cents ?? 0,
      quartersWon: prizes.get(p.id)?.won ?? 0,
      streak: p.streak,
      balanceCents: Math.floor(p.shares * price),
      stars: prizes.get(p.id)?.stars,
    }));
    expect(agents).toEqual(golden.agents);
  });

  it('ends with the same vault, carry and treasury', () => {
    const last = season.outputs[season.outputs.length - 1];
    expect({ assetsCents: last?.vault.assetsCents, carryCents: last?.pool.carryOutCents, treasuryCents: season.treasuryCents }).toEqual(golden.vault);
  });
});
