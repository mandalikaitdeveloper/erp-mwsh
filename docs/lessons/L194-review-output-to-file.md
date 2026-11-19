# L194 — Reviewer output to a file

Date: 2026-11-19 · Area: review · Source: execution · Status: active
Keywords: review, agy, output, transcript, verdict

## Symptom

The Purchase CODE round 6 ran with a saved prompt file but no output file. The next agent had only the verdict from a hand-off summary.

## Cause

The coordinator ran AGY without the `> "$OUT" 2>&1` redirect of the reviewer row. The terminal held the only copy of the reply.

## Rule

Redirect every reviewer run to its output file before you record the verdict.

## Guard

`orchestrator/references/transports.md` §2 reviewer rows already redirect to `$OUT`. No check enforces it: none yet.

## Evidence

Prompt `/tmp/purchase-flow-execute/review-6fd85366e.prompt` without an output file; `docs/reviews/2026-11-19-purchase-flow-simplify-code-branch-r6.md`.
