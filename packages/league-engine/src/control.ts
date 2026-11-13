// closeControlMonth: the money part of a close for the control group (SPEC.md,
// "Grupo de control"). Same yield, scripted loss and movements as the league,
// but no ranking, prizes, emblems, achievements or challenge. The 30% of the
// yield goes to a pool that is never distributed, so savings grow at the same
// rate as in the league group.

import type { DayActivity, ParticipantState } from './close-month.js';
import type { Params } from './params.js';
import { applyLoss, applyYield, deposit, sharePrice, withdraw } from './vault.js';
import type { VaultState } from './vault.js';

/** A balance within one cent of the cap counts as being at the cap (same rule as the league). */
const CAP_TOLERANCE_CENTS = 1;

export interface ControlMonthResult {
  participantId: string;
  day: number;
  netCents: number;
  savingsCents: number;
  complied: boolean;
  atCap: boolean;
}

export interface CloseControlMonthInput {
  params: Params;
  day: number;
  vault: VaultState;
  /** Real participants of the control group. */
  participants: ParticipantState[];
  realActivity: Record<string, DayActivity>;
}

export interface CloseControlMonthOutput {
  vault: VaultState;
  participants: ParticipantState[];
  results: ControlMonthResult[];
  /** The control group's pool share of the yield: kept apart and never distributed. */
  unsharedPoolCents: number;
  treasuryCents: number;
  lossCents: number;
}

export function closeControlMonth(input: CloseControlMonthInput): CloseControlMonthOutput {
  const { params, day } = input;
  const yielded = applyYield(input.vault, params);
  let vault = yielded.vault;
  let lossCents = 0;
  for (const shock of params.events.shocks) {
    if (shock.type === 'vault_loss' && shock.day === day && shock.bps) {
      const lost = applyLoss(vault, shock.bps);
      vault = lost.vault;
      lossCents += lost.lossCents;
    }
  }

  const participants = input.participants.map(p => ({ ...p, netHistoryCents: [...p.netHistoryCents], achievements: [...p.achievements] }));
  const nets = new Map<string, number>();
  for (const p of participants) {
    if (p.simProfile !== null) throw new RangeError('The control group has no simulated participants');
    if (p.joinedDay > day) continue;
    const activity = input.realActivity[p.id];
    let net = 0;
    if (activity) {
      const minted = deposit(vault, activity.depositsCents);
      vault = minted.vault;
      p.shares += minted.shares;
      const out = Math.min(activity.withdrawalsCents, Math.floor(p.shares * sharePrice(vault)));
      const burned = withdraw(vault, out);
      vault = burned.vault;
      p.shares = Math.max(0, p.shares - burned.shares);
      net = activity.depositsCents - out;
    }
    nets.set(p.id, net);
  }

  const price = sharePrice(vault);
  const capCents = params.caps.perAccountCents;
  const results: ControlMonthResult[] = [];
  for (const p of participants) {
    const net = nets.get(p.id);
    if (net === undefined) continue;
    const savingsCents = p.shares * price;
    const atCap = savingsCents >= capCents - CAP_TOLERANCE_CENTS;
    const complied = net >= p.objectiveCents || (atCap && net >= 0);
    p.netHistoryCents.push(net);
    p.streak = complied ? p.streak + 1 : 0;
    p.maxSavingsCents = Math.max(p.maxSavingsCents, savingsCents);
    results.push({ participantId: p.id, day, netCents: net, savingsCents, complied, atCap });
  }

  return {
    vault,
    participants,
    results,
    unsharedPoolCents: yielded.split.toPoolCents,
    treasuryCents: yielded.split.toTreasuryCents,
    lossCents,
  };
}
