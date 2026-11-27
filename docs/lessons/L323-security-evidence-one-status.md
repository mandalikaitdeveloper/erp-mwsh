# L323 — One final Status line

Date: 2026-11-27 · Area: security · Source: review · Status: active
Keywords: check:security, evidence, Status, re-review, FAIL, frontend-security-review

## Symptom

The T19 frontend security re-review found a medium finding. It wrote `Status: FAIL` into
`docs/reviews/2026-11-27-item-fg-builder-fe-security.md`. `check:security` still printed PASS for the branch.

## Cause

`scripts/check-security-quality.ts:263` tests `/^Status:\s*PASS$/m` on the whole file. The earlier T6 section kept its
`Status: PASS` line. The gate matched that line and ignored the later FAIL.

## Rule

Keep one final Status line in a security evidence file; earlier sections write Section result instead.

## Guard

The evidence file now has one final `Status: PASS` line. The T20–T22 worker specs asked for exactly one.
`check-security-quality.ts` reads the last `Status:` line (T24); three tests in
`scripts/__tests__/check-security-quality.test.ts` cover PASS then FAIL, FAIL then PASS, and one PASS. The rule line is in
`.agents/skills/orchestrator/references/worker-spec.md` (next to L240). The `scripts/` change needs a reviewer of another
model family at branch finish.

## Evidence

T19 re-review commit `bc8b30924` (Status FAIL, gate PASS); fix and one-line evidence `d969ef4ba`, `26404bfa5`; plan ledger
row "fe security T19" in `docs/plans/2026-11-27-item-fg-builder.md`.
