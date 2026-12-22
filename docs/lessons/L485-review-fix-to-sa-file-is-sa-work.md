# L485 — A review fix to an SA file is SA work

Date: 2026-12-04 · Area: process · Source: review · Status: active
Keywords: position boundary, SA, ARC, ui.md, README, review fix, follow-up, hand-off, team mode, path ownership

## Symptom

The PLAN reviewer found F6 (low). Four review fix commits of the `ARC` plan phase changed the text of `ui.md` and of the module README. Those commits carry no `SA` row in the ledger.

## Cause

One holder has `SA` and `ARC`, so the session treated the two files as its own in each phase. `docs/team.md` gives their text to `SA`; `ARC` writes only their status cells.

## Rule

Put a review fix to README or ui.md text in an SA commit with its ledger row.

## Guard

Plan note N14 of this change. Follow-up for the next lessons fold: add the line to `.agents/skills/orchestrator/references/review-loop.md`.

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r5.md` finding F6. `docs/team.md` → Path ownership.

Repeat: review `docs/reviews/2026-12-21-qc-receive-quantity-difference-plan-r2.md` finding F6. A records task gave `ARC` the requirement text of a `ui.md`.
