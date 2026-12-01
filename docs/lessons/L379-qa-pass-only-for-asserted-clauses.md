# L379 — PASS only what was asserted

Date: 2026-12-01 · Area: process · Source: review · Status: active
Keywords: QA, black box, PASS, assertion, evidence, harness, QA final review

## Symptom

QA final review r1 answered REVISE. BB26 claimed an empty state on five screens, but the saved
results checked four. BB24 expected every AC1 and AC2 value, but the harness asserted two per response.

## Cause

The PASS cells repeated the Expected text instead of the assertion list. The coordinator's
self-review counted rows per AC and BR, not the assertions behind each row.

## Rule

Mark a QA row PASS only when a saved assertion checks each Expected clause.

## Guard

None yet. Follow-up: add the rule to `docs/qa/README.md` → Black box testing and to the QA
self-review checklist. The rows now name their assertions (`1dbbe556f`). Name any other evidence,
such as a route or component test, with its path and title in the row.

## Evidence

`docs/reviews/2026-12-01-rm-model-safety-qa-final-r1.md` → QF1, QF2, QF3; fix `1dbbe556f`; approval
in `docs/reviews/2026-12-01-rm-model-safety-qa-final-r2.md`.
