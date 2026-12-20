# CODE review of the whole branch, round 1: quantity count

Reviewer: Codex CLI 0.172.0, `gpt-6.1-sol`, effort high, read-only, a new session.
Reviewed commit: `a7e7df619dd79eeb4c0d0dcb44940eafcce09896`. Base: `0fc278f2e83fdc8ee0f054ee6ab26a96426c22c6`.
Scope: the fit of the contract, the backend, and the web. `check-parity --strict`: 0 error, 0 warning.

Verdict: **REVISE**, one medium finding. The reviewer found no other gap in these points:
web calls against routes, permissions, error codes of FS12, the calculation, one full `KG` story, the deploy order, and the module docs.

## Findings

- **branch-1 (medium, FF06): the dialog did not show the refusal of a count above 1.000.000.000.**
  Accepted. The server reports it at the whole list `box_lines`, and no element shows an error of a whole list.
  `countFormPath` now sends an error of a whole list to the form message at the top of the dialog. This also covers `findings` and `weights`.
  Tests: `incoming-count-dialog.test.tsx` → "a server error without one field" (2 tests) and `incoming-count-form.schema.test.ts` → "countFormPath". They failed before the fix.
- **Found by the author during this fix (medium, BR16): a `KG` lot with more than 500 opened boxes did not save and showed no reason.**
  The form has at most 500 weight fields, and the error went to the same hidden list.
  "Jumlah Box Dibuka" now shows "Paling banyak 500 box dibuka untuk lot dengan satuan KG". The limit of 500 is not new.
  Test: `incoming-count-form.schema.test.ts` → "more opened boxes than weight fields shows its limit at Jumlah Box Dibuka, not at a hidden list". It failed before the fix.

Lesson: L541.

## Round 2

A new session of the same reviewer read the delta `a7e7df619` → `7c09ae843` (3 files).
Verdict: **APPROVED**. Both findings are closed, and there is no new finding.
