# CODE review r4: qc-final-decision

scope: fix-only
Reviewer: codex:gpt-6.3-astra, effort high (`codex exec -s read-only`), the delta of round 3
Reviewed commit: 6c57fd352 · Delta base: 9aae5e332
Verdict: REVISE. F2, F4, F6, F13, and F14 are closed.

## Findings and dispositions

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F5 | medium | A loan of an older COUNT lot returns after the final decision, and a second cycle ends with the rejection of the lot. Its follow-up of 5 shows the 986 sorted rejects of the first cycle | Fixed. A follow-up reads the checks since the decision before it. The test runs this scenario, and it failed before the fix |

This was the last round of the cap (`orchestrator/references/review-loop.md`, step 7). No other model read the fix of F5. The user gets
this open point in the final report.

| Scope | Round | Reviewed commit | Later changes |
|---|---|---|---|
| All slices | r1 | f6062988d | the fixes of r2 to r4 |
| Stock path | r2 | f6062988d | the fixes of r2 to r4 |
| Fixes of r2 | r3 | 9aae5e332 | the fixes of r3 and r4 |
| Fixes of r3 | r4 | 6c57fd352 | `defectsOf` in `reject-followup.shared.ts` and its test |
