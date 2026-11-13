# CODE review — round 2

Reviewed commit: 30abf76e802c0411547f4563f32d4aa17a2e8e51
Reviewer: Claude CLI 2.1.311, opus, effort high
Builder: Codex

Verdict: **APPROVED**

Summary: All eight round-1 low findings are closed at their listed sites. The fixes add no high or medium defect. Four new low findings remain: one weak check in the new wrapper guard, one runbook step that cannot do what it says, two sibling formatting sites, and missing ledger rows.

Findings:
- id: F1
  severity: low
  rule: T04 (test isolation) / L152
  path: apps/api/src/test/migration/supplier-material-currency.migration.test.ts:309
  evidence: The check `!rewritten.includes("SAVEPOINT guard_migration;")` can never fail. The text `"RELEASE SAVEPOINT guard_migration;"` contains that substring. So the guard does not check that the BEGIN line was rewritten. Scenario: someone changes the migration's first line to `BEGIN TRANSACTION;` or `START TRANSACTION;`. The replace at :306 misses it. The deny pattern at :308 (`^\s*(BEGIN|COMMIT)\s*;`) also misses it. The includes check passes, and the SQL runs without the L152 error. [Certain] PostgreSQL only warns on a nested `START TRANSACTION`. It then fails `RELEASE SAVEPOINT guard_migration` because that savepoint does not exist, and the `finally` ROLLBACK runs. [Likely] So no data escapes, but the failure is a confusing database error, not the guard's message. Both wrapper tests at :317-327 test the COMMIT side only.
  fix: Anchor both checks to whole lines, for example `/^SAVEPOINT guard_migration;$/m` and `/^RELEASE SAVEPOINT guard_migration;$/m`. Add `START\s+TRANSACTION` and `BEGIN\s+\w+` to the deny pattern. Add one test that refuses an unsupported BEGIN boundary.

- id: F2
  severity: low
  rule: Writing standard (each instruction must be possible to do as written) / D01 deploy note
  path: docs/modules/inventory/rm-supplier-currency/README.md:196 (also :191-192)
  evidence: Step 7 says "Run `bunx prisma migrate status` and confirm that the trigger and function are absent." [Certain] `migrate status` shows only migration records. It does not show triggers or functions. Steps 2 and 3 ask the operator to confirm that the trigger, the function, and the stored values are unchanged, but they give no way to check. An operator who runs only `migrate status` may think the trigger check is done.
  fix: Split step 7 into two sentences. Give the SQL checks that the migration test already uses (:269-270): `SELECT 1 FROM information_schema.triggers WHERE event_object_table = 'supplier_materials' AND trigger_name = 'supplier_materials_fill_currency'` and `SELECT to_regprocedure('supplier_materials_fill_currency()')`. Refer to the same queries in step 2.

- id: F3
  severity: low
  rule: AGENTS.md Coding guideline 6 (match the existing style); same pattern as slice2 F2
  path: apps/api/src/test/purchase/po/candidates/candidates.routes.test.ts:75; apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts:674
  evidence: `supplier_id: supplier.id, currency: supplier.currency,` and `supplier_id: secondSupplier.id, currency: secondSupplier.currency,` are still on one line in objects that put one key per line. Slice2 F2 named only slice-2 files. These two branch-introduced sites are in slice-1 files, so this is not a regression. I found them with a repo-wide search for the pattern.
  fix: Put `currency` on its own line at both sites.

- id: F4
  severity: low
  rule: feature-execute step 8 (ledger row per task commit)
  path: docs/plans/2026-11-13-supplier-currency-guard.md:207-208
  evidence: The ledger stops at the round-1 review row and the follow-up verification row. Row :207 still says "Inline gate decision pending." The plan has no row for remediation commit 30abf76e. The evidence for it exists only in the review prompt: wrapper RED 14/2 → GREEN 16, the F3 mutation 15/1, the timeout rehearsal, `backend-verify` exit 0, and `test:migration` 248 pass.
  fix: Add a `build` row for 30abf76e, with its RED/GREEN, mutation, and rehearsal evidence. Add a `verification` row for the fresh `backend-verify` and `test:migration` results. Rows that only add to the ledger keep this approval valid (prompt-review rule 4).

