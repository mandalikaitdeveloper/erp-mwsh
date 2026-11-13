# CODE review — round 1, slice 1/2

Reviewed commit: b7d0778c98c3e16d88987368622c7c2c4774c77d
Reviewer: Claude CLI 2.1.311, opus, effort high
Builder: Codex

Verdict: APPROVED

Summary: The guard migration drops only the named fill trigger and its function. The existing NOT NULL constraint without a default now rejects omitted or null currency, including on conflict upserts. The Prisma schema matches the DB, the seed and every assigned fixture writer send an explicit currency that keeps the old supplier-default meaning, and the original migration file and its checksum assertion are unchanged. I found only low findings. Two are test-robustness gaps, one is a gap in the operational retry note, and one is a readability nit.

Findings:
- id: F1
  severity: low
  rule: D01 (migration safety, deploy note)
  path: apps/api/prisma/migrations/20261113090000_supplier_material_currency_guard/migration.sql:3 (related doc: docs/modules/inventory/rm-supplier-currency/README.md:178-179, other slice)
  evidence: `SET LOCAL lock_timeout = '5s'` makes the migration fail by design when an import holds `supplier_materials`. README step 6 says only "Retry after active transactions finish". [Likely] Prisma records a failed migration in `_prisma_migrations`. The next `prisma migrate deploy` then stops with P3009 until someone runs `prisma migrate resolve --rolled-back 20261113090000_supplier_material_currency_guard`. Scenario: the operator hits the lock timeout and runs `migrate deploy` again. The deploy is blocked with P3009, and the note does not say how to recover. No data is at risk because the transaction rolled back. [Guessing] The failure path of a migration with an explicit `BEGIN`/`COMMIT` (aborted-transaction state on Prisma's connection) has not been rehearsed in this repo.
  fix: Add a rollout-note step: "If the lock timeout fails the migration, confirm that the trigger still exists. Run `prisma migrate resolve --rolled-back 20261113090000_supplier_material_currency_guard`, then retry `migrate deploy`." Rehearse the timeout path once on a database clone: hold a lock from a second session, run `migrate deploy`, and run resolve.

- id: F2
  severity: low
  rule: T04 (test isolation)
  path: apps/api/src/test/migration/supplier-material-currency.migration.test.ts:287
  evidence: `sql.replace(/^BEGIN;$/m, …).replace(/^COMMIT;$/m, …)` does not check that the replacements happened. Scenario: a CRLF checkout, trailing whitespace, or a later edit such as `COMMIT; -- …` makes the regex miss. The inner `COMMIT` then commits the outer test transaction. That transaction has already run `restorePreMigrationTable()` (DROP COLUMN `currency`) and the original migration (backfill from the supplier). Result: every existing link currency in the test database is reset to its supplier currency, and the trigger and function are dropped permanently. The fixtures persist, which breaks the file-header promise at :7-8 ("no row, column, or trigger change is left behind").
  fix: Build `rewritten`, then assert `expect(rewritten).not.toMatch(/^\s*(BEGIN|COMMIT)\s*;/im)` and `expect(rewritten).toContain("RELEASE SAVEPOINT guard_migration;")` before `client.query(rewritten)`.

- id: F3
  severity: low
  rule: T01 / A4 (plan acceptance)
  path: apps/api/src/test/migration/supplier-material-currency.migration.test.ts:278-291
  evidence: The transition test inserts only one link, and the trigger fills its currency with the supplier default (USD supplier → USD link). A faulty guard migration that re-backfilled `currency` from `suppliers` would still pass `expect(await readLink(id)).toEqual(before)`. Plan A4 and data.md:57 ("preserves every price, currency") depend on that one row. The case that matters is a link currency that differs from the supplier currency, for example a USD link on an IDR supplier after a PO sync (BR7). That case is protected only by reading the SQL.
  fix: In the same transition test, also insert an explicit `'USD'` link on an `insertSupplier("IDR")` supplier before the migration. Assert after the migration that it stays `{ currency: "USD", unit_price: … }`.

- id: F4
  severity: low
  rule: AGENTS.md Coding guidelines 3/4 (reuse, readability)
  path: apps/api/src/test/forecast/discontinue/discontinue.fixtures.ts:107; apps/api/src/test/forecast/rm/rm-planning.scope.test.ts:48; apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts:65,453,454,472,491,506; apps/api/src/test/purchase/po/candidates/prodev-source.fixture.ts:37
  evidence: The inline expression `currency: (await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } })).currency` repeats at 9 sites. Each call adds one query per fixture call. In `candidates.bulk-approve.test.ts` the suppliers come from the `supplier()` helper at :51-53 with a known currency (`source === "IMPORT" ? "USD" : "IDR"`), so the lookup is redundant. The semantics are correct.
  fix: Optional. Add one small test helper, for example `supplierCurrency(id)`, or keep the created supplier (or its currency) in scope and pass `supplier.currency`. This is not required for this change.

Coverage:
- What I read: `.agents/prompt-review.md`, AGENTS.md and CLAUDE.md (in context), `backend-code-review/SKILL.md`, `backend-dev-flow/references/rules.md` (G/C/A/E/D/H/S sections), `rules/owasp.md`, the full plan `docs/plans/2026-11-13-supplier-currency-guard.md`, module README (lines 1-194) and `data.md`, the security evidence file, the full slice diff `/tmp/supplier-currency-guard/code-r1-slice1.diff` (lines 1-652), and the original migration `20261111083831_supplier_material_currency/migration.sql` (complete). I did not open `docs/product-context.md`. The ERP vocabulary used here (supplier, RM, link) matches the module docs.
- Assigned files, each opened:
  - `apps/api/prisma/migrations/20261113090000_supplier_material_currency_guard/migration.sql`: complete. It drops only the trigger and then the function, with no `IF EXISTS`, so a drifted environment fails loudly. It touches no row, column, constraint, or index (the `supplier_materials_one_preferred_per_rm` index is untouched). The repo already has explicit `BEGIN;`/`COMMIT;` migrations (`20260907090000_harden_purchase_database`, `20261007120000_remove_forecast_history`).
  - `apps/api/prisma/schema.prisma`: lines 1392-1416. `@default(dbgenerated())` is removed, the field is required, and the comment is updated. No DB default existed, which matches the empty schema diff the author reports.
  - `apps/api/prisma/seed.ts`: lines 150-269.
    - Create uses `supplier.currency` from the batched `findMany`.
    - Update writes `unit_price` and leaves the stored link currency unchanged. This keeps the old trigger semantics (insert only) and matches data.md:59 and BR5 (price read in the stored link currency).
    - The supplier upsert runs before the link read, so the create path sees the current supplier currency.
    - The per-row upsert and preferred-link loop already existed (seed, not a request path).
  - `apps/api/src/test/forecast/discontinue/discontinue.fixtures.ts`: lines 85-114.
  - `apps/api/src/test/forecast/recipe/materials.routes.test.ts`: lines 55-94.
  - `apps/api/src/test/forecast/recipe/materials.service.test.ts`: lines 255-284. The AC11 explicit-USD fixture at :284 is unchanged.
  - `apps/api/src/test/forecast/rm/anchor-group/anchor-group.minimum.test.ts`: lines 60-89.
  - `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`: lines 135-159 and 655-689.
  - `apps/api/src/test/forecast/rm/rm-forecast.work-order.service.test.ts`: lines 170-194.
  - `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts`: lines 150-169 and 395-414.
  - `apps/api/src/test/forecast/rm/rm-planning.scope.test.ts`: lines 30-59.
  - `apps/api/src/test/forecast/settings/forecast-growth.seed.test.ts`: lines 1-90. A new non-empty assertion and a `currency === supplier_currency` assertion cover the seed create path on a reset database.
  - `apps/api/src/test/forecast/stock-condition-availability.test.ts`: lines 40-69.
  - `apps/api/src/test/inventory/rm/import/bulk.currency.test.ts`: complete. The `DISABLE TRIGGER` is removed correctly, and the AC4/AC6 expectations are intact.
  - `apps/api/src/test/inventory/rm/import/import.worker.test.ts`: lines 70-89 and 285-324. The nested `supplier_materials.create` gets currency.
  - `apps/api/src/test/inventory/rm/rm.routes.test.ts`: lines 60-119. Both nested creates get currency.
  - `apps/api/src/test/inventory/rm/supplier-currency.races.test.ts`: lines 255-279.
  - `apps/api/src/test/migration/supplier-material-currency.migration.test.ts`: complete (1-294).
    - Historical tests now run in `inHistoricalRollback`.
    - The original "no DROP" and checksum assertions (:178-204) are unchanged, so the original checksum is preserved.
    - New tests cover omitted and null 23502, the conflict upsert with SAVEPOINT and preserved row, explicit differing currencies, live metadata (trigger and function absent, NOT NULL, no default), and the transition.
  - `apps/api/src/test/purchase/po/amend/amend.service.test.ts`: lines 20-89. The literal `"IDR"` equals the supplier currency at :49.
  - `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts`: lines 120-134, 258-272, 320-344, and 440-464.
  - `apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts`: lines 25-69 and 445-524.
  - `apps/api/src/test/purchase/po/candidates/candidates.merge-lock-order.test.ts`: lines 30-59.
  - `apps/api/src/test/purchase/po/candidates/candidates.routes.test.ts`: lines 55-89.
  - `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts`: lines 30-59 and 178-192.
  - `apps/api/src/test/purchase/po/candidates/prodev-source.fixture.ts`: lines 15-44.
  - `apps/api/src/test/purchase/po/po-discount.fixture.ts`: lines 25-49.
- Writers missing from the diff:
  - A grep for raw `INSERT INTO supplier_materials` across `apps/api` finds only production writers that already send currency (`bulk.upsert.ts:334`, `rm-write.shared.ts:142`), `purchase-index-plans.test.ts:218` (sends `'IDR'`), `unit-price-four-decimals.test.ts:28-30` (a stub table it creates itself), and the migration test.
  - No `supplierMaterial` writer bypasses the generated types with `as never`, `as unknown`, or `as any`.
  - No leftover `fill_currency` or `dbgenerated` reference exists outside migrations and the migration test.
  - The 3 skipped migration tests (`purchase-index-plans.test.ts:296,319,353`) do not insert links without currency.
- Rules checked: D01 (intended drops only, original not edited), D03, D04 (tests use parameterized `pg` queries, the migration SQL has only constants), D06, D13 (NOT NULL is the invariant), D14, E03, G01 (no `any` added), G05, T01, T04 (real Postgres, rollback isolation), and T07. S01, S02, H01-H07, and J-rules are n/a: no route, controller, contract, or queue change.

### Coverage (owasp.md)
- Idempotency: n/a. The change adds no POST that posts stock, money, or a document, and changes no endpoint (S11, T08, FS10 are not triggered).
- Race conditions: not found. I checked that the invariant is a single atomic DB constraint (NOT NULL), evaluated per row also on `INSERT … ON CONFLICT` (migration.test.ts:231-247). Removing the trigger removes a per-insert supplier read, so no check-then-act remains. The existing held-lock race tests (`supplier-currency.races.test.ts`) still pass explicit currency.
- N+1: not found in production code. No service or query change. The seed reuses its batched supplier `findMany` and adds no per-row query. Test fixtures add one supplier lookup per fixture call (F4, test-only). I reviewed this by hand (T09).
- A01 Access control / API1 / API5 / API7: n/a. No route, `requirePerm`, scope check, or URL fetch changed. The fixture edits in the fragrance-scope tests (`rm.routes.test.ts`, `import.worker.test.ts`, `supplier-currency.races.test.ts`) keep their 403 assertions. Tenant: n/a (S09).
- A02 Misconfiguration / API8: not found. No runtime config, CORS, header, or body-limit change. `lock_timeout` is `SET LOCAL` and scoped to the migration transaction.
- A03 Supply chain: n/a. The slice changes no dependency or lockfile.
- A04 Cryptography: n/a. No secret, key, or credential handling changed.
- A05 Injection: not found. The migration SQL has constant identifiers only. The test SQL uses `$n` parameters. The seed uses Prisma inputs. No `$queryRawUnsafe` was added.
- A06 Insecure design / API6: not found. A missing currency now fails loudly (23502) instead of silently taking the supplier default on a conflict upsert. This removes the re-denomination path the trigger allowed. The abuse-case walk is unchanged (AB1-AB5). No new business flow needs a rate limit.
- A07 Authentication / API2: n/a. No authentication or token change.
- A08 Data integrity: not found. The migration preserves every stored price and currency (DROP TRIGGER and DROP FUNCTION only), with F3 as a test-strength note. Writers that send an explicit currency stay valid. No activity-log path changed. J02 outbox gap: n/a, no job change.
- A09 Logging and alerting: n/a. No logging or alerting change.
- A10 Exceptional conditions: not found. A failed insert or upsert raises 23502 inside the caller's transaction. Production writers always send currency, so no new client-visible error path exists. The migration failure path is covered in F1 (operational recovery).
- API3 Object properties: n/a. No request or response schema or assignment boundary changed. `currency` was already required on the wire (BR3).
- API4 Resource consumption: not found. The DDL lock wait is limited to 5 s. No new unbounded query, array, or `Promise.all`. The 500-row `createMany` in `candidates.service.test.ts:186` already existed and is test-only.
- API9 Inventory: n/a. No endpoint added or removed, and no integration or OpenAPI change.
- API10 Third-party APIs: n/a. No outbound or third-party call changed.

Limitations:
- I ran no tests, gates, typecheck, or git commands (read-only reviewer). I relied on the author's evidence: RED/GREEN, 14 focused, 246 migration, and 5375 API tests passed, typecheck clean, schema diff empty, and both isolated databases current. I rely on that typecheck to prove that every Prisma create, createMany, upsert, and nested create in the repo sends currency.
- [Likely] F1 assumes Prisma's documented failed-migration behavior (P3009 until `migrate resolve`). [Guessing] I did not verify how Prisma behaves on an explicit `BEGIN` failure path.
- Files of the other slice (module docs, `seed-data/extract-production.ts`, and other inventoried tests) were out of scope. I only cross-read the README Rollout section for context on F1.
- I did not use CodeGraph: the plan records that the worktree has no index, and the reviewer has no shell.


## Author disposition

No high or medium finding. Low findings remain recommendations pending the user's inline gate decision.
No code, module documentation, or plan content changed after review.

Slice 1 F1 needs a disposable-database rehearsal before adding exact recovery instructions.
The remaining low findings can be addressed with scoped test, fixture, formatting, and documentation changes.
The optional new fixture helper is not required; prefer existing supplier objects where available.
Lessons will be recorded with accepted remediation; no implementation task followed this review.

## Remediation authorized after round 1

User instruction: fix the low findings.

- F1 accepted: held-lock rehearsal confirmed transaction rollback, P3009, resolve, and successful redeployment. README now documents this sequence.
- F2 accepted: reproduce CRLF and unsupported boundary failures, validate rewritten SQL, and reject unsafe wrappers before execution. Lesson L153 records the guard.
- F3 accepted: preserve a USD link under an IDR supplier. A deliberate backfill mutation makes this assertion fail.
- F4 accepted: generic ID-only helpers name their supplier lookup. Bulk fixture writers use the known seeded currencies without extra reads.
