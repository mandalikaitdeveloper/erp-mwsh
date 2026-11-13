# L154 — Scan the committed security diff

Date: 2026-11-13 · Area: security · Source: review · Status: active
Keywords: check:security, commit, main, diff, evidence

## Symptom

The frontend security scan ran before the source changes were committed. It reported zero
changed files, so it did not inspect the production diff.

## Cause

The scan script compares Git refs and does not include uncommitted changes.

## Rule

Commit the source and evidence, scan the branch range, then commit the recorded result.

## Guard

The bug-fix, frontend-verify, and frontend-security-review skills require committed source and
evidence before scanning. They use the merge base of `origin/main` and `HEAD`, record the
result, commit the evidence update, and rerun the scan.

## Evidence

CODE review r1 F1 and DESIGN review F1–F5 in `docs/reviews/` for rm-supplier-row-error.
