# L071 — Second create-only applies the first migration

Date: 2026-11-03 · Area: database · Source: execution · Status: active
Keywords: migrate, create-only, checksum, drift, data-only, migration

## Symptom

In `forecast-buffer` O4 the orchestrator ran `migrate dev --create-only` twice. The first call made the table migration; the second made a data-only permission migration. Phase B added a CHECK to the table SQL. On the track dev database, `migrate deploy` then applied only the permission migration. The table row in `_prisma_migrations` kept the old checksum, and the CHECK was missing.

## Cause

`migrate dev --create-only` applies every pending migration before it writes the new one. The second call therefore applied the first table migration to the dev database before phase B edited it. `migrate status` does not compare checksums, so it reported no drift.

## Rule

Run migrate dev --create-only once per phase; create a data-only migration folder by hand, never by a second call.

## Guard

`orchestrator/SKILL.md` O4 step 2: one `--create-only` call per phase; create a second, data-only migration folder by hand with a later timestamp. After phase B, compare the `_prisma_migrations.checksum` of each new migration with `shasum -a 256` of its file on the track dev database.

## Evidence

Track dev database `flamboyan_fbuf_contract`: checksum `a0373575…` (pre-edit) vs file `7ffbdc14…`; database recreated and redeployed, CHECK present, checksums equal. Plan `docs/plans/2026-11-03-forecast-buffer.md` ledger.
