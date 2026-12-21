# L594 — The branch scan updates every track evidence file

Date: 2026-12-19 · Area: process · Source: review · Status: active
Keywords: security, evidence, re-review, scan, track, branch, gate-protocol

## Symptom

Finding S1-06 (low) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md`: the BE security evidence still recorded the scan of `6d587a21b` (619 files).
The FE file had the scan of the latest commit.

## Cause

Each gate loop updated only the evidence file of its own track. The branch scan covers both tracks.

## Rule

At each branch scan, update the Re-review line of every track security evidence file of the plan.

## Guard

None yet: the fix commit records the latest scan in both files.

## Evidence

The fix commit of CODE branch r1.
