# FG Recipe Builder, Forecast Others, and Optional FG↔RM Pairing Implementation Plan

> **For agentic workers:** use the repository-approved execution workflow task-by-task.

**Goal:** implement Recipe Builder, preserve `FG.is_others` as Forecast classification, and add optional independent FG↔RM pairing to the single FG form.

**Architecture:** separate Recipe Builder and Paired RM into independent composite boundaries. Add one explicit unique pair relation. Keep Recipe and `is_others` decoupled.

**Tech Stack:** Bun, TypeScript, Hono, Prisma, PostgreSQL, TanStack Start, React 19, React Hook Form, TanStack Query, Zod.

**Execution mode:** PENDING  
**Executor:** PENDING

---

## Dependency Order

```text
DB pair relation
      ↓
Shared contracts
      ↓
 ┌────┴─────┐
 ↓          ↓
Backend    Frontend
 ↓          ↓
Security   Browser/UI
 └────┬─────┘
      ↓
Regression
```

---

## Task 1 — Add Explicit FG↔RM Pair Relation

**Files:**
- Modify `apps/api/prisma/schema.prisma`
- Create Prisma migration

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`

**Verification:** Prisma validation/generation + API typecheck.

- [ ] Add nullable unique pair FK.
- [ ] Add reverse FG relation.
- [ ] Do not modify Recipe relation.
- [ ] Generate migration.
- [ ] Verify uniqueness and soft-delete compatibility.

---

## Task 2 — Shared Recipe Builder Contract

**Files:**
- Create shared Recipe Builder schema + tests.

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-testing`, `backend-type-safety`

- [ ] Add EXISTING/New discriminated union.
- [ ] Reuse FG/RM canonical schemas.
- [ ] Allow FG `is_others=true` or `false`.
- [ ] Reject duplicate Existing RM.
- [ ] Require positive quantity.
- [ ] Add compact response.
- [ ] No `z.coerce.*`.

**Verification:** targeted shared tests + shared typecheck.

---

## Task 3 — Shared Paired RM Contract

**Files:**
- Create `packages/shared/src/inventory/fg/paired-rm/paired-rm.schema.ts`
- Create matching tests.

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-testing`, `backend-type-safety`

- [ ] Request contains FG + `create_paired_rm` + optional SupplierMaterial.
- [ ] Response contains FG slug + paired RM slug/null.
- [ ] Reuse canonical SupplierMaterial contract.
- [ ] Define omitted vs empty Supplier semantics.
- [ ] Do not accept paired RM identity fields from client.

**Verification:** targeted shared tests + shared typecheck.

---

## Task 4 — Backend Recipe Builder Schema Re-export

**Files:**
- Create API schema re-export.

**REQUIRED SKILL:** `backend-schema-dto`

- [ ] Re-export shared schema only.
- [ ] No local Zod mirror.

**Verification:** API typecheck.

---

## Task 5 — Backend Recipe Builder Service TDD

**Files:**
- Create composite Recipe Builder service.
- Create targeted service tests.

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

- [ ] Test FG `is_others=false`.
- [ ] Test FG `is_others=true`.
- [ ] Test Existing RM only.
- [ ] Test New RM only.
- [ ] Test mixed Recipe.
- [ ] Test Supplier optional.
- [ ] Test Existing Supplier.
- [ ] Test Inline Supplier.
- [ ] Test rollback.
- [ ] Use one transaction.
- [ ] Do not import cross-feature services.
- [ ] Do not create paired RM as side-effect.

**Verification:** RED → GREEN targeted service tests.

---

## Task 6 — Recipe Builder Route + RBAC

**REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions`, `backend-testing`, `backend-security-review`

- [ ] Add `POST /inventory/fg/recipe-builder`.
- [ ] Require base FG + Recipe permissions.
- [ ] Require RM/Supplier permissions conditionally.
- [ ] Cover 401/403/201.
- [ ] Write one activity log after success.
- [ ] Keep static route before dynamic FG routes.

