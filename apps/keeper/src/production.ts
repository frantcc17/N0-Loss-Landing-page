// Production entry of the demo, bundled by scripts/build-demo-api.mjs into
// apps/api/dist/demo.cjs and mounted by the landing's Express app (apps/api/app.js).
// It wires the demo routes, the demo migrations, the nightly-close cron and, with
// TESTNET_ENABLED=true, the testnet queue (after each request and from a cron).

import express from 'express';
import type { Request, Router } from 'express';
import { waitUntil } from '@vercel/functions';
import { applyMigrations, createDemoRouter, pgDb, processChainJobs, sendRetoEmails, sendStartEmails } from '@n0loss/api/demo';
import type { ChainDeps, Db, RetoEmail, SessionUser, StartEmail } from '@n0loss/api/demo';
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
  /** Sends «Hoy empieza tu reto» (the landing's mail.js); without it no start email goes out. */
  sendStartEmail?: (email: StartEmail) => Promise<void>;
  /** Sends up to 100 emails of the reto at once; without it none goes out. */
  sendRetoEmails?: (emails: RetoEmail[]) => Promise<void>;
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
  app.use(['/demo', '/events', '/verify', '/admin/metrics', '/cron/demo-close', '/cron/chain-jobs', '/cron/reto-emails'], (_req, _res, next) => {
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

  // Once a day, in the evening in Madrid: reminders and summaries, only to whoever asked for them.
  app.get('/cron/reto-emails', async (req, res, next) => {
    if (!authorized(req.headers.authorization)) {
      res.status(401).json({ ok: false, message: 'No autorizado' });
      return;
    }
    try {
      res.json({ ok: true, report: options.sendRetoEmails ? await sendRetoEmails(db, new Date(), options.sendRetoEmails) : null });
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
      const now = new Date();
      const reports = await runNightlyClose(db, now, { chain: chain !== null });
      // params v4: the run of 00:05 Madrid on a cohort's first day tells its reservations it has started.
      const startEmails = options.sendStartEmail ? await sendStartEmails(db, now, options.sendStartEmail) : null;
      // Step 6 starts right away; what does not fit in this run continues in the queue.
      res.json({ ok: true, reports, startEmails, queue: await runQueue(40_000) });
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
    // Real rewarded ads (N0Loss income), once the Ad Manager unit is set; simulated otherwise.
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
