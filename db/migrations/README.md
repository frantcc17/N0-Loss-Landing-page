# db/migrations

Versioned SQL migrations of the demo, applied in name order by `applyMigrations` (`apps/api/src/demo/db.ts`),
which records each file in `schema_migrations` so it runs only once.

- `001_demo.sql`: the "Modelo de datos" tables of SPEC.md. The header lists the intentional adaptations
  (BIGINT user ids from `account_users`, per-group vault and pool accounting, and a few extra columns).

The landing tables still live in `apps/api/schema.sql` and are applied automatically by the legacy API.
