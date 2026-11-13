# CODE review — round 1, slice 2/2

Reviewed commit: b7d0778c98c3e16d88987368622c7c2c4774c77d
Reviewer: Claude CLI 2.1.311, opus, effort high
Builder: Codex

Verdict: APPROVED

Summary: Every fixture writer in this slice now supplies an explicit link currency. Each value matches the supplier currency that the removed fill trigger used to copy in, so the old meaning is kept, including the USD fragrance supplier in `po.routes.test.ts:149-152` and the JPY supplier in `po.flag-off-publish.test.ts:162`. The docs match the guard migration SQL. I found four low findings and no high or medium finding.

Findings:
- id: F1
  severity: low
  rule: D09 (test hygiene) / AGENTS.md Coding guideline 5 (simplicity)
  path: apps/api/src/test/purchase/po/po.completeness-gate.test.ts:45
  evidence: The test reads the supplier again with `(await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } })).currency` even though `supplier` was already created at :41. It does this inside `for (const id of [RM_A, RM_B])`, so it runs one read per RM. The same extra read appears where the supplier object is already in scope at `po.completeness-gate.test.ts:114` (inside `.then(async (supplier) => …)`), `po.supplier-payable.test.ts:41` (`supplier` created at :38) and `po.wo-locks.test.ts:45` (`supplier` created at :42). Because of this, the security evidence claim at `docs/reviews/2026-11-13-supplier-currency-guard-be-security.md:22`, "Additional supplier lookups occur only in test helpers that receive supplier IDs", is wrong for these four places. The read is needed only where just the id is in scope: `po.lines.service.test.ts:63` and `po.database.test.ts:172`.
  fix: Use `supplier.currency` at the four places listed. Change the evidence line so that it names only `po.lines.service.test.ts:63` and `po.database.test.ts:172`.

- id: F2
  severity: low
  rule: AGENTS.md Coding guideline 6 (match the existing style)
  path: apps/api/src/test/purchase/po/po.approval.test.ts:94
  evidence: Some object literals put one key on each line, but `supplier_id: …, currency: ….currency,` is written on one line. The same pattern is at `po.service.test.ts:570`, `suppliers/suppliers.routes.test.ts:75`, `suppliers/suppliers.service.test.ts:85`, `:93`, `:145` and `receipt/receipt.fixtures.ts:159`.
  fix: Put `currency` on its own line in these multi-line objects.

- id: F3
  severity: low
  rule: - (plan ledger format, feature-plan)
  path: docs/plans/2026-11-13-supplier-currency-guard.md:202
  evidence: The ledger has a blank line at :202, between the separator row and the first data row, and another blank line at :205. In Markdown a blank line ends a table. Rows :203–:208 therefore do not show under the `Stage | Task | …` header and appear as plain paragraphs.
  fix: Remove the blank lines at :202 and :205 so that rows :203–:208 directly follow :201.

- id: F4
  severity: low
  rule: Writing standard (ASD-STE100: put the warning or precondition before the instruction)
  path: docs/modules/inventory/rm-supplier-currency/README.md:176
  evidence: Step 3 says "deploy `20261113090000_…`" and only after that says "Confirm that all API and worker instances send currency first." The other preconditions come after the deploy step: step 5 ("Run deployment when imports are idle") and the warning in step 6 ("Never resume an old writer after the guard migration"). An operator who follows the list in order deploys before checking these conditions.
  fix: Reorder the list: (3) confirm that every API and worker instance sends currency; (4) put the warning that an old writer must never resume; (5) wait until imports are idle; (6) deploy the migration (5 s lock timeout, retry after active transactions finish); (7) say that the trigger and function are removed and that `NOT NULL` rejects a missing currency.

Coverage:
- Read in full or at every changed hunk, with the enclosing fixture setup and cleanup:
  - apps/api/src/test/purchase/po/po.approval-hierarchy.test.ts (:70–119)
  - apps/api/src/test/purchase/po/po.approval.test.ts (:60–119)
  - apps/api/src/test/purchase/po/po.charge-choices.test.ts (:25–59)
  - apps/api/src/test/purchase/po/po.completeness-gate.test.ts (:20–129)
  - apps/api/src/test/purchase/po/po.correction.test.ts (:55–114)
  - apps/api/src/test/purchase/po/po.database.test.ts (:20–59, :140–184; the P2002 test still fails on the unique index, not on 23502)
  - apps/api/src/test/purchase/po/po.decision.routes.test.ts (:40–71)
  - apps/api/src/test/purchase/po/po.destination-warehouse.test.ts (:1–50; supplier currency comes from the default `@default(IDR)`, `schema.prisma:703`)
  - apps/api/src/test/purchase/po/po.detail-extras.test.ts (:40–84)
  - apps/api/src/test/purchase/po/po.flag-off-publish.test.ts (:30–59, :150–189)
  - apps/api/src/test/purchase/po/po.lines.service.test.ts (:25–74)
  - apps/api/src/test/purchase/po/po.publish-races.test.ts (:35–54)
  - apps/api/src/test/purchase/po/po.routes.test.ts (:110–169)
  - apps/api/src/test/purchase/po/po.service.test.ts (:405–449, :545–604)
  - apps/api/src/test/purchase/po/po.supplier-payable.test.ts (:15–54)
  - apps/api/src/test/purchase/po/po.wo-locks.test.ts (:20–54)
  - apps/api/src/test/purchase/po/suppliers/suppliers.routes.test.ts (:40–89)
  - apps/api/src/test/purchase/po/suppliers/suppliers.service.test.ts (:40–174; the literal `"IDR"` at :145 equals the `"IDR"` of the created suppliers at :135)
  - apps/api/src/test/purchase/po/term-document/term-document.fixture.ts (:20–54)
  - apps/api/src/test/purchase/receipt/receipt.fixtures.ts (:110–179)
  - apps/api/src/test/reports/forecast-reports.service.test.ts (:100–139)
  - docs/modules/inventory/rm-supplier-currency/README.md (full)
  - docs/modules/inventory/rm-supplier-currency/data.md (full)
  - docs/plans/2026-11-13-supplier-currency-guard.md (full)
  - docs/reviews/2026-11-13-supplier-currency-guard-be-security.md (full)
