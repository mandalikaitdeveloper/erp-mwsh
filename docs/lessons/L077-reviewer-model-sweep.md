# L077 — Propose the sweeping doc reviewer model

Date: 2026-11-05 · Area: review · Source: review · Status: active
Keywords: reviewer, model, gpt-6.1-sol, gpt-6-luna, rounds, trickle, design review, roster

## Symptom

The Prodev DESIGN loop with `codex:gpt-6-luna` at effort high found 4, 7, 5, and 3 findings in
rounds 1 to 4. Round 5 with `codex:gpt-6.1-sol` at effort medium found 16 findings (2 high) in one
reply. They included real misses: the "Di QC" supply, a `DRAFT` PO allocation gap, and a
create/status race.

## Cause

Luna reported a few findings per round, even with the "report all findings" rule (L012). The
loop spent four rounds on partial sweeps before a full one.

## Rule

For a DESIGN or PLAN review, propose codex gpt-6.1-sol; gpt-6-luna reported findings in small batches.

## Guard

`.agents/skills/orchestrator/references/roster.md` §2 → Model fit names this result. One run only:
confirm on the next PLAN review.

## Evidence

`docs/reviews/2026-11-05-prodev-new-launching-design-r1.md` to `-r6.md` (loop table in r6).