**Verification:** targeted route suite passes.

---

## Task 7 — Backend Paired RM Schema Re-export

**Files:**
- Create paired RM API schema re-export.

**REQUIRED SKILL:** `backend-schema-dto`

- [ ] Import contract from shared.
- [ ] No duplicate schema.

**Verification:** API typecheck.

---

## Task 8 — Paired RM Create Service TDD

**Files:**
- Create paired RM service + tests.

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

Test:
- [ ] create FG without pair;
- [ ] create normal FG with pair;
- [ ] create Others FG with pair;
- [ ] paired RM name = FG name;
- [ ] paired RM unit = FG unit;
- [ ] paired RM `is_others=true`;
- [ ] Supplier optional;
- [ ] Existing Supplier;
- [ ] Inline Supplier;
- [ ] pair uniqueness;
- [ ] no Recipe mutation;
- [ ] rollback on failure.

**Verification:** RED → GREEN targeted service tests.

---

## Task 9 — Paired RM Update Service TDD

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

- [ ] Update unpaired FG normally.
- [ ] Add pair later with `create_paired_rm=true`.
- [ ] Existing pair persists on subsequent edits.
- [ ] FG name updates paired RM name.
- [ ] FG unit updates paired RM unit.
- [ ] FG `is_others` changes do not create/delete pair.
- [ ] Supplier omitted preserves current SupplierMaterial.
- [ ] Supplier `[]` clears SupplierMaterial.
- [ ] Supplier payload synchronizes SupplierMaterial.
- [ ] `create_paired_rm=false` cannot silently detach an established pair.
- [ ] No Recipe mutation.
- [ ] One transaction per composite mutation.

**Verification:** targeted update suite passes.

---

## Task 10 — Paired RM Route + RBAC

**REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions`, `backend-testing`

- [ ] Add composite create/update routes.
- [ ] Base FG write permission.
- [ ] RM write required only when pair is created/maintained.
- [ ] Supplier permissions conditional.
- [ ] No Recipe permission for pairing.
- [ ] Cover 401/403/success.
- [ ] Activity log after success.

**Verification:** targeted route tests pass.

---

## Task 11 — Forecast Others Regression

**Files:**
- Inspect/modify Forecast filtering only if required.
- Add focused tests.

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`

- [ ] Verify `is_others=true` maps to Forecast Others.
- [ ] Verify multi-RM Recipe remains valid for Others FG.
- [ ] Verify Forecast classification does not trigger paired-RM mutation.
- [ ] Verify pair presence does not change Forecast classification.

**Verification:** Forecast regression tests pass.

---

## Task 12 — Frontend Recipe Builder Data Layer

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`

- [ ] Import shared contract directly.
- [ ] Use explicit mutation types.
- [ ] Use `ApiClientError`.
- [ ] Invalidate relevant FG/RM/Recipe/Supplier queries.
- [ ] Preserve `is_others` in FG payload.

**Verification:** frontend logic tests pass.

---

## Task 13 — Frontend Recipe Builder Wizard

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `component-refactoring`

- [ ] Four-step wizard.
- [ ] Step 1 includes `is_others`.
- [ ] Recipe does not change when toggling `is_others`.
- [ ] Existing/New mode cleanup.
- [ ] Step 3 contains only New RM.
- [ ] Step 4 review includes Forecast classification.
- [ ] Full shared-Zod validation before submit.
- [ ] Server validation paths navigate to correct step.

**Verification:** typecheck + logic tests + browser verification.

---

## Task 14 — Single FG Form: Independent Pair Toggle

**Files:**
- Modify existing FG create/edit form.

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`

Add:

```text
Is Others          [ ]
Create Paired RM   [ ]
```

- [ ] `is_others` does not control paired Supplier UI.
- [ ] `Create Paired RM` controls paired Supplier UI.
- [ ] Existing paired FG shows pair as active.
- [ ] Do not allow silent pair detach.

