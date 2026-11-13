# CODE review — round 3, fix-only

Reviewed commit: 962d4ea8928b81fa83c2ae9cd1b8bef15262e44b
Reviewer: Claude CLI 2.1.311, opus, effort high
Authorization: user extended review until approval.

Verdict: **APPROVED**

Summary: All four round-2 low findings (F1–F4) are closed at the sites they named. The fix diff adds no high or medium defect. Two new low findings remain, both in docs: the runbook's snapshot comparison can raise a false alarm while writers are live, and the whitespace cleanup changed a historical test transcript without saying so.

Findings:
- id: F1
  severity: low
  rule: Writing standard (each instruction must be possible to do as written) / D01 deploy note
  path: docs/modules/inventory/rm-supplier-currency/README.md:179, :193, :215-221
  evidence: The rollout does not stop writers for the guard migration. Step 3 (:176) expects active API and worker instances. Step 5 (:178) only waits for imports and long transactions to finish. Recovery step 3 (:193) says "Confirm that every value is unchanged" against the snapshot from step 6. Scenario: a user saves an RM supplier price through the RM form, or `sync_master_price` runs on a PO. This happens after the snapshot but before the recovery comparison, and recovery step 4 can make that gap minutes long. The row differs, and the runbook gives no next step for a difference. An operator can then blame the migration or stop the recovery. **[Certain]** The migration (`migration.sql:2-6`) has only `SET LOCAL`, `DROP TRIGGER`, and `DROP FUNCTION`, so it cannot change a stored price or currency. A difference therefore always comes from a normal write. **[Likely]** that such a write happens during a real recovery window. The query also omits `updated_at` (schema.prisma:1405), so the operator cannot separate normal writes from other changes.
  fix: Add `updated_at` to the snapshot query. Record the time when you take the snapshot. In recovery step 3, say that only rows with `updated_at` at or before the snapshot time must match. A row with a later `updated_at` is a normal write, not an effect of the migration.

- id: F2
  severity: low
  rule: AGENTS.md Writing standard ("Do not rewrite … approved historical records")
  path: docs/reviews/2026-11-13-supplier-currency-guard-verification.md:1080, :1088, :1096, :1123-1124
  evidence: Commit 962d4ea8 changed the historical test transcript. Three test names that held a control character (`rejects <CR>=1+1`, shown in the diff as `rejects =1+1`) are now split over two lines (`rejects` / `=1+1`). Two test names that differed only by trailing whitespace (`rejects invalid category slug ` and `…slug    `) are now identical at :1123-1124. The record calls the transcript "historical" (:15) but does not say that it was changed. A reader can no longer tell which test cases ran. Verification results do not change; only how faithful the record is.
  fix: Add one sentence under the "Latest verification" header. It must say that the historical transcript was whitespace-normalized in 962d4ea8: control characters became line breaks, and trailing spaces were removed. You do not need to restore the original bytes.

Note, not a finding: the new tests at migration.test.ts:330-335 sit outside the `describe("guard migration rollback wrapper")` block (:316-328). They still run, they are pure, and they need no hooks. Only their name grouping in the report differs. Moving the loop into the describe is optional.

Closure table:

