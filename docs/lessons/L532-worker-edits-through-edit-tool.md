# L532 — Require Edit or Write in every worker spec

Date: 2026-12-09 · Area: process · Source: execution · Status: active
Keywords: worker, spec, Edit, Write, sed -i, python, heredoc, rewrite, append

## Symptom

In the sampling standard simplify run, the T18 worker changed files with one `sed -i` and with python rewrites. The BE-fix-r1 worker appended to a test file with a heredoc. The orchestrator recorded both as process breaks.

## Cause

The worker-spec template names only `sed -i` (`.agents/skills/orchestrator/references/worker-spec.md:37`, L110). No line bans python or a heredoc. `docs/ai-development-flow.md` line 493 even recommends a Python script for a multi-line edit (L008).

## Rule

In a worker spec, require Edit or Write for every file change; ban python, sed, and heredoc rewrites.

## Guard

None yet. Follow-up: change `worker-spec.md:37` to this rule, and align the L008 line of `docs/ai-development-flow.md` §8 with it. Both files were outside the write scope of T21.

## Evidence

Plan `docs/plans/2026-12-09-qc-sampling-standard-simplify.md`, ledger rows T18 ("one `sed -i` and python rewrites") and BE-fix-r1 ("one heredoc append to a test file (Edit rule), lesson in T21").
