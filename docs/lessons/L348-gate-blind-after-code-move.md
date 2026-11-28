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

Branch `chore/schema-gate-shared` (issue #536) closes the gap:

- `packages/shared/scripts/conventions/r005-schema-dto.ts` fails a mechanical derivative and a
  `Partial<…>` type. Test: `r005-schema-dto.test.ts`. Baseline `r005-baseline.ts`: empty since #550.
- `apps/api/scripts/conventions/r005-schema-dto.ts` fails a local wire-named schema, a local
  mechanical derivative, and a wire-named re-export from outside `@erp/shared`.
  Test: `apps/api/src/test/conventions/r005.test.ts`.
- `scripts/parity/enum-parity.ts` fails a `z.enum([...])` copy of a Prisma enum in
  `packages/shared/src` (`enum-inline` in `scripts/check-parity.ts`), and pairs `RM_ANCHOR_ROLES`
  with `RmAnchorRole`. It reads the TypeScript AST, not text (L296; review r1 B1). Tests: `scripts/__tests__/enum-parity.test.ts`,
  `scripts/__tests__/check-parity.integration.test.ts`. Known copies: `scripts/parity/allowlist.ts`.
- A stale baseline entry fails, so each baseline only shrinks. Review still checks the shape difference
  (`.agents/skills/backend-code-review/SKILL.md` → H01 row).

## Evidence

Audit and rule revision on branch `docs/schema-rule-revision`, commit `66ca71b22`, plan
`docs/plans/2026-11-29-schema-rule-revision.md`.
