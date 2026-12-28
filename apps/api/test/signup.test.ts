// Anyone can create an account for the reto without an invitation code: register, confirm the
// email from the link and the session is open, ready to go straight into /reto.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import type { Express } from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

type Query = (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
type Mail = { to: string; subject: string; html: string; text: string };

const sent: Mail[] = [];
let pg: PGlite;
let server: ReturnType<Express['listen']>;
let base = '';

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(readFileSync(join(import.meta.dirname, '..', 'schema.sql'), 'utf8'));
  const query: Query = async (sql, params) => (await pg.query(sql, params)) as { rows: Record<string, unknown>[] };
  // The real modules, with the pool pointed at PGlite and the mail captured instead of sent.
  const db = require('../db.js') as { query: Query; connect: () => Promise<unknown>; ensureSchema: () => Promise<void> };
  db.query = query;
  db.connect = async () => ({ query, release: () => undefined });
  db.ensureSchema = async () => undefined;
  const mail = require('../mail.js') as { sendEmail: (m: Mail) => Promise<void> };
  mail.sendEmail = async m => { sent.push(m); };
  const app = require('../app.js') as Express;
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 60_000);

afterAll(() => {
  server?.close();
});

const post = (path: string, body: unknown, cookie?: string): Promise<Response> =>
  fetch(`${base}/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });

describe('account signup without an invitation code', () => {
  it('register → confirm → signed in, with a waitlist row created on the way', async () => {
    const register = await post('/account/register', { email: 'nueva@example.com', password: 'una-clave-larga-123', privacyAccepted: true });
    expect(register.status).toBeLessThan(300);

    const email = sent.find(m => m.to === 'nueva@example.com');
    expect(email?.text).toContain('next=%2Freto');
    const token = decodeURIComponent(/confirm=([^&"\s]+)/.exec(email?.text ?? '')?.[1] ?? '');
    expect(token.length).toBeGreaterThan(20);

    const confirm = await post('/account/confirm', { token });
    expect(confirm.status).toBe(200);
    const cookie = (confirm.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    expect(cookie).toMatch(/^n0loss_session=.+/);

    const me = await (await fetch(`${base}/api/account/me`, { headers: { cookie } })).json() as { authenticated: boolean; email: string };
    expect(me).toMatchObject({ authenticated: true, email: 'nueva@example.com' });

    const { rows } = await pg.query<{ source: string; confirmed: boolean }>("select source, confirmed_at is not null as confirmed from waitlist where email = 'nueva@example.com'");
    expect(rows).toEqual([{ source: 'account_signup', confirmed: true }]);
  });

  it('keeps the channel of the link and ignores any other source', async () => {
    const cases = [['canal@example.com', 'account_signup|ref:linkedin', 'account_signup|ref:linkedin'], ['raro@example.com', '<b>otro</b>', 'account_signup']] as const;
    for (const [email, source, saved] of cases) {
      const res = await post('/account/register', { email, password: 'una-clave-larga-123', privacyAccepted: true, source });
      expect(res.status).toBeLessThan(300);
      const { rows } = await pg.query<{ source: string }>('select source from waitlist where email = $1', [email]);
      expect(rows).toEqual([{ source: saved }]);
    }
  });

  it('a wrong invitation code is still rejected', async () => {
    const res = await post('/account/register', { email: 'otra@example.com', password: 'una-clave-larga-123', privacyAccepted: true, invite: 'ZZZZZZ' });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
