# CODE review delta: replay hook timeout after the approval

Date: 2026-12-22
Reviewer: codex:gpt-6-luna, effort medium, `codex exec -s read-only`, one slice
Approved commit before the delta: e2f5f76b6 (record: docs/reviews/2026-12-22-back-merge-qc-incoming-special-test-code-final.md)
Reviewed commit: 900b1ea3b (diff `e2f5f76b6..900b1ea3b` on `apps/api` and `docs/lessons`, 6605 bytes)
Prompt and reply: /tmp/qc-back-merge-1027/review/code7/ (not committed)

Result: APPROVED. No findings.

## Scope of the delta

- `apps/api/src/test/migration/qc-penyerahan-to-handovers.migration.test.ts`, `qc-audit-event-type-main-values.migration.test.ts`,
  `qc-delivery-note-names.migration.test.ts`: `afterAll(..., 120_000)`, the timeout of their `beforeAll`. No assertion changed.
- `docs/lessons/L636-live-qa-seed-needs-profile-row.md`, `docs/lessons/L637-replay-drop-hook-timeout.md`, and their index rows.
- The plan ledger row `verify fix T7`.

## Reviewer reply

"VERDICT: APPROVED. No findings. Bun's `afterAll(fn, timeout)` signature matches the change. Assertions are unchanged, and
L636/L637 include all required sections; both Rule lines are under 20 words."
