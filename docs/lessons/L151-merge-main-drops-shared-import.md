# L151 — Typecheck after a clean merge

Date: 2026-11-13 · Area: process · Source: verify · Status: active
Keywords: merge, main, auto-merge, import, Badge, typecheck, conflict-free, ReferenceError

## Symptom

After `git merge origin/main` reported no conflict, `recommendation-columns.test.tsx` failed: "ReferenceError: Badge is not defined" in `StockCountNote`.

## Cause

PR #309 removed the last `Badge` use on `main` and deleted its import. This branch added a new `Badge` use in another hunk of the same file. Git merged both hunks cleanly, so the new use lost its import. A clean merge is not a correct merge.

## Rule

After you merge main, run typecheck and the tests of every file both branches changed.

## Guard

`branch-finish` §2 runs the full verify on the final commit; this session caught it with the affected UI tests and `tsc` right after the merge. No machine guard for the merge step yet.

## Evidence

Merge commit `82fb2ec9` on `bugfix/fg-stock-exact-month`; the import fix commit follows it.
