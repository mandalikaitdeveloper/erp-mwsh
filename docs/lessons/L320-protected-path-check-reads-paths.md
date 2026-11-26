# L320 — A protected-path check reads the changed paths, not only parsed content

Date: 2026-11-26 · Area: tooling · Source: review · Status: active
Keywords: protected path, label check, ci, git diff, golden fixtures, check:golden, metadata

## Symptom

The first `check:golden` asked for the label `golden-fixture-approved` only when the parsed
`cases` changed. A PR that changed the runner or the set metadata passed CI without the label.

## Cause

The check compared parsed JSON content. A protected-path rule is about any change under the
folder, and parsed content does not see every file of that folder.

## Rule

Decide a protected-path rule from `git diff --name-only <base> <head> -- <folder>`. Use parsed
content only for the rules about the content.

## Guard

`scripts/__tests__/check-golden-fixtures.test.ts` → "a changed runner or set metadata without a
case change still needs the label (review F1)".

## Evidence

CODE branch review r1, finding F1
(`docs/reviews/2026-11-26-golden-fixtures-forecast-safety-stock-code-branch-r1.md`).
