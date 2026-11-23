// Production entry of the demo, bundled by scripts/build-demo-api.mjs into
// apps/api/dist/demo.cjs and mounted by the landing's Express app (apps/api/app.js).
// It wires the demo routes, the demo migrations, the nightly-close cron and, with
// TESTNET_ENABLED=true, the testnet queue (after each request and from a cron).

import express from 'express';
import type { Request, Router } from 'express';
import { waitUntil } from '@vercel/functions';
import { applyMigrations, createDemoRouter, pgDb, processChainJobs } from '@n0loss/api/demo';
import type { ChainDeps, Db, SessionUser } from '@n0loss/api/demo';
import { SorobanGateway, parseEncryptionKey, testnetConfigFromEnv } from '@n0loss/stellar-client';
import { runNightlyClose } from './close.js';

interface PoolLike {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
  connect(): Promise<{ query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>; release(): void }>;
}

export interface ProductionOptions {
  /** The landing's node-postgres pool (apps/api/db.js), after its own schema is ready. */
  pool: PoolLike;
  authenticate: (req: Request) => Promise<SessionUser | null>;
  env: Record<string, string | undefined>;
}

/** Testnet settings from the environment, or null while TESTNET_ENABLED is not "true". */
export function chainFromEnv(env: Record<string, string | undefined>): ChainDeps | null {
  if (env.TESTNET_ENABLED !== 'true') return null;
  return { gateway: new SorobanGateway(testnetConfigFromEnv(env)), encryptionKey: parseEncryptionKey(env.DEMO_KEY_ENCRYPTION_KEY) };
}

/** Comma-separated list from an environment variable. */
const list = (value: string | undefined): string[] => (value ?? '').split(',').map(s => s.trim()).filter(Boolean);

export function createDemoApp(options: ProductionOptions): Router {
  const { env } = options;
  const db: Db = pgDb(options.pool);
  let migrated: Promise<unknown> | null = null;
  const ensureMigrations = (): Promise<unknown> => {
    migrated ??= applyMigrations(db).catch(err => {
      migrated = null;
      throw err;
    });
    return migrated;
  };

  const chain = chainFromEnv(env);
  const runQueue = (budgetMs: number) => (chain ? processChainJobs(db, chain, { budgetMs }) : Promise.resolve(null));
  const authorized = (header: string | undefined): boolean => Boolean(env.CRON_SECRET) && header === `Bearer ${env.CRON_SECRET ?? ''}`;

  const app = express.Router();
  app.use(['/demo', '/events', '/verify', '/admin/metrics', '/cron/demo-close', '/cron/chain-jobs'], (_req, _res, next) => {
    ensureMigrations().then(() => next(), next);
  });

  // The testnet queue, from a scheduled caller (GitHub Actions every 10 minutes) as a safety net.
  app.get('/cron/chain-jobs', async (req, res, next) => {
    if (!authorized(req.headers.authorization)) {
      res.status(401).json({ ok: false, message: 'No autorizado' });
      return;
    }
    try {
      res.json({ ok: true, enabled: chain !== null, report: await runQueue(50_000) });
    } catch (err) {
      next(err);
    }
  });

  // Nightly close (SPEC: 00:00 Madrid). Vercel Cron runs in UTC, so it is scheduled at both
  // 22:05 and 23:05 UTC; the close is idempotent and only closes days that are over.
  app.get('/cron/demo-close', async (req, res, next) => {
    if (!authorized(req.headers.authorization)) {
      res.status(401).json({ ok: false, message: 'No autorizado' });
      return;
    }
    try {
      const reports = await runNightlyClose(db, new Date(), { chain: chain !== null });
      // Step 6 starts right away; what does not fit in this run continues in the queue.
      res.json({ ok: true, reports, queue: await runQueue(40_000) });
    } catch (err) {
      next(err);
    }
  });

  app.use(createDemoRouter({
    db,
    now: () => new Date(),
    authenticate: options.authenticate,
    eventSalt: env.DEMO_EVENT_SALT ?? env.CRON_SECRET ?? 'n0loss-demo',
    adminEmails: list(env.ADMIN_EMAILS),
    teamEmails: list(env.TEAM_EMAILS),
    // Real rewarded ads for the Bote fundador, once the Ad Manager unit is set; simulated otherwise.
    ...(env.AD_MANAGER_REWARDED_UNIT ? { adProvider: { kind: 'ad_manager' as const, unitPath: env.AD_MANAGER_REWARDED_UNIT, cmpPublisherId: env.AD_MANAGER_CMP_PUBLISHER_ID ?? null } } : {}),
    startEnabled: env.DEMO_ENABLED === 'true',
    ...(chain ? { chain } : {}),
    // After answering, the same function sends what the request queued (it does not delay the answer).
    afterResponse: () => {
      if (chain) waitUntil(runQueue(20_000).catch(err => { console.error('[demo] chain queue', err); }));
    },
  }));
  return app;
}
