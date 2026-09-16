# Inventory FG Remediation Implementation Plan

## Execution status

Completed on `bugfix/inventory-fg-remediation` through commits `4ffa0fe`, `68c71a4`, `57334ac`, `a00b4ce`, and `7857b11`.

- Backend CRUD now generates immutable, collision-safe slugs from `name`.
- Import preview and worker preserve existing `code`/`slug` identity and generate new slugs from `name`.
- `a00b4ce` preserves existing slugs for imports matched by `CODE`.
- `7857b11` makes stale sheet upserts idempotent when the FG was deleted before worker execution.
- FE form validation composes the shared code schema; edit code is read-only; FG action controls use Shadcn `Button`.
- Backend Inventory FG: 223 tests passed; frontend Inventory FG: 56 tests passed; backend and frontend typechecks passed.
- Browser visual verification remains pending because no browser-control tool is available in this session.

> REQUIRED SUB-SKILL: subagent-driven-development (recommended) or executing-plans. Steps use checkbox syntax for tracking.

Goal: Make Inventory FG identity behavior correct and stable: code is required and immutable, slug is generated from name with collision handling, import follows the same contract, and affected FE controls use Shadcn UI.

Architecture: Keep existing routes, Prisma schema, permissions, sheet sync, and import ownership. Add an FG-scoped transaction-aware slug allocator shared by CRUD and bulk import, enforce immutable code at FE and BE boundaries, preserve shared Zod constraints, and replace the three raw-button groups with Shadcn Button.

Tech Stack: Bun, TypeScript, Prisma 7/PostgreSQL, Hono, BullMQ, Zod, React 19, TanStack Start, React Hook Form, Shadcn/Radix UI, Vitest/Bun tests.

---

## Source of truth and constraints

- Design: docs/superpowers/specs/2026-09-15-inventory-fg-remediation-design.md
- Findings: docs/bugfix/inventory-fg-review-findings.md
- Branch: bugfix/inventory-fg-remediation
- FinishGood.code and FinishGood.slug are already unique; no migration is planned.
- packages/shared/src/inventory/fg/fg.schema.ts remains the canonical wire contract.
- Backend logic requires RED → GREEN tests. Presentation-only changes require visual/browser evidence.
- Do not change endpoint paths, permission keys, export headers, sheet payloads, or slugs of existing records.

## File map

Backend:

- Create apps/api/src/modules/application/inventory/fg/fg.utils.ts for transaction-aware name slug allocation.
- Modify apps/api/src/modules/application/inventory/fg/fg.service.ts for CRUD identity rules.
- Modify apps/api/src/modules/application/inventory/fg/import/import.service.ts for slug/code mismatch validation.
- Modify apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts for new-row slug allocation.
- Modify apps/api/src/lib/prisma-errors.ts only if field-level P2002 detection is needed.
- Modify the FG service and import tests for regression coverage.

Frontend:

- Modify apps/web/src/features/inventory/fg/fg.schema.ts, components/form/edit.tsx, components/table/columns.tsx, components/fg-export-button.tsx, and components/fg-print-button.tsx.
- Modify apps/web/src/test/inventory/fg/fg.schema.test.ts; adjust fg-form-permissions.test.tsx only if its existing assertions enumerate editable fields.

## Task 1: Verify database and contract gates

REQUIRED SKILL: backend-database, backend-schema-dto, frontend-schema-dto

Files: Read apps/api/prisma/schema.prisma:276-319, packages/shared/src/inventory/fg/fg.schema.ts:5-32, and apps/api/src/modules/application/inventory/fg/import/import.schema.ts:42-79.

- [x] Step 1: Validate the existing Prisma contract.

Run:

~~~bash
cd apps/api && bunx prisma validate
~~~

Expected: valid schema; both code and slug remain unique; no migration is required.

- [x] Step 2: Confirm shared schema ownership.

Verify RequestFGSchema.code still uses FG_CODE_SCHEMA. Do not add a local wire schema or change the shared request DTO.

- [x] Step 3: Record the gate result.

The final evidence must state that the existing database and shared contract were sufficient.

## Task 2: Write failing backend CRUD identity tests