- Omission sweep: I searched the assigned purchase test paths for `supplierMaterial.create|createMany|upsert|update|updateMany` and for raw `supplier_materials` writes. Every create and createMany sends `currency`. The remaining writes change only `is_preferred` or `unit_price` (raw UPDATEs and `updateMany` at `po.service.test.ts:594-595, :759, :1350` and `po.correction.test.ts:386`), and `NOT NULL` does not affect them. The test triggers at `po.service.test.ts:1037/:1159` are UPDATE triggers and do not depend on the fill trigger. No test in the slice references `supplier_materials_fill_currency`. `apps/api/tsconfig.json` has no `include`/`exclude`, so the author's typecheck covers the test files and would catch any create input without `currency`. I also checked `po.supplier-currency.test.ts:45-46`, which is in the inventory and unchanged: it already sends an explicit currency.
- Doc claims checked against the source: `20261113090000_supplier_material_currency_guard/migration.sql:1-6` contains `BEGIN`, `SET LOCAL lock_timeout = '5s'`, a `DROP TRIGGER` and `DROP FUNCTION` of the named objects only, and `COMMIT`. `schema.prisma:1399-1400` now has `currency SupplierCurrency` with no `@default`. These match `data.md:56-60` and README D01 and AC14.
- Supplier currency semantics: every fixture keeps the previous trigger result (supplier currency) or uses the same literal as its supplier.
- Test isolation: no new shared state. All prefixes and cleanups are unchanged.
- Gates: the security review ran (evidence file present, PASS). The author reports that tests and typecheck pass. No route, service, or contract changed, so T01, T02 and the 401/403 tests do not apply.

### Coverage (owasp.md)
- Idempotency: n/a. No stock, money, or document POST was added or changed. The diff touches only test fixtures and docs.
- Race conditions: not found. I checked that no check-then-act was added. The invariant is `NOT NULL` in the database, which is atomic for inserts and conflict inserts. The fixtures do not change any lock order.
- N+1: not found in production code (no production code in this slice). Hand review: there is one per-row extra read in test setup (`po.completeness-gate.test.ts:45`, F1).
- A01 Access control / API1 / API5 / API7: n/a. No route, permission, scope check, or outbound URL fetch changed.
- A02 Misconfiguration / API8: n/a. No runtime configuration, CORS, headers, or debug route changed.
- A03 Supply chain: n/a. No dependency or lockfile change in this slice.
- A04 Cryptography: n/a. No secret, credential, or cryptographic code changed.
- A05 Injection: not found. The fixtures use Prisma inputs only and add no raw SQL. The migration identifiers are constants.
- A06 Insecure design / API6: not found. A missing currency now fails with 23502 and is no longer silently filled. No business flow changed.
- A07 Authentication / API2: n/a. No authentication change.
- A08 Data integrity: not found. The fixtures keep the stored price and currency meaning. The docs state that the guard migration changes no stored values.
- A09 Logging and alerting: n/a. No logging or activity-log change.
- A10 Exceptional conditions: n/a. No error handling changed in this slice. The migration lock timeout is transaction-local (checked in migration.sql:3).
- API3 Object properties: n/a. No wire schema or response DTO changed.
- API4 Resource consumption: n/a for this slice. The only cost effect is the 5 s DDL lock wait, which the README Rollout documents.
- API9 Inventory: n/a. No endpoint was added or removed.
- API10 Third-party APIs: n/a. No third-party call changed.

Limitations: As instructed, I ran no tests, typecheck, or gates. I relied on the author's evidence (14 currency tests, 246 migration tests passing with 3 skipped, 5375 API tests passing, typecheck clean). The other slice (schema, guard migration test, historical migration test, seed, and the remaining fixtures) was not reviewed. I read `migration.sql` and `schema.prisma:1392-1416` only to check the doc claims in my slice. I did not check whether Prisma `migrate deploy` interacts with the explicit `BEGIN/COMMIT`; that belongs to slice 1. I had no shell or git access, so I did not compare the reviewed commit SHA with the working tree. I assume the worktree is at b7d0778c.


## Author disposition

No high or medium finding. Low findings remain recommendations pending the user's inline gate decision.
No code, module documentation, or plan content changed after review.

Slice 1 F1 needs a disposable-database rehearsal before adding exact recovery instructions.
The remaining low findings can be addressed with scoped test, fixture, formatting, and documentation changes.
The optional new fixture helper is not required; prefer existing supplier objects where available.
Lessons will be recorded with accepted remediation; no implementation task followed this review.

## Remediation authorized after round 1

User instruction: fix the low findings.

- F1 accepted: reuse the supplier objects already in scope in completeness, payable, and Work Order lock fixtures. Corrected the security evidence wording.
- F2 accepted: separate the new currency properties in the listed multiline object literals.
- F3 accepted: remove the blank lines that split the ledger table.
- F4 accepted: place all deployment prerequisites before the guard deployment step. Add the rehearsed recovery instructions.

Lessons: L153 covers the unsafe transaction-wrapper pattern found in slice 1. These four edits correct local redundancy, formatting, and runbook ordering.
