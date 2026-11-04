# L070 — Verify AGY reviewer isolation

Date: 2026-11-03 · Area: review · Source: execution · Status: active
Keywords: agy, reviewer, plan, sandbox, run_command, read-only

## Symptom

AGY 1.4.8 refused a direct write tool in plan mode.
The same mode allowed a shell command to create a probe file.
Adding sandbox restrictions caused a direct shell-write probe to be auto-denied.

## Cause

The read-only assumption covered file-write tools but not every shell operation on this installed version.
A mode name alone did not establish filesystem isolation.

## Rule

Run AGY reviewers with plan mode, sandbox restrictions, and a no-shell prompt after verifying write refusal.

## Guard

The PO header plan requires verified isolation in its Execution Context.
Keep the no-shell prompt required by L068.
Repeat the safety probes when the reviewer CLI version changes.
The shared transport guidance needs this verified restriction during the next lesson fold.

## Evidence

`docs/reviews/2026-11-03-po-header-reviewer-safety.md` records the probes.
Plan commit `e41bca54` requires plan mode and sandbox restrictions.

Both refusal probes also passed on AGY 1.4.12 before the CODE review.