REQUIRED SKILL: backend-testing, backend-service, backend-type-safety

Files: Modify apps/api/src/test/inventory/fg/fg.service.test.ts.

- [x] Step 1: Change the old slug expectation to name-derived behavior.

Use a fixture with name "Test FG One" and assert:

~~~ts
const result = await fgService.create({ ...BASE_FG, name: "Test FG One" }, ACTOR);
expect(result.slug).toBe("test-fg-one");
~~~

- [x] Step 2: Add normalized-name collision coverage.

Create two records with distinct codes and names "Rose/01" and "Rose01"; assert slugs rose01 and rose01-2, including the database values.

- [x] Step 3: Add empty normalized-base coverage.

Create a record with name "///"; assert statusCode: 400 and an error mentioning the invalid name/slug input, not duplicate code.

- [x] Step 4: Separate duplicate-code coverage.

Create the same code twice with different names; assert the second call remains the existing 400 duplicate-code response.

- [x] Step 5: Strengthen immutable identity coverage.

Update with { code: "TEST-FG-CHANGED", name: "New Name" }; assert response and database retain the original code and original name-derived slug.

- [x] Step 6: Run RED.

~~~bash
cd apps/api && bun test src/test/inventory/fg/fg.service.test.ts
~~~

Expected: name-source and collision assertions fail against current code; unrelated tests still execute.

## Task 3: Implement the CRUD slug allocator and error mapping

REQUIRED SKILL: backend-service, backend-type-safety, backend-testing

Files: Create apps/api/src/modules/application/inventory/fg/fg.slug.ts; modify fg.service.ts; modify apps/api/src/lib/prisma-errors.ts only when needed.

- [x] Step 1: Add a typed FG allocator.

Implement this contract in fg.slug.ts:

~~~ts
export const generateUniqueFGSlug = async (
  tx: Prisma.TransactionClient,
  name: string,
): Promise<string> => { /* normalize, probe, suffix */ };
~~~

Use normalizeSlug(name), reject an empty base with BadRequestError, probe the transaction client, try base, base-2, base-3, and stop after 100 candidates with a controlled 400. Use no any, z.coerce, or unchecked casts.

- [x] Step 2: Add field-aware unique detection if required.

If the current Prisma helper cannot distinguish fields, add this narrowed helper to prisma-errors.ts:

~~~ts
export function isPrismaUniqueErrorOn(err: unknown, field: string): boolean {
  if (!isPrismaUniqueError(err)) return false;
  const target = err.meta?.target;
  return Array.isArray(target) && target.some((value) => value === field);
}
~~~

- [x] Step 3: Use the allocator in create.

Call generateUniqueFGSlug(tx, data.name) inside the existing transaction and persist its result as slug. Leave forecast writes and sheet enqueue behavior unchanged.

- [x] Step 4: Map unique errors accurately.

Map P2002 on code to the existing duplicate-code message, map P2002 on slug to a slug conflict, and rethrow an unclassified unique error instead of blaming code.

- [x] Step 5: Keep update identity immutable.

Continue excluding code; explicitly exclude any incoming slug if present. Do not recalculate slug when name changes. Add a WHY comment describing URL/import/sheet identity stability.

- [x] Step 6: Run GREEN and commit.

~~~bash
cd apps/api && bun test src/test/inventory/fg/fg.service.test.ts
git add apps/api/src/modules/application/inventory/fg/fg.slug.ts apps/api/src/modules/application/inventory/fg/fg.service.ts apps/api/src/lib/prisma-errors.ts apps/api/src/test/inventory/fg/fg.service.test.ts
git commit -m "fix(inventory-fg): generate stable name slugs"
~~~

Expected: all CRUD identity tests pass.

## Task 4: Write failing import tests

REQUIRED SKILL: backend-import-pipeline, backend-testing, backend-type-safety

Files: Modify apps/api/src/test/inventory/fg/import/import.service.test.ts; modify import.worker.test.ts if its existing fixtures cover bulk execution.

- [x] Step 1: Test slug/code mismatch rejection.

Seed an FG, preview a row containing its slug and a different code, and assert an error saying the existing code cannot change and valid excludes that row.

- [x] Step 2: Test new-row name slug.

