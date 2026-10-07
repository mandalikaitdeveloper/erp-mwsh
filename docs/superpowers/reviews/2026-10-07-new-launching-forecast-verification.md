# New Launching Forecast Eligibility

## Scope and evidence

Fast-path correction: two existing read predicates in Recipes BOM now exclude
NEW_LAUNCHING alongside DISCONTINUE. No schema, wire contract, auth, mutation,
transaction, engine or cross-module calculation change. Shared recipeWhereSql
already serves list/count/CSV/print; Prisma detail predicate matches it.

Live Forecast FG eligibility is ACTIVE/FAVOURITE; BOM projection, material
allocations and RM planning/Recommendation source are ACTIVE only. Historical
FG-BOM actual-sales source also filters ACTIVE. No dormant RM engine rewrite.
Finalized FG membership stays frozen exactly as current Discontinue behavior.
Recipes are retained; only read eligibility changes.

## Verification ledger

- Baseline service/export/RM-source:38 pass,0 fail.
- RED:36 pass,3 expected failures (list, detail, export).
- GREEN:147 pass,0 fail,14 files (entire recipe suite +RM planning source).
- Added direct-route404 New Launching regression and explicit RM source/history
  exclusions. Live Forecast FG regression:1 pass,147 filtered out,0 fail.
- Root owns flamboyan_test/Redis1 exclusively. Existing original test backup
  revalidated; two pending existing test migrations temporarily applied with
  explicit DATABASE_URL. Original backup restore required after runners exit.
- Previous full baseline (unchanged unrelated scopes): API2813, FE1827,
  shared521 passed in immediately preceding task. Do not relabel that suite as
  fresh full coverage for this correction; bounded testing policy reuses it.
- API typecheck PASS; independent intent/security/code review PASS. API
  conventions and build PASS; previous architecture gates reused under bounded
  testing policy. Browser continues
  skipped per user instruction. README/API integration and CHANGELOG updated;
  this ledger is the task checklist. No new env/scripts/architecture decisions.
- All test runners exited and original PostgreSQL/Redis backup restored before
  frontend size-label work. Root lease released; no development DB writes.
- Final API and FE builds PASS; working-tree security scanner, review evidence,
  strict parity and whitespace checks PASS. No push or deployment performed.
