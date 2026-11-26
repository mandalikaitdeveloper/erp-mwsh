# L319 — Bun test does not type-check: run tsc in every test task

Date: 2026-11-26 · Area: tooling · Source: verification · Status: active
Keywords: bun test, typecheck, tsc, json import, test file, verification, chained command

## Symptom

T8 of `docs/plans/2026-11-26-golden-fixtures-forecast-safety-stock.md` added a golden runner that
imports a JSON file. `bun test` passed 20 cases. The API typecheck run at T9 then failed with
TS2352 in that runner: the inferred JSON union did not convert to `GoldenCase[]`.
The T9 commit still landed, because the commit was chained after the typecheck with `;`.

## Cause

Bun transpiles TypeScript and runs it without a type check. The T8 Verification named only
`bun test` commands. The shell chain `typecheck ...; git commit` does not stop on a failed step.

## Rule

Run `bun run --cwd apps/api typecheck` in the Verification of every task that adds or changes a
test file. Chain a commit after a check with `&&`, never with `;`.

## Guard

Review: a task Verification that names only `bun test` gets the typecheck added
(`feature-plan` → Task rules, Verification). The fix commit of T8 records this lesson.

## Evidence

Commits `4e7f003e6` (T8) and `4a36d6860` (T9); the fix commit that casts the JSON through
`unknown`.