Execute a new row whose NAME and CODE normalize differently; assert the created row uses normalizeSlug(NAME).

- [x] Step 3: Test existing identity preservation.

Execute a row with matching existing SLUG and CODE; assert neither stored identity changes.

- [x] Step 4: Run RED.

~~~bash
cd apps/api && bun test src/test/inventory/fg/import/import.service.test.ts src/test/inventory/fg/import/import.worker.test.ts
~~~

Expected: mismatch and code-derived slug assertions fail before implementation.

## Task 5: Implement import identity enforcement and bulk slug allocation

REQUIRED SKILL: backend-import-pipeline, backend-service, backend-type-safety, backend-testing

Files: Modify apps/api/src/modules/application/inventory/fg/import/import.service.ts and import/bulk/bulk.upsert.ts. The existing preview DTO already carries string errors, so import/import.schema.ts is unchanged.

- [x] Step 1: Reject code changes during preview.

In the existing slug decision matrix, turn target.code !== pr.code into a row error. Keep matching rows valid only when imported code equals the existing immutable code.

- [x] Step 2: Resolve existing identity before raw insert values.

Before building fgValues, identify rows matched by existing slug or code. Existing rows retain current slug and code; only genuinely new rows receive allocated slugs. Preserve Prisma.sql/Prisma.join parameterization and ON CONFLICT (code) semantics.

- [x] Step 3: Allocate new slugs from names.

For new rows, use the FG allocator or a transaction-scoped batch equivalent with row.name. Track candidates reserved earlier in the same chunk so duplicate normalized names receive deterministic suffixes. Existing rows never receive a newly generated identity.

- [x] Step 4: Preserve concurrent safety.

Keep database uniqueness authoritative. A race must produce a controlled field-aware error/warning; never silently relabel a slug collision as duplicate code.

- [x] Step 5: Run the import partition and commit.

~~~bash
cd apps/api && bun test src/test/inventory/fg/import
cd apps/api && bun test src/test/inventory/fg
git add apps/api/src/modules/application/inventory/fg/import apps/api/src/test/inventory/fg/import
git commit -m "fix(inventory-fg): preserve identity during import"
~~~

Expected: import tests and the full FG backend partition pass.

## Task 6: Restore shared FE validation with RED → GREEN tests

REQUIRED SKILL: frontend-schema-dto, frontend-type-safety, frontend-testing

Files: Modify apps/web/src/test/inventory/fg/fg.schema.test.ts and apps/web/src/features/inventory/fg/fg.schema.ts.

- [x] Step 1: Add failing form-boundary assertions.

Add:

~~~ts
expect(RequestFGSchemaForm.safeParse({ code: "", name: "Product", size: 30 }).success).toBe(false);
expect(RequestFGSchemaForm.safeParse({ code: "=FORMULA", name: "Product", size: 30 }).success).toBe(false);
expect(RequestFGSchemaForm.safeParse({ code: "FG_PRODUCT_01", name: "Product", size: 30 }).success).toBe(true);
~~~

- [x] Step 2: Run RED.

~~~bash
cd apps/web && bunx vitest run src/test/inventory/fg/fg.schema.test.ts
~~~

Expected: the first two form tests fail against the current local code definition.

- [x] Step 3: Compose from the shared code validator.

Import FG_CODE_SCHEMA from @erp/shared/inventory/fg/fg.schema and chain the form-only no-whitespace rule onto it. Do not create a local wire z.object or use z.coerce.

- [x] Step 4: Run GREEN and commit.

~~~bash
cd apps/web && bunx vitest run src/test/inventory/fg/fg.schema.test.ts
git add apps/web/src/features/inventory/fg/fg.schema.ts apps/web/src/test/inventory/fg/fg.schema.test.ts
git commit -m "fix(inventory-fg): preserve shared code validation"
~~~

## Task 7: Make code readonly and replace all FG raw buttons

REQUIRED SKILL: frontend-ui-design, frontend-type-safety, frontend-testing

Files: Modify components/form/edit.tsx, components/table/columns.tsx, components/fg-export-button.tsx, and components/fg-print-button.tsx. Review fg-form-permissions.test.tsx and update it only when its existing field assertions enumerate the code control.

