# L312 — Test every syntax form of a ban

Date: 2026-11-26 · Area: tooling · Source: security · Status: active
Keywords: ts-morph, check-conventions, R013, element-access, globalThis, parenthesized, bypass, Math.round

## Symptom

The T10 security self-review probe: `Math["round"](x)`, `globalThis.Math.round(x)`, `(Math).round(x)`, `Number.prototype.toFixed.call(x, 2)`, and `toFixed` on an `any` receiver gave 0 R013 violations; `Math.round(x)` gave 1.

## Cause

R013 matched only a `PropertyAccessExpression` whose receiver is the plain identifier `Math`, and a `toFixed` receiver typed `number`. The tests covered the alias and destructuring forms only.

## Rule

A convention rule that bans a member also tests element access, parentheses, non-null, globalThis, and prototype forms.

## Guard

`docs/conventions/check-conventions.md` → Implementation notes (L312 line); six F1 cases in `apps/api/src/test/conventions/r013.test.ts`.

## Evidence

`docs/reviews/2026-11-25-rounding-primitives-guard-security.md` F1; fix `c37f8d529` (RED 5 fail, GREEN 21 pass).
