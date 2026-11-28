# L348 — A gate stops seeing code that moved to another package

Date: 2026-11-29 · Area: process · Source: user · Status: active
Keywords: gate, R005, re-export, moved, shared, blind, Iron Law, check-conventions, parity, enums

## Symptom

The user asked for an audit of every `*.schema.ts` file. Eight `RequestCreate*`/`RequestUpdate*`
schemas existed in `packages/shared`, and the newest came from a contract lock two days earlier.
`check:conventions` R005 and `check-parity --strict` both reported 0 errors.

## Cause

The Iron Law check in `apps/api/scripts/conventions/r005-schema-dto.ts` reads only variable
declarations in BE schema files. The schemas moved to `@erp/shared` (2026-07-11), and the BE files
became `export { … } from` re-exports, which are not declarations. The shared R005 copied only
the DTO-pair half. Enum parity compares only the arrays that `enums.ts` holds, so an unregistered
Prisma enum copied inline also passes. Nobody proved the gates against the new file layout.

## Rule

After a symbol moves to another package, plant one violation and prove each gate that checked it still fails.

## Guard

None yet for the gate itself; a `chore/` branch fixes R005 and enum parity (GitHub follow-up issue).
Until then, `.agents/skills/backend-dev-flow/references/rules.md` → R005 row names the gap, and
`.agents/skills/backend-code-review/SKILL.md` → H01 row tells the reviewer to read the shared file.

## Evidence

Audit and rule revision on branch `docs/schema-rule-revision`, commit `66ca71b22`, plan
`docs/plans/2026-11-29-schema-rule-revision.md`.
