# PLAN review r1 — qc-count-decision-ux (combined with the DESIGN r2 low fixes)

- Stage: PLAN · Reviewed commit: `b4b893ed43232ead626315d2802a364f6a4527d4` · Round 1
- Reviewer: AGY 1.5.14, `gemini-4-neon-high`, effort `high`, `--mode plan --sandbox`
- Verdict: REVISE (4 medium, 3 low); the DESIGN r2 low fixes were checked and found accurate

| ID | Severity | Disposition | Evidence checked by the author |
|---|---|---|---|
| F1 | medium | accepted: N3 says 409 and names `incoming.count.test.ts:289-290` and `:354-355` | both tests read; `:354-355` asserted `QC_DOWNSTREAM_EXISTS` |
| F2 | medium | accepted: T15 owns `incoming-detail.test.tsx`, depends on T13, runs it | `incoming-detail.test.tsx:113-114,124,145` |
| F3 | medium | accepted: T13 adds `categoryRead` to `canDecide` with a test | `incoming-detail.tsx:72` |
| F4 | medium | accepted: N4 requires `syncRows` in both dialogs; T13 tests the post-409 retry | `qc-form.ts:28-40` |
| F5 | low | accepted: rule IDs H03, S05, S19, S26; ISSUE and HANDOVER 403 download tests added | rules.md rows read |
| F6 | low | accepted: both Radix packages pinned | `apps/web/package.json` |
| F7 | low | accepted: T18 sets the PRD row to `qa`, `Next: QA` | `feature-plan` rule 5 |

Candidate lessons: a plan that adds a guard ahead of an existing guard must list the tests that assert the old guard's code (F1); a plan that changes a shared row component must list the tests of every screen that renders it (F2, L055 already covers labels).
