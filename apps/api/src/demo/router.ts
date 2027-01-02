// Express routes of the demo (SPEC.md, "API"), except POST /demo/claims (phase 6).
// Sessions come from the landing's login through the injected `authenticate`.

import express from 'express';
import type { NextFunction, Request, Response, Router } from 'express';
import {
  DemoError, answerSurvey, changeEmailUpdates, changeObjective, chooseChainTurn, claimPrize, setFounderPot, claimPayroll, completeAd, deleteMyData, exportEventsCsv, getAdminMetrics, getLeague, getMovements, getResults, getState,
  getVerification, makeDeposit, makeWithdrawal, recordClientEvents, resolveShock, startAd, startDemo,
} from './service.js';
import type { DemoDeps } from './service.js';
import { listTransactions } from './transactions.js';
import { reservationCount } from './cohort-start.js';
import { emailsOffPage, stopEmailsByToken } from './reto-emails.js';
import type { Db } from './db.js';

export interface SessionUser {
  userId: number;
  email: string;
}

export interface DemoRouterOptions extends DemoDeps {
  /** Returns the logged-in user of the request (the landing's session cookie), or null. */
  authenticate: (req: Request) => Promise<SessionUser | null>;
  /** Runs after a demo request is answered (phase 6: the testnet queue, through waitUntil). */
  afterResponse?: () => void;
}

type Handler = (req: Request, user: SessionUser) => Promise<unknown>;

const body = (req: Request): Record<string, unknown> => (typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : {});
const param = (req: Request, name: string): string => String(req.params[name] ?? '');

/**
 * Idempotency (SPEC.md, "Seguridad"): the first request with a key runs and stores its answer;
 * a repeat with the same key gets the same answer and changes nothing. A failed request frees
 * the key, so it can be retried.
 */
async function idempotent(db: Db, userId: number, key: string, route: string, run: () => Promise<Record<string, unknown>>): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(key)) return { status: 422, body: { ok: false, code: 'idempotency_key', message: 'Clave de idempotencia no válida.' } };
  const taken = await db.query('insert into idempotency_keys (user_id, key, route) values ($1, $2, $3) on conflict do nothing returning key', [userId, key, route]);
  if (taken.length === 0) {
    const prior = (await db.query('select route, status, response from idempotency_keys where user_id = $1 and key = $2', [userId, key]))[0];
    if (prior?.route !== route) return { status: 422, body: { ok: false, code: 'idempotency_key_reused', message: 'Esa clave ya se usó para otra operación.' } };
    if (prior.status !== 'done') return { status: 409, body: { ok: false, code: 'in_progress', message: 'Esta operación ya se está procesando.' } };
    return { status: 200, body: prior.response as Record<string, unknown> };
  }
  try {
    const body = await run();
    await db.query("update idempotency_keys set status = 'done', response = $3 where user_id = $1 and key = $2", [userId, key, JSON.stringify(body)]);
    return { status: 200, body };
  } catch (err) {
    await db.query('delete from idempotency_keys where user_id = $1 and key = $2', [userId, key]);
    throw err;
  }
}

