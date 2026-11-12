# CODE review r1 for PostgreSQL migration tests

- Reviewed commit: `edde9424f31007fa49a29f9625b5c9c6d89457e6`.
- Reviewed base: `8a7db6ac85dd5b9c629f0bd69c44e32928c6b1f9`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.

Verdict: APPROVED
Summary: The helper fixes both failing tests at the root cause. It pins the foreign key to `ON DELETE RESTRICT` in `pg_constraint`, matches the exact constraint name, and accepts only 23503 or 23001. Savepoint cleanup is correct, and I found no high or medium issues. This is a static read only. I ran nothing, so the PostgreSQL 14, 16 and 18 results in the bug report are the author's claim.

Findings:
- id: F1
  severity: low
  rule: DRY (AGENTS.md coding guideline 3)
  path: apps/api/src/test/migration/qc-incoming.migration.test.ts:14-18; apps/api/src/test/migration/integration-stock-locations.migration.test.ts:12-13
  evidence: Both files already hold their own copy of the "23001 or 23503 for RESTRICT" logic. `qc-incoming.migration.test.ts:461` also checks the catalog separately. The new `restrict-delete.ts` is a third copy of the same pattern.
  fix: Not required for this bugfix, and moving them would break the surgical-change rule. Note it as a follow-up so those two files can use `expectRestrictedDelete`.

- id: F2
  severity: low
  rule: -
  path: apps/api/src/test/migration/restrict-delete.ts:17
  evidence: The comment says "PostgreSQL 18 reports 23001". `qc-incoming.migration.test.ts:16` says 23001 starts at PostgreSQL 17. The two comments disagree about the version where the code changed.
  fix: Reword to "newer releases report 23001, older report 23503", or cite the verified version. The assertion is unaffected.

- id: F3
  severity: low
  rule: -
  path: apps/api/src/test/migration/restrict-delete.ts:10-15
  evidence: The catalog query pins `conrelid` and `conname`, but not `confrelid`, the parent table. The caller's `deleteParent` closure could delete from the wrong parent and still pass if the constraint name in the error matched. Today the names are unique and match the migrations (`rm_planning_notes_rm_id_fkey` and `rm_planning_note_revisions_rm_id_fkey` in `20261111160000_rm_planning_notes/migration.sql:42,45`). `discontinue_anchors_fg_id_fkey` and `discontinue_anchors_anchor_rm_id_fkey` are in `20261111080000_forecast_discontinue/migration.sql:77,80`.
  fix: Optional. Add `confrelid::regclass::text` to the select and assert it, or add a `parentTable` parameter.

- id: F4
  severity: low
  rule: -
  path: apps/api/src/test/migration/restrict-delete.ts:24-27
  evidence: If `ROLLBACK TO SAVEPOINT` throws in `finally`, for example on a dropped connection, that error replaces the assertion failure. Also, `$1::regclass` with an unqualified name depends on `search_path`, which is fine for this disposable database.
  fix: Optional. No change needed.

- id: F5
  severity: low
  rule: -
  path: apps/api/src/test/migration/purchase-database-contract.test.ts:320,393
  evidence: These tests hard-code `code: "23503"`. If the PostgreSQL 18 behavior is real, they may fail there if those constraints are RESTRICT. They are outside this diff. The report says the full suite ran only on 16.15 and the two target files ran on 18.6.
  fix: Out of scope. Check these two tests against PostgreSQL 18 before the CI image moves.

Coverage:
- Files read: `restrict-delete.ts`, `rm-planning-notes.test.ts`, the head of `forecast-discontinue.test.ts`, the diff and the bug report.
- Test strength: the catalog check blocks a silent downgrade to NO ACTION. `rejects.toMatchObject` checks the code and the exact `constraint`. If the DELETE unexpectedly succeeds, `rejects` fails and the savepoint rollback restores the row.
- SQLSTATE: the allowed set is exactly {23503, 23001}.
- Savepoints: `SAVEPOINT`, `ROLLBACK TO` and `RELEASE` are paired in `try/finally`. The unique savepoint name does not clash with `refused`. The outer `ROLLBACK` in `inRolledBackTransaction` is intact.
- Foreign keys: all four constraint names match the migration SQL.
- Cleanup: `Refusal` was narrowed to `"23505" | "23514"`, and `expectRefused` has no leftover 23001 path.
- Disposable database safety: all SQL is parameterized. The deletes use seeded ids inside a rolled-back transaction. No production code changed.
- OWASP: n/a. The diff touches only test files, with no routes, input handling or permissions.
- Idempotency, race and N+1: n/a for migration test helpers.

Limitations: I ran no tests, so the PostgreSQL 14/16/18 results in the bug report are the author's claim. I did not read the full `forecast-discontinue.test.ts` beyond its first 80 lines. I read the changed hunk only through the diff, and the `check-conventions` grep found no rule about helper files in `src/test/migration`. I did not open the rule catalogs or `docs/modules/forecast/rm-notes/data.md` beyond the migration SQL.

## Disposition

- F1. Keep the other migration tests outside this patch. The new helper covers both reported failures.
- F2. Keep the verified version in this helper. PostgreSQL 17 source uses 23503 and PostgreSQL 18 source uses 23001 for RESTRICT.
- F3. Keep the catalog check and the exact runtime constraint match. The four constraint names are distinct in the test schema.
- F4. Keep the cleanup error visible. A failed rollback leaves the test connection unusable.
- F5. Keep the Purchase tests outside this patch. CI uses PostgreSQL 16 and the full migration suite passed there.

## Security

The SQL binds the constraint names and fixture IDs. The deletes run inside rollback-only transactions on the disposable test database. The security scanner passed with no production scopes.
