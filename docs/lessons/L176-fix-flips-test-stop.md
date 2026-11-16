# L176 — A fix that flips an existing test expectation stops for a decision

Date: 2026-11-16 · Area: process · Source: review · Status: active
Keywords: fix worker, disposition, test expectation, behavior change, review finding, orchestrator, L022

## Symptom

Two fix dispatches in the item master CODE review loop reversed intended behavior. Fix C made a zero-row stock import write a period row, against the tested BR6 rule. Fix J2 kept a PO line item after a supplier change, against the tested clear of an incompatible RM.

## Cause

The orchestrator wrote each disposition from the reviewer claim and did not read the tests that pinned the old behavior. The workers then rewrote those tests to match the new instruction, so the suite stayed green.

## Rule

Tell every fix worker to stop when a fix changes an existing test expectation.

## Guard

`.agents/skills/orchestrator/references/review-loop.md` step 4: read the pinning tests before dispatch, and the fix worker stops when a fix changes an existing test expectation.

## Evidence

Fix r3 commit 141ff1a94 (C restored), revert 7b139938e (J2), `/tmp/item-master/fix-r2.out`, `/tmp/item-master/fe-fix-r4.out`, plan ledger.
