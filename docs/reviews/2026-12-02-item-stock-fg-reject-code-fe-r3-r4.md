# CODE review r3 and r4 — item stock FG reject, track fe (S7b)

- Stage: CODE (Full tier), track fe, rounds 3 and 4 (delta only).
- Reviewer: AGY (agy:gemini-4-neon-high), one slice per round in the detached review worktree. No file written.
- Earlier records: `docs/reviews/2026-12-02-item-stock-fg-reject-code-fe-r1.md`, `docs/reviews/2026-12-02-item-stock-fg-reject-code-fe-r2.md`.

## Round 3

- Reviewed commit `1dce8b785`; delta `3fbf663af..1dce8b785` (fix batch R2). Dispatch `ctx_eb57da7a70c0`.
- Verdict: REVISE. 10 of 11 round 2 rows fixed; R2A-R2-F1 partly.

| ID | Severity | Path | Finding (short) | Disposition |
|---|---|---|---|---|
| R3-R3-F1 | medium | `apps/web/src/features/warehouse/item-stock/stock/components/stock-adjust-form.tsx:31` | Batch R2 added `error.status !== 429` to the shared S7a helper `adjustOutcomeDescription`, so the Adjust panel lost the 429 server message on a resend (ui.md:208) | accepted (orchestrator read the diff): revert the helper, suppress the 429 only in `reject-panel.tsx` |
| R3-R3-F2 | low | `apps/web/src/test/warehouse/item-stock/reject/reject-panel.test.tsx:162` | The 429 test had no body, so the guarded branch was not exercised | accepted |

## Round 4

- Reviewed commit `546d524c2`; delta `1dce8b785..546d524c2` (fix batch R3, 4 files). Dispatch `ctx_eece40aea433`.
- Verdict: APPROVED. R3-R3-F1 fixed (the helper equals its round 1 base text; `git diff 3fbf663af..546d524c2` of the file is empty; Adjust 429 regression test). R3-R3-F2 fixed. No new finding.

## Result

Track fe CODE review: APPROVED in round 4 of 5.
