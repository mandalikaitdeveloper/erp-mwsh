# L325 — Recheck worker QA verdicts

Date: 2026-11-27 · Area: process · Source: browser · Status: active
Keywords: qa, live, browser, haiku, worker, PASS, FAIL, spec, black box

## Symptom

In live QA batch A the claude:haiku worker marked A1 and A2 PASS, although "Lanjut" on the Detail step saved without the
review step. In batch B2 it marked B2 FAIL only because the spec numbered data rows from 1 while the UI shows file lines.

## Cause

The batch A spec did not tell the worker to judge every sentence of Expected, so it accepted a partial match. The batch
B2 spec had a wrong expected row number: an orchestrator error, not an app defect.

## Rule

Make live QA specs judge every Expected sentence; the orchestrator rechecks each FAIL and one screenshot per batch.

## Guard

The batch A2, B2, C2, R, and R2 specs carry the line "Judge strictly. Every sentence of Expected must hold for PASS".
The plan ledger records each orchestrator re-judgment. No skill line yet: add it to `orchestrator/references/worker-spec.md`
at the next fold.

## Evidence

`/tmp/items-fg-rm/qa/batch-A-report.txt` (A1, A2 re-judged FAIL → T15); `/tmp/items-fg-rm/qa/results-B2.json` case B2
(re-judged PASS); ledger rows "qa QA A2", "qa QA B2" in `docs/plans/2026-11-27-item-fg-builder.md`.