Closure table:

| Finding | Status | Evidence |
|---|---|---|
| S1 F1 (lock-timeout recovery) | Closed | README:182-200 has the recovery steps, P3009, resolve `--rolled-back`, and the `DATABASE_URL` precondition. The rehearsal record shows lock held → 5485 ms abort → data kept → P3009 → resolve → deploy → data kept. A ROW EXCLUSIVE lock blocks the SHARE ROW EXCLUSIVE lock that DROP TRIGGER needs, so the test was realistic. One wording gap remains (F2). |
| S1 F2 (wrapper not checked) | Closed for the reported risk (COMMIT escape) | migration.test.ts:303-314 handles CRLF and whitespace. A COMMIT line that is not rewritten throws, because the RELEASE line is then missing. The BEGIN-side check is weak (F1), but it fails safe. L152 and its index row are present. |
| S1 F3 (no mixed-currency case) | Closed | :283-296 add a USD link on an IDR supplier and assert it is unchanged after the migration. The builder reports that a deliberate backfill mutation fails this assertion. Note: the test compares before and after values, not the literal `"USD"`. The mutation evidence covers this. |
| S1 F4 (repeated inline lookups) | Closed (optional) | discontinue.fixtures:107, rm-planning.scope:47 and prodev-source:36 now read the supplier into a named variable first. bulk-approve:65,453-506 use literal currencies that match :52 and :429, including the IMPORT supplier at :549 and :531. Note: :65 repeats the IMPORT→USD mapping from :52, so a change there would also need :65. |
| S2 F1 (extra reads where supplier is in scope) | Closed | completeness-gate:45,114, supplier-payable:41 and wo-locks:45 use `supplier.currency`. Security record :22 is reworded. Only po.database:172 and po.lines.service:63 still read the supplier by ID, as the finding allowed. |
| S2 F2 (one-line currency key) | Closed at all 7 listed sites | po.approval:95, po.service:571, suppliers.routes:76, suppliers.service:86,95,148 and receipt.fixtures:160. Two sibling sites remain (F3). |
| S2 F3 (blank lines break ledger table) | Closed | Plan :200-208 is now one table with no blank lines. |
| S2 F4 (runbook order) | Closed | README:176-180 lists confirm writers → never resume an old writer → wait for idle → deploy → result. |

Coverage:
- Read: `.agents/prompt-review.md`, AGENTS.md and CLAUDE.md (in context), `docs/product-context.md` (lines 1-150), `backend-code-review/SKILL.md`, `rules/owasp.md`, both round-1 records with their dispositions, the full plan (1-211), and the full diff `/tmp/supplier-currency-guard/code-r2.diff` (1-503).
- I opened every assigned file at its changed hunks, with the fixture setup around them:
  - discontinue.fixtures.ts:90-119
  - rm-planning.scope.test.ts:25-64
  - supplier-material-currency.migration.test.ts:1-80 and 200-329
  - candidates.bulk-approve.test.ts:1-75 and 420-559, plus a grep of every `workOrderFor` caller
  - prodev-source.fixture.ts:1-60
  - po.approval.test.ts:75-114
  - po.completeness-gate.test.ts:30-129
  - po.service.test.ts:555-589
  - po.supplier-payable.test.ts:30-49
  - po.wo-locks.test.ts:35-54
  - suppliers.routes.test.ts:55-89
  - suppliers.service.test.ts:70-159
  - receipt.fixtures.ts:140-174
  - L152 (full) and lessons/README.md (header; the new index row from the diff)
  - module README.md:150-216
  - security record (full), timeout-rehearsal record (full), both review records (full)
