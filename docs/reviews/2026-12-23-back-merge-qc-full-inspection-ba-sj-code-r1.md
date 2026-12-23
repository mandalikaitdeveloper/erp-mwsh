# Review CODE r1 — back-merge QC full inspection, BA texts, internal SJ, no destructive test

- Reviewed commit: `ec1f7385d9` (branch `feature/qc-back-merge-full-inspection-ba-sj`; base `ee020374bb`; main `6ce6ff1311`)
- Reviewer: codex:gpt-6-luna, effort medium, three parallel slices (Orca `worker-start`), read-only, in a detached review worktree
- Builder: claude:claude-sonnet-5-5. Specs: `/tmp/qc-back-merge-1077-1079/code-spec-S{1,2,3}.md`

## S1 — backend code, contract, migrations

Verdict: APPROVED. Findings: none.

- First answer: a summary only; the follow-up asked for the full format. Its Coverage named the remerge diff of 3 files.
- The author asked for the remaining 20 conflict files of `apps/api/src` and `packages/shared/src` (`s1-rest.txt`, both merge commits).
- Expanded answer: every listed path checked with `git show --remerge-diff` of `72bf2dd38b` and `ea7a9aeae0`; also the three new routes
  (`incoming.route.ts:141-173`, `qc.incomingRelease`, `qc.incomingDecide`, `qc.incomingCount`), the item lock and category scope
  (`incoming-lock.shared.ts`), the legacy replay map (`incoming-stored-result.shared.ts`), and the SQL of
  `20261223100000_qc_internal_delivery_note_repair` (conditional renames, unconditional function body). No lost hunk, no raw material
  read, no old `sj_*` name, no destructive path left, no permission, scope, or lock fault.

## S2 — backend tests and migration tests

Verdict: APPROVED. Findings: none.

- First answer: a summary only; the follow-up asked for the full format and one judgment per builder deviation.
- AC7/AC8 (repair migration test) build both naming states and assert the catalog and the guard. AC13 (`qc-no-destructive-test`) keeps AB15 and AC54.
- Deviations, each judged valid: (a) hold-action-answers create/update cases removed (no `incomingService.create/update` on staging);
  (b) BR20 inspection-form test reduced (no handover receipt on staging); (c) M1 without paired FG; (d) `QC_ITEM_UNIT_QTY_INVALID`;
  (e) `qc/internal/goods-issue.special-test.test.ts` removed (the staging-only destructive item-ledger posting is gone; the author confirmed
  that `goods-issue.shared.ts` at `ee020374bb` held `special_test_id` and `special_sample_qty`, and the branch file holds neither);
  (f) the two `specialTestHold` N3 tests removed (option gone in main).

## S3 — frontend

Verdict: APPROVED. Findings: none.

- First answer: a summary only; the follow-up gave the full format.
- Coverage: remerge diffs of both merge commits under `apps/web`; the `qcCategoryRead` gates of the hold action, the move card, and the
  batch dialog upload against the backend route permissions; item adaptations and `delivery_note_*` fields; changed web tests.

## Result

APPROVED in round 1 (no high, medium, or low finding). No lesson: the summary-only answers are a known reviewer pattern (memory hint), no rule gap.
