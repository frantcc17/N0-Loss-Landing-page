// Express routes of the demo (SPEC.md, "API"), except POST /demo/claims (phase 6).
// Sessions come from the landing's login through the injected `authenticate`.

import express from 'express';
import type { NextFunction, Request, Response, Router } from 'express';
import {
  DemoError, answerSurvey, changeObjective, chooseChainTurn, claimPrize, claimPayroll, completeAd, deleteMyData, exportEventsCsv, getAdminMetrics, getLeague, getResults, getState,
  getVerification, makeDeposit, makeWithdrawal, recordClientEvents, resolveShock, startAd, startDemo,
} from './service.js';
import type { DemoDeps } from './service.js';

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
      res.json({ ok: true, ...(await handler(req, user) as object) });
      if (req.method !== 'GET') options.afterResponse?.();
    } catch (err) {
      next(err);
    }
  };

  router.post('/demo/start', authed((req, u) => startDemo(options, u.userId, body(req))));
  router.get('/demo/state', authed((_req, u) => getState(options, u.userId)));
  router.post('/demo/payroll', authed((_req, u) => claimPayroll(options, u.userId)));
  router.post('/demo/deposit', authed((req, u) => makeDeposit(options, u.userId, body(req).amountCents)));
  router.post('/demo/withdraw', authed((req, u) => makeWithdrawal(options, u.userId, body(req).amountCents, body(req).reason)));
  router.put('/demo/objective', authed((req, u) => changeObjective(options, u.userId, body(req).objectiveCents)));
  router.post('/demo/ads/:id/start', authed((req, u) => startAd(options, u.userId, param(req, 'id'))));
  router.post('/demo/ads/:id/complete', authed((req, u) => completeAd(options, u.userId, param(req, 'id'))));
  router.post('/demo/shock/resolve', authed((req, u) => resolveShock(options, u.userId, body(req).fromSavingsCents)));
  router.get('/demo/league', authed((_req, u) => getLeague(options, u.userId)));
  router.post('/demo/chain/turn', authed((req, u) => chooseChainTurn(options, u.userId, body(req).turn)));
  router.post('/demo/claims/:day', authed((req, u) => claimPrize(options, u.userId, Number(param(req, 'day')))));
  router.get('/demo/results/:day', authed((req, u) => getResults(options, u.userId, Number(param(req, 'day')))));
  router.post('/demo/survey', authed((req, u) => answerSurvey(options, u.userId, body(req).day, body(req).answers)));
  router.post('/events', authed((req, u) => recordClientEvents(options, u.userId, body(req).events)));
  router.post('/demo/delete-data', authed((_req, u) => deleteMyData(options, u.userId)));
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
