// The welcome email sends new accounts to the demo, now at /reto.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const mail = require('../mail.js') as { accountWelcomeEmail: (code: string) => { html: string; text: string } };

describe('welcome email', () => {
  it('links to /reto, not to the old /demo', () => {
    const email = mail.accountWelcomeEmail('ABC123');
    expect(email.html).toContain('/reto');
    expect(email.text).toContain('/reto');
    expect(`${email.html}${email.text}`).not.toMatch(/\/demo\b/);
  });
});