**Verification:** focused form tests/browser check.

---

## Task 15 — Single FG Form: Paired Supplier UI

**REQUIRED SKILL:** `frontend-ui-design`, `rbac-permissions`, `frontend-testing`

- [ ] Show Supplier section only when pair enabled/existing.
- [ ] Support Existing Supplier.
- [ ] Support Inline Supplier.
- [ ] Supplier remains optional.
- [ ] Maximum one preferred Supplier.
- [ ] Apply permission-aware controls.
- [ ] Do not render second RM identity form.

**Verification:** UI logic + browser verification.

---

## Task 16 — Frontend Transport for Pairing

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-schema-dto`, `frontend-testing`

- [ ] Normal FG without pair may use existing FG endpoint.
- [ ] Pair-enabled FG uses pair composite endpoint.
- [ ] Existing paired FG update uses pair endpoint.
- [ ] Invalidate FG/RM/Supplier caches correctly.
- [ ] Use `ApiClientError` + existing form error mapping.

**Verification:** service/hook tests pass.

---

## Task 17 — Backend Security / Review Gate

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `backend-testing`

Verify:
- [ ] pair uniqueness;
- [ ] transaction atomicity;
- [ ] conditional permissions;
- [ ] no Recipe coupling;
- [ ] no `is_others`→pair coupling;
- [ ] no cross-feature service imports;
- [ ] post-commit external side-effects only.

**Verification:** backend check, typecheck, targeted tests.

---

## Task 18 — Frontend Security / Review Gate

**REQUIRED SKILL:** `frontend-security-review`, `frontend-code-review`, `frontend-testing`

Verify:
- [ ] no local wire-schema duplication;
- [ ] no `any`;
- [ ] permission UX matches backend;
- [ ] pair toggle independent from `is_others`;
- [ ] existing FG flow preserved.

**Verification:** frontend check, typecheck, logic tests.

---

## Task 19 — Integration / Regression

**REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `module-documentation`

Verification matrix:

```text
Normal FG create/update                 PASS
Others FG create/update                 PASS
Others FG with multi-RM Recipe          PASS
Normal FG with paired RM                PASS
Others FG with paired RM                PASS
Pair add after FG creation              PASS
Pair uniqueness                         PASS
Pair Supplier optional                  PASS
Recipe Builder normal FG                PASS
Recipe Builder Others FG                PASS
RM CRUD                                 PASS
Recipe CRUD                             PASS
Supplier CRUD                           PASS
Forecast Others grouping                PASS
```

- [ ] Confirm rollback in both composite flows.
- [ ] Confirm sheet-sync only after commit.
- [ ] Confirm activity logs once per successful mutation.

---

## Task 20 — Browser / Manual UIT

**Files:**
- Update `docs/testing/fg-recipe-builder-fe-uit.md`

**REQUIRED SKILL:** `module-documentation`, `frontend-ui-design`

Verify:
- [ ] Recipe Builder with `is_others=false`;
- [ ] Recipe Builder with `is_others=true`;
- [ ] Others FG with full Recipe;
- [ ] Pair toggle false;
- [ ] Pair toggle true;
- [ ] paired Supplier section;
- [ ] normal FG + pair;
- [ ] Others FG + pair;
- [ ] edit paired FG name/unit;
- [ ] pair unaffected by Forecast classification;
- [ ] responsive/keyboard/focus behavior.

---

## Final Gate

```text
Prisma migration                 PASS
Shared contract tests            PASS
API check/typecheck              PASS
API targeted/regression tests    PASS
Web check/typecheck              PASS
Web logic tests                  PASS
Forecast Others regression       PASS
Browser UIT                      PASS
Security reviews                 PASS
Code reviews                     PASS
```

Implementation remains blocked until execution mode is explicitly selected after plan approval.