- Repo-wide greps: remaining inline supplier lookups (only po.database:172 and po.lines.service:63), and one-line `supplier_id, currency` pairs (F3).
- Checked that every changed fixture currency matches the supplier currency the old trigger would have copied. No product source, migration SQL, schema, route, or contract changed.

### Coverage (owasp.md)
- Idempotency: n/a. The diff changes only tests and docs. No stock, money, or document POST was added or changed.
- Race conditions: not found. No new check-then-act. NOT NULL is still the atomic invariant. The bulk-approve deadlock tests keep their lock order and change only fixture currency literals.
- N+1: not found. No production query changed. The fixes remove per-row supplier reads (completeness-gate:45 in a loop). Hand review (T09).
- A01 Access control / API1 / API5 / API7: n/a. No route, `requirePerm`, scope, or URL fetch changed. The 401/403 assertions in bulk-approve:551-552 are unchanged.
- A02 Misconfiguration / API8: n/a. No runtime config changed. The runbook's `DATABASE_URL` precondition targets one confirmed database.
- A03 Supply chain: n/a. No dependency or lockfile change.
- A04 Cryptography: n/a. No secret or key handling changed.
- A05 Injection: not found. The new test SQL uses `$n` parameters or constants. The wrapper rewrites only a repo-owned migration file.
- A06 Insecure design / API6: not found. The guard behavior is unchanged. The runbook now covers the failure path (F2 wording only).
- A07 Authentication / API2: n/a. No authentication change.
- A08 Data integrity: not found. The transition test now proves that a mixed-currency link survives the migration. The rehearsal shows the stored price and currency survive a failed deploy and its recovery.
- A09 Logging and alerting: n/a. No logging change.
- A10 Exceptional conditions: not found. A failed migration rolls back in its explicit transaction (rehearsed). An unsafe wrapper fails before or during execution and leaves nothing committed (F1 concerns only the error message).
- API3 Object properties: n/a. No request or response schema changed.
- API4 Resource consumption: not found. The DDL lock wait is still limited to 5 s; the rehearsal measured 5485 ms.
- API9 Inventory: n/a. No endpoint added or removed.
- API10 Third-party APIs: n/a. No outbound call changed.

Limitations:
- I ran no tests, gates, or git commands, as instructed. I relied on the builder's evidence: wrapper RED/GREEN, the F3 mutation, the rehearsal, `backend-verify` exit 0, and `test:migration` 248 pass. I could not see the reverted mutation source or the rehearsal probe script.
- [Likely] F1's fail-safe claim assumes PostgreSQL's documented behavior for a nested `START TRANSACTION` (a warning) and for `RELEASE` of a missing savepoint (an error).
- I did not compare the worktree to commit 30abf76e myself. The git status at session start showed a clean tree with HEAD at 30abf76e.
- CodeGraph was not used: this worktree has no index, and I have no shell access.

Low findings remain: **yes, four (F1–F4)**. None is high or medium.


## Author dispositions and final follow-up

The user authorized low-finding remediation. All four additional findings are accepted and fixed.

- F1: whole-line savepoint checks and a broader transaction-start rejection replace substring checks. New BEGIN TRANSACTION and START TRANSACTION tests failed first, then passed.
- F2: the runbook separates migration status from object checks. It supplies trigger/function SQL and a before/after link snapshot query.
- F3: both sibling currency properties now follow the surrounding multiline style.
- F4: ledger rows record remediation commit 30abf76e, its evidence, and round 2.

Follow-up verification: currency tests 18 pass; migration suite 250 pass, 3 existing skip, 0 fail.
The earlier full API suite remains valid for behavior: the last API fixture changes only move property lines.
No production source or migration SQL changed. The new helper changes affect only the migration suite.
Lessons: L152 updated with unsupported transaction-start cases and whole-line validation.

Review cap: Standard tier cap 2 reached. The final follow-up source and runbook edits have not received an independent review.
Do not treat the APPROVED verdict above as approval of these later source or module documentation edits.
A third review requires the user's explicit cap extension.
