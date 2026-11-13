# L154 — Scan the committed security diff

Date: 2026-11-13 · Area: security · Source: review · Status: active
Keywords: check:security, commit, main, diff, evidence

## Symptom

The frontend security scan ran before the source changes were committed. It used `HEAD` as the
head ref and reported zero changed files, so it did not inspect the production diff.

## Cause

The scan script compares Git refs and does not include uncommitted changes. The default base
also hides the intended branch range when the scan runs before the code commit.

## Rule

Run the security scan after committing, against main and the reviewed commit.

## Guard

The bug-fix review step now runs the scan after the code commit with explicit `main` and
`HEAD` refs, then records the result in the evidence file.

## Evidence

CODE review r1 F1 in `docs/reviews/2026-11-13-rm-supplier-row-error-code-branch-r1.md`.
