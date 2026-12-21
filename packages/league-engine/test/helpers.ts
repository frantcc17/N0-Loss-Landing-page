import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { closeMonth, createSimulatedParticipants, sharedRng } from '../src/close-month.js';
import type { EmblemsBySource, MonthResult, ParticipantState } from '../src/close-month.js';
import { parseParams } from '../src/params.js';
import type { MonthlyParams as Params } from '../src/params.js';
import { getProfile } from '../src/profiles.js';
import { Pcg64 } from '../src/rng.js';
import { emptyVault, sharePrice } from '../src/vault.js';
import type { VaultState } from '../src/vault.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));

/** The versioned parameters, read from config/params.v1.json. */
export function loadParams(): Params {
  return parseParams(JSON.parse(readFileSync(`${root}config/params.v1.json`, 'utf8'))) as Params;
}

/** Parameters as the reference uses them: no sponsor and no scripted loss. */
export function referenceParams(): Params {
  const params = structuredClone(loadParams());
  params.sponsor.enabled = false;
  params.events.shocks = params.events.shocks.filter(s => s.type !== 'vault_loss');
  return params;
}

export interface AgentTotals {
  profile: string;
  prizeCents: number;
  balanceCents: number;
  monthsWon: number;
  monthsTier1: number;
  emblems: EmblemsBySource;
}

export interface SeasonRun {
  agents: AgentTotals[];
  monthly: { month: number; active: number; complied: number; winners: number; poolCents: number; results: MonthResult[] }[];
  vault: VaultState;
  participants: ParticipantState[];
}

/** Runs `months` closes of a 1,000-person league with one shared seeded stream, like the reference. */
export function runReferenceSeason(seed: number, months: number, params: Params = referenceParams()): SeasonRun {
  const rng = sharedRng(new Pcg64(BigInt(seed)));
  let participants = createSimulatedParticipants(params.demo.participantsPerLeague);
  let vault = emptyVault();
  let carryInCents = 0;
  const totals = new Map<string, AgentTotals>();
  for (const p of participants) {
    totals.set(p.id, {
      profile: getProfile(p.simProfile ?? 'constant').label,
      prizeCents: 0,
      balanceCents: 0,
      monthsWon: 0,
      monthsTier1: 0,
      emblems: { aspirant: 0, constancy: 0, improvement: 0, streak: 0, challenge: 0, achievements: 0, comeback: 0 },
    });
  }
  const monthly: SeasonRun['monthly'] = [];
  for (let day = 1; day <= months; day += 1) {
    const out = closeMonth({
      params,
      cohort: { id: 'golden', seed: String(seed), day },
      vault,
      participants,
      realActivity: {},
      carryInCents,
      rng,
      completionWindowHours: 30,
    });
    vault = out.vault;
    participants = out.participants;
    carryInCents = out.pool.carryOutCents;
    for (const r of out.results) {
      const t = totals.get(r.participantId);
      if (!t) continue;
      t.prizeCents += r.prizeCents;
      if (r.winner) t.monthsWon += 1;
      if (r.tier === 1) t.monthsTier1 += 1;
      for (const key of Object.keys(t.emblems) as (keyof EmblemsBySource)[]) t.emblems[key] += r.emblems[key];
    }
    monthly.push({
      month: day,
      active: out.results.length,
      complied: out.results.filter(r => r.complied).length,
      winners: out.results.filter(r => r.winner).length,
      poolCents: out.pool.totalCents,
      results: out.results,
    });
  }
  const price = sharePrice(vault);
  for (const p of participants) {
    const t = totals.get(p.id);
    if (t) t.balanceCents = p.shares * price;
  }
  return { agents: [...totals.values()], monthly, vault, participants };
}
