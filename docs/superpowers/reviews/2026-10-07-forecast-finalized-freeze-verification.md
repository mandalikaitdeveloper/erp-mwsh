# Forecast FG Finalized Freeze — verification record

- Date: 2026-10-07
- Branch: `feature/forecast-finalized-freeze`
- Scope: backend (T1–T7) + BE documentation (T9). Frontend (T8) deferred.
- Execution mode: `FULL EXECUTION`, executor root inline.
- Test target: `apps/api/.env.test` → `flamboyan_test` (PostgreSQL 18.4, localhost:5432), Redis DB 2.

## Commits

| Task | Commit | Summary |
| --- | --- | --- |
| T1 | `1bef8aed` | add finalized is_others snapshot column + migration backfill |
| T2 | `52479bde` | shared `ResponseFGCleanSchema` (contract gate) |
| T3 | (with T4) | per-month advisory lock helper |
| T4 | `2cc5d3b9` | capture freeze snapshot on finalize, clear on reopen |
| T5 | `b19794cf` | block new rows in finalized months |
| T6 | `822599b0` | serve finalized membership and safety from snapshot |
| T7 | `cc95fcc1` | keep FG with finalized forecast when cleaning trash |
| T9 | (this commit) | docs + changelog + verification record |

## Verification results

| Command | Result |
| --- | --- |
| `bun run check` (api) | conventions `0 error, 0 warn`; architecture `21 pass / 0 fail` |
| `bun run typecheck` (api) | clean |
| `NODE_ENV=test bun test --serial src/test/forecast/` | `885 pass / 0 fail` |
| `NODE_ENV=test bun test --serial src/test/inventory/fg/` | `332 pass / 0 fail` |
| `NODE_ENV=test bun test --serial src/test/migration/forecast-finalized-freeze.test.ts` | `1 pass / 0 fail` |
| `bun test src/inventory/fg/fg.schema.test.ts` (shared) | `75 pass / 0 fail` |
| `bunx tsc --noEmit` (shared) | clean |

## Intentional behavior changes

- Others `unfinalize` now reopens by captured classification
  (`COALESCE(is_others_snapshot, fg.is_others)`), so an Others row that later
  became PENDING/soft-deleted is reopened too. Existing route-test assertion
  updated (`2cc5d3b9`).
- Two `getForecast` DB-call-count invariants raised by one for the new
  finalized-membership read (9→10, 1→2) (`822599b0`).

## Known limits / follow-ups

- Stock and Issuance are read live; the freeze relies on past-month Stock and
  Issuance being immutable until a future Inventory Transaction module exists.
- M2–Mn remain live forecasts by design.
- Merge/apply the migration on the development database before deploying.
- Frontend T8 (clean toast, finalize dialog copy) not done in this BE session.
- BOM, RM Forecast and Recommendation historical freeze is a separate session.