- [x] Step 1: Make edit code non-editable.

Keep fg.code visible, pass disabled or readOnly through the existing InputForm contract, and omit code from the PATCH body. The create form remains required and editable.

- [x] Step 2: Replace the table status trigger.

Use the existing Button import with variant ghost, compact classes, and the current aria label. Keep DropdownMenuTrigger asChild, the status pill, chevron, and menu callbacks.

- [x] Step 3: Replace export and print select-all controls.

Use compact Shadcn Button components inside DropdownMenuLabel, preserving type button, click behavior, selected-set state, text, and dropdown event behavior. Use semantic tokens only.

- [x] Step 4: Run FE checks.

~~~bash
cd apps/web && bunx vitest run src/test/inventory/fg
cd apps/web && bun run check:conventions
cd apps/web && bun run typecheck
~~~

- [ ] Step 5: Verify visually.

In the in-app browser, inspect status, export, and print dropdown keyboard/focus behavior; confirm select-all does not close the menu unexpectedly; confirm edit code is visible but non-editable; check narrow viewport layout and semantic colors.

- [x] Step 6: Commit the UI unit.

~~~bash
git add apps/web/src/features/inventory/fg/components apps/web/src/test/inventory/fg/fg-form-permissions.test.tsx
git commit -m "fix(inventory-fg): align identity form and shadcn controls"
~~~

## Task 8: Apply targeted type-safety cleanup

REQUIRED SKILL: backend-type-safety, frontend-type-safety

Files: Only production files already touched under the FG backend/frontend feature.

- [x] Step 1: Remove new unchecked casts.

Use explicit DTOs, Prisma.TransactionClient, and narrowed Prisma/BullMQ values. Do not introduce any, as any, as unknown as, or DTO index signatures.

- [x] Step 2: Validate both packages.

~~~bash
cd apps/api && bun run typecheck
cd apps/web && bun run typecheck
~~~

Expected: both exit 0 with no new errors.

## Task 9: Run security/code review and final verification

REQUIRED SKILL: backend-security-review, frontend-security-review, backend-code-review, frontend-code-review, verification-before-completion

Files: Review all changed source, tests, docs, and the final diff.

- [x] Step 1: Run backend gates.

~~~bash
cd apps/api && bun run check:conventions
cd apps/api && bun run check:arch
cd apps/api && bun run typecheck
cd apps/api && bun test src/test/inventory/fg
~~~

- [x] Step 2: Run frontend gates.

~~~bash
cd apps/web && bun run check:conventions
cd apps/web && bun run check:arch
cd apps/web && bun run typecheck
cd apps/web && bun run test:logic -- src/test/inventory/fg
~~~

- [x] Step 3: Run canonical shared tests.

~~~bash
cd packages/shared && bun test src/inventory/fg/fg.schema.test.ts
~~~

- [x] Step 4: Re-run security and code-review checklists.

Confirm explicit requirePerm, upload limits, worker Zod parsing, parameterized SQL, F005/R001/R003/R007, Shadcn-first UI, layer direction, explicit mutation generics, and no FE token/redirect/XSS regression.

- [x] Step 5: Inspect final diff.

~~~bash
git diff --check main...HEAD
git diff --stat main...HEAD
git status --short
git log --oneline --decorate -8
~~~

Expected: no whitespace errors; only Inventory FG remediation files are changed; the worktree is clean after commits.

- [x] Step 6: Prepare handoff evidence.

Report name-based slug behavior, immutable code behavior, import behavior, Shadcn replacements, every test command/result, and browser verification. Do not claim completion without command output and visual evidence.

## Plan self-review

- Spec coverage: Tasks 2–5 cover identity and import; Task 6 covers FE schema; Task 7 covers UI and visual evidence; Task 8 covers type safety; Task 9 covers security/code review and gates; Task 1 records the no-migration contract gate.
- No placeholders: Every implementation task names files, behavior, commands, and expected results.
- Type consistency: generateUniqueFGSlug(tx, name) is the shared backend contract; CRUD and import both consume it; import rows retain name, code, and optional slug.
- Scope consistency: No task changes database schema, permissions, endpoint paths, or unrelated modules.