| Finding | Status | Evidence |
|---|---|---|
| r2 F1 (weak wrapper check) | Closed | migration.test.ts:308-310 now uses whole-line `^SAVEPOINT guard_migration;$` and `^RELEASE SAVEPOINT guard_migration;$` with `m`. The `RELEASE` line no longer satisfies the first check. The deny pattern `^\s*(BEGIN\|COMMIT\|START\s+TRANSACTION)\b` with `im` catches `BEGIN TRANSACTION`, `BEGIN WORK`, `START TRANSACTION`, `COMMIT AND CHAIN`, and lower case. `\b` avoids false matches such as `COMMITTED`. CRLF still works: the replace takes the `\r` (:306-307), so the anchored `$` matches (test :318). The real migration (`BEGIN;` at :2, `COMMIT;` at :6, no plpgsql `BEGIN` line) passes the deny pattern. The suite reports GREEN 250 pass, which agrees with this. The new tests at :330-335 refuse `BEGIN TRANSACTION;` and `START TRANSACTION;`. The author reports RED 16/2 → GREEN 18. |
| r2 F2 (runbook `migrate status`) | Closed | README:197 limits `migrate status` to "migration is applied". :198 and :192 point to the object check at :205-213: both flags true after rollback, false after deploy. The query filters by schema and table, and `to_regprocedure('public.…()')` matches the migration's unqualified name under the default `public` schema. Snapshot steps were added at :179, :193 and :217-221. The comparison wording has a new gap (F1 above). |
| r2 F3 (sibling one-line `currency`) | Closed | candidates.routes.test.ts:75-76 and rm-forecast.routes.test.ts:674-675 now put one key per line, the same as the surrounding objects. |
| r2 F4 (ledger rows) | Closed | Plan :209-213 adds build and verification rows for 30abf76e, the r2 review row, and build and verification rows for 650dfec7. All rows are in one table with no blank lines. Later commits 00b37e90 and 962d4ea8 change only review records and the verification record, so they keep the binding valid (prompt-review rule 4). |

Coverage:
- Read: `.agents/prompt-review.md`. AGENTS.md and CLAUDE.md were in context. Also read the r2 review record with its dispositions (1-120) and the full diff `/tmp/supplier-currency-guard/code-r3.diff` (1-341).
- Changed files opened:
  - migration.test.ts:1-80 and 200-336, with the guard migration SQL (full)
  - candidates.routes.test.ts:55-94
  - rm-forecast.routes.test.ts:655-694
  - L152 (full)
  - module README:150-241
  - plan ledger:180-216
  - security record and verification summary (changed hunks from the diff, plus a grep of the verification record)
- `schema.prisma` `SupplierMaterial` (:1392-1416), read to check that `updated_at` exists (F1 fix).
- Not found in this fix diff:
  - Idempotency: n/a (tests and docs only).
  - Race conditions: no new check-then-act. NOT NULL is still the invariant.
  - N+1: no query changed.
- OWASP Top 10:2025 and API Top 10:2023:
  - A01, A02, A03, A04, A07, A09, API1-3, API5, API7-10: n/a. No route, config, dependency, auth, logging, schema, or outbound change.
  - A05: not found. The wrapper rewrites only a repo-owned file. The runbook queries are read-only constants.
  - A06 and A10: not found. The wrapper now fails with its own message before execution. The DB rollback stays as a second guard.
  - A08: not found in code. The F1 runbook gap is about the wording of a manual check, not data loss.
  - API4: not found. The lock timeout is unchanged.

Limitations:
- I ran no tests, gates, or git commands, as instructed. I relied on the author's evidence: RED 16/2 → GREEN 18, migration 250 pass with 3 existing skips, API 5375 and shared 1303 pass, typecheck, conventions, security, and the lessons check.
- I did not read the full historical verification transcript, as allowed. F2 comes from the diff hunks and a grep.
- The schema-qualified object check assumes the deployment `DATABASE_URL` uses the default `public` schema. **[Likely]**: I did not check the deployment URL.
- I did not use CodeGraph: there is no shell access, and I did not confirm that this worktree has an index.

Low findings remain: **yes, two (F1, F2)**. Neither is high or medium.


## Author dispositions

- F1 accepted. Pause all supplier-link writers and drain active transactions before snapshot capture. Keep writes paused through comparisons and recovery. Add updated_at and snapshot time. Investigate differences before proceeding. This avoids treating a later timestamp as proof of a legitimate write.
- F2 accepted. The verification record explicitly describes normalization of its historical transcript.
- Lessons: no new lesson; these changes correct local runbook scope and disclose historical log formatting.
