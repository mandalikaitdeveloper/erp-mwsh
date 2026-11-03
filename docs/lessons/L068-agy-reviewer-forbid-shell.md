# L068 — Forbid shell in AGY reviewer spec

Date: 2026-11-03 · Area: review · Source: review · Status: active
Keywords: agy, headless, jetski, reviewer, shell, auto-denied, no output, plan

## Symptom

`agy --mode plan --model gemini-3.8-flash-high --print "<CODE review spec>"` exited 0 with only:
`jetski: no output produced — a tool required the "command" permission that headless mode cannot prompt for, so it was auto-denied.`
No review text came back.

## Cause

The spec told the reviewer to read files and the diff. It did not forbid shell tools.
The model chose a shell command to read a file. Headless plan mode denies shell, and the denial ended the whole run. `transports.md` §2
says plan mode denies shell; the spec did not pass that fact to the reviewer.

## Rule

Open every AGY reviewer spec with a rule that forbids shell tools; a denied command ends the run empty.

## Guard

none yet. Follow-up: add a "no shell; file-view tools only; absolute paths" line to two places.
They are the AGY reviewer row of `orchestrator/references/transports.md` §2 and `.agents/prompt-review.md` rule 2.
Never fix it with `--dangerously-skip-permissions` on a reviewer: that flag allows writes.

## Evidence

Branch `bugfix/stock-import-wide-format`, 2026-11-03: `/tmp/stock-import-wide/out-r1b.md` was empty.
The same spec with a leading tool rule (`spec-r1c.md`) returned a full review:
`docs/reviews/2026-11-03-stock-import-wide-format-code-branch-r1.md`.
