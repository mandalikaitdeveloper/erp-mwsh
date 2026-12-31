# CODE review r3 — flaky QC decision key test (#1252), delta with T2

Reviewer: codex:gpt-6-luna high (read-only) · Range: b2d58bc05..88ecc0b53 · Plan: docs/plans/2027-01-01-qc-decision-key-flake.md

## Reviewer output

r3-F1 — low — [docs/lessons/README.md](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-qc-key-flake/docs/lessons/README.md:772): L708 and L709 are dated 2026-12-31, but both lesson files give 2027-01-01. This makes the lesson index contradict its records. Change both index dates to 2027-01-01.

Verdict: CHANGES_REQUESTED

## Dispositions

- r3-F1 (low): accepted. `lessons.ts new` wrote the UTC date; the index rows of L708 and L709 now read 2027-01-01, as the files. No lesson: a one-step date fix.
