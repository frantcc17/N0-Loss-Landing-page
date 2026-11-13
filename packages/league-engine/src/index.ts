// Pure, deterministic league engine: scoring, ranking, prizes, emblems and
// simulated participants (SPEC.md, "Motor de liga" and "Participantes simulados").

export { closeMonth, createSimulatedParticipants, perParticipantRng, sharedRng, STROOPS_PER_CENT } from './close-month.js';
export type {
  AchievementId,
  CloseMonthInput,
  CloseMonthOutput,
  DayActivity,
  EmblemsBySource,
  MerkleLeafInput,
  MonthResult,
  ParticipantState,
  PoolBreakdown,
  RngProvider,
} from './close-month.js';
export { parseParams } from './params.js';
export type { Params, PrizeTier, Shock, TieBreak } from './params.js';
export { DEFAULT_COMPLETION_WINDOW_HOURS, EARLY_WINDOW_HOURS, PROFILES, getProfile, intendedFlowCents, profileCounts, roundHalfEven } from './profiles.js';
export type { ProfileDefinition, ProfileId } from './profiles.js';
export { Pcg64, parseSeed, seedSequenceState } from './rng.js';
export type { Rng } from './rng.js';
export { INITIAL_PRICE, applyLoss, applyYield, deposit, emptyVault, grossMonthlyYieldCents, sharePrice, splitGain, withdraw } from './vault.js';
export type { VaultState, YieldSplit } from './vault.js';
export { closeControlMonth } from './control.js';
export type { CloseControlMonthInput, CloseControlMonthOutput, ControlMonthResult } from './control.js';
