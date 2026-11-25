# L296 — An import or call ban in an arch test parses the AST

Date: 2026-11-25 · Area: tooling · Source: review · Status: active
Keywords: arch, archunit, regex, ast, text-scan, comment, false-negative, P1

## Symptom

The Codex CODE review of P1 (rule A09) found a medium gap. `import /* ; */ { Hono } from "hono";` and `const d = Date();` passed the regex detector.
A string that contains `import ... from "hono"` failed it.

## Cause

The P1 detector copied the regex text scan of `D1 forecast`. A regex sees no token boundaries: it cannot skip block comments and strings, and each call form needs its own pattern.

## Rule

Detect forbidden imports and calls with the TypeScript AST; a regex scan misses comment and string syntax.

## Guard

`apps/api/src/test/arch/calc-purity.arch.test.ts` parses each file with the TypeScript compiler API and has regression cases for the three review scenarios.
`docs/conventions/architecture-tests.md` → Implementation notes states that a new import or call ban uses the AST.

## Evidence

`docs/reviews/2026-11-25-calc-purity-code-branch-r1.md` (F1, reviewed commit `48acdb977`). The fix commit is on `chore/calc-purity-arch-test`.
