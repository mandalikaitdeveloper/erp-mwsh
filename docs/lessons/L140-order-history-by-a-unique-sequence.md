# L140 — Order history rows by a key that cannot tie

Date: 2026-11-12 · Area: database · Source: verify · Status: active
Keywords: order, history, revision, changed_at, uuid, tie, millisecond, flaky, test

## Symptom

`backend-verify` on `feature/fg-pair-create-delete-option` failed twice in `note.service.test.ts`. Each run failed another test: "history newest first", then "AC3, BR3 blank text". The file passed 5 times alone. The branch does not touch the RM note module.

## Cause

`rm_planning_note_revisions.changed_at` is `@default(now())` with millisecond precision. Two saves in one millisecond get the same value. The tie-breaker is `id`, a random UUID. So the order of those rows is random in the service (`history`) and in the test helper (`revisions`).

## Rule

Order history rows by a key that cannot tie, never by a random UUID tie-breaker.

## Guard

Test `keeps the insert order for revisions with the same changed_at (L140)` in `note.service.test.ts`. The fix adds `seq` (migration `20261112130000_rm_note_revision_seq`). Next fold: a `backend-database` query rule.

## Evidence

`/tmp/fg-pcd/backend-verify.log` line 7544 and `/tmp/fg-pcd/backend-verify-2.log` line 7469 (scratch); `note.service.ts:94` `orderBy: [{ changed_at: "desc" }, { id: "desc" }]`.
