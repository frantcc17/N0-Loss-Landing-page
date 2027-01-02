// Demo module of the API: data layer, operations and Express routes (SPEC.md, phase 2).
// Not mounted in the deployed landing function yet; that is decided in phase 3.

export { MIGRATIONS, applyMigrations, pgDb, pgliteDb } from './db.js';
export type { Db, Migration, Row } from './db.js';
export { CURRENT_PARAMS_VERSION, loadParams } from './params.js';
export { createDemoRouter } from './router.js';
export type { DemoRouterOptions, SessionUser } from './router.js';
export * from './metrics.js';
export * from './service.js';
export * from './store.js';
export * from './chain.js';
export * from './cohort-start.js';
export * from './referral-days.js';
export * from './transactions.js';
export * from './group-move.js';
export * from './reto-emails.js';
export { addDays, daysBetween, hoursSince, localDate, localMidnight } from './time.js';
