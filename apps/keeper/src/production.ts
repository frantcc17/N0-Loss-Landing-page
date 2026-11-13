// Production entry of the demo, bundled by scripts/build-demo-api.mjs into
// apps/api/dist/demo.cjs and mounted by the landing's Express app (apps/api/app.js).
// It wires the demo routes, the demo migrations and the nightly-close cron.

import express from 'express';
import type { Request, Router } from 'express';
import { applyMigrations, createDemoRouter, pgDb } from '@n0loss/api/demo';
import type { Db, SessionUser } from '@n0loss/api/demo';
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

  const app = express.Router();
  app.use(['/demo', '/events', '/verify', '/admin/metrics', '/cron/demo-close'], (_req, _res, next) => {
    ensureMigrations().then(() => next(), next);
  });

  // Nightly close (SPEC: 00:00 Madrid). Vercel Cron runs in UTC, so it is scheduled at both
  // 22:05 and 23:05 UTC; the close is idempotent and only closes days that are over.
  app.get('/cron/demo-close', async (req, res, next) => {
    const secret = env.CRON_SECRET;
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
      res.status(401).json({ ok: false, message: 'No autorizado' });
      return;
    }
    try {
      res.json({ ok: true, reports: await runNightlyClose(db, new Date()) });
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
    startEnabled: env.DEMO_ENABLED === 'true',
  }));
  return app;
}
