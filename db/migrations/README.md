# db/migrations

Versioned SQL migrations of the demo, applied in name order by `applyMigrations` (`apps/api/src/demo/db.ts`),
which records each file in `schema_migrations` so it runs only once.

- `001_demo.sql`: the "Modelo de datos" tables of SPEC.md. The header lists the intentional adaptations
  (BIGINT user ids from `account_users`, per-group vault and pool accounting, and a few extra columns).
- `002_chain.sql` to `005_founder_pot.sql`: params v2 (chain at the cap, its jobs, idempotency keys, Premio fundador, internally founder_pot).
- `006_quarterly.sql`: params v3, the quarterly model (quarter state, stars and each quarter's slots).
- `008_league_from_day.sql`: the day a control participant joined the league, when the experiment was switched off.
- `009_reto_emails.sql`: the optional emails of the reto (on or off, the token to stop them and what has been sent).

The landing tables still live in `apps/api/schema.sql` and are applied automatically by the legacy API.