export function createDemoRouter(options: DemoRouterOptions): Router {
  const router = express.Router();
  router.use(express.json({ limit: '32kb' }));

  const authed = (handler: Handler) => async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await options.authenticate(req);
      if (!user) {
        res.status(401).json({ ok: false, code: 'unauthenticated', message: 'Inicia sesión para usar la demo.' });
        return;
      }
      const key = req.method === 'GET' ? undefined : req.header('Idempotency-Key');
      if (key === undefined) {
        res.json({ ok: true, ...(await handler(req, user) as object) });
      } else {
        const answer = await idempotent(options.db, user.userId, key, `${req.method} ${req.path}`, async () => ({ ok: true, ...(await handler(req, user) as object) }));
        res.status(answer.status).json(answer.body);
      }
      if (req.method !== 'GET') options.afterResponse?.();
    } catch (err) {
      next(err);
    }
  };

  router.post('/demo/start', authed((req, u) => startDemo(options, u.userId, body(req), u.email)));
  router.get('/demo/state', authed((_req, u) => getState(options, u.userId)));
  router.post('/demo/payroll', authed((_req, u) => claimPayroll(options, u.userId)));
  router.post('/demo/deposit', authed((req, u) => makeDeposit(options, u.userId, body(req).amountCents)));
  router.post('/demo/withdraw', authed((req, u) => makeWithdrawal(options, u.userId, body(req).amountCents, body(req).reason)));
  router.put('/demo/objective', authed((req, u) => changeObjective(options, u.userId, body(req).objectiveCents)));
  router.put('/demo/emails', authed((req, u) => changeEmailUpdates(options, u.userId, body(req).enabled)));
  router.post('/demo/ads/:id/start', authed((req, u) => startAd(options, u.userId, param(req, 'id'))));
  router.post('/demo/ads/:id/complete', authed((req, u) => completeAd(options, u.userId, param(req, 'id'))));
  router.post('/demo/shock/resolve', authed((req, u) => resolveShock(options, u.userId, body(req).fromSavingsCents)));
  router.get('/demo/league', authed((_req, u) => getLeague(options, u.userId)));
  router.post('/demo/chain/turn', authed((req, u) => chooseChainTurn(options, u.userId, body(req).turn)));
  router.post('/demo/claims/:day', authed((req, u) => claimPrize(options, u.userId, Number(param(req, 'day')))));
  router.get('/demo/results/:day', authed((req, u) => getResults(options, u.userId, Number(param(req, 'day')))));
  router.get('/demo/movements', authed((_req, u) => getMovements(options, u.userId)));
  router.post('/demo/survey', authed((req, u) => answerSurvey(options, u.userId, body(req).day, body(req).answers)));
  router.post('/events', authed((req, u) => recordClientEvents(options, u.userId, body(req).events)));
  router.post('/demo/delete-data', authed((_req, u) => deleteMyData(options, u.userId)));
  router.post('/admin/founder-pot', authed((req, u) => setFounderPot(options, u.email, body(req))));
  router.get('/admin/metrics', authed((req, u) => getAdminMetrics(options, u.email, { cohort: req.query.cohort, channel: req.query.channel })));
  router.get('/admin/events.csv', async (req, res, next) => {
    try {
      const user = await options.authenticate(req);
      if (!user) {
        res.status(401).json({ ok: false, code: 'unauthenticated', message: 'Inicia sesión.' });
        return;
      }
      const csv = await exportEventsCsv(options, user.email);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="product_events.csv"');
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  // From the link of an email. Opening it changes nothing (mail scanners open links): the button, or
  // the one-click POST of the mail app (RFC 8058), turns the emails off.
  router.get('/demo/emails/off', (_req, res) => {
    // The landing sends «no-referrer», and with it the browser posts the form as «Origin: null», which CORS rejects.
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(emailsOffPage(false));
  });
  router.post('/demo/emails/off', async (req, res, next) => {
    try {
      await stopEmailsByToken(options.db, req.query.t);
      res.setHeader('Cache-Control', 'no-store');
      res.type('html').send(emailsOffPage(true));
    } catch (err) {
      next(err);
    }
  });

  // Public: the homepage counter of places reserved for the joint start (params v4).
  router.get('/demo/reservations', async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json({ ok: true, ...(await reservationCount(options.db, options.now(), options.paramsVersion)) });
    } catch (err) {
      next(err);
    }
  });

  // Public: every testnet transaction of the reto, without saying whose it is.
  router.get('/demo/transactions', async (req, res, next) => {
    try {
      const view = await listTransactions(options.db, { origin: req.query.origin, before: req.query.before });
      res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=30');
      res.json({ ok: true, ...view });
    } catch (err) {
      next(err);
    }
  });

  router.get('/verify/:cohort/:day', async (req, res, next) => {
    try {
      res.json({ ok: true, ...(await getVerification(options, param(req, 'cohort'), Number(param(req, 'day')))) });
    } catch (err) {
      next(err);
    }
  });

  router.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof DemoError) {
      res.status(err.status).json({ ok: false, code: err.code, message: err.message });
      return;
    }
    next(err);
  });
  return router;
}
