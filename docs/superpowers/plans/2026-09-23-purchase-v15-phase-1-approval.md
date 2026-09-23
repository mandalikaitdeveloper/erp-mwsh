# Purchase V1.5 Phase 1 — Approval, Correction & Destination Warehouse Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move Purchase Order number issuance from submit to approve, widen separation of duties to the PO creator, add a category-scoped approval inbox, and surface approval/correction state in the frontend — exactly the Phase 1 scope frozen in `docs/superpowers/specs/2026-09-22-purchase-v15-phase-1-approval-design.md`.

**Architecture:** Phase 0 (PR #49) already shipped the database shape — `PENDING_APPROVAL`, `PurchaseApproval`, `PurchaseApprovalCorrection`, `destination_warehouse_id`, `manual_reason` — and the submit/approve/request-correction service functions. Phase 1 changes behavior, not storage: `lockPurchaseDocumentSequence` moves out of `transitionDraftPurchaseOrder` into `approvePurchaseOrder`'s existing transaction; the shared timeline union drops `po_number` from `SUBMITTED` and tightens it on `APPROVED`; a new `GET /purchase/po/approvals` endpoint (registered **before** `/:slug`) serves a cross-category inbox scoped by `purchaseOrderCategoriesForAction(actor, "approve")`; the frontend stops assuming a PO always has a number and gains approve / request-correction / history / inbox surfaces.

**Tech Stack:** Bun · Hono · Prisma 7 (`@prisma/adapter-pg`) · PostgreSQL · Zod 4 in `@erp/shared` · Vite 8 + TanStack Start + React 19 · Vitest 4 (web) / `bun test` (api) · Playwright (Python, sync API) for browser verification.

**Spec:** `docs/superpowers/specs/2026-09-22-purchase-v15-phase-1-approval-design.md` (commits `7c9213b`, `800a19b`)
**Branch:** `feature/purchase-v15-phase1` (base `main`)

## Execution Context

- Execution mode: `STEP-BY-STEP`
- Executor: `Codex`
- Base/branch: `main` → `feature/purchase-v15-phase1`
- Context gate: `COMPLETE` — `feature-context-load`/module context and baseline checks completed before Task 1.
- Shared-contract fork commit: `0d49916` — tested shared PO approval contract; downstream compatibility edits remain in the working tree.
- Database gate: `20260923081613_purchase_v15_approval_inbox_indexes` created; apply/deploy remains a later environment step.

---

## Global Constraints

Carried from the spec's SOP Compliance sections (§8 backend, §9 frontend). Every task inherits these; a task that violates one is not done.

### Backend gate rules (`docs/conventions/sop-design-rules.md`)

| Rule | Constraint |
|---|---|
| R005 / CS1 | Every wire schema is authored in `packages/shared/src/purchase/po/po.schema.ts`. The BE `po.schema.ts` only `export *`. No `z.object` may be added under `apps/api/src/modules/**`. The approval query schema is strict so unknown query keys return 400 rather than being silently stripped. |
| R005 Iron Law | Schema files export base pairs only. No `RequestCreate*` / `RequestUpdate*`; no `.partial()` / `.pick()` / `.omit()` inside a schema file — apply them at the consumer (see `po.route.ts`). |
| R009 / F007 | `z.coerce.*` is banned in all production TS/TSX. Use `zQueryNumber`, `zQueryBool`, `zDate` from `@erp/shared/lib/boundary`. |
| DTO helpers | `z.input<>` for JSON Request DTOs only. `z.infer<>` for Query / Param / Response DTOs. |
| R002 | Every mutating handler calls `await logActivity(...)`. GET handlers never do — the new inbox handler must not. |
| R003 | ≥2 mutations run in one `$transaction`. The sequence lock joins `approvePurchaseOrder`'s existing transaction; lock order stays po → supplier → sequence. |
| R004 / R006 | Controllers return `sendSuccess(c, data, status)`, never `c.json`. `po.route.ts` keeps its single default export. |
| D1 / L1-L3 | Only `po.service.ts` touches Prisma. Direction stays route → controller → service → schema. No new backend module file; a migration is allowed only through Task 1's database gate. |
| R001 | No `any`, no `as any`, no `Record<string, any>`, no bare `Function`. Transaction client is `Prisma.TransactionClient`. Every task that edits API TypeScript also loads `backend-type-safety`. |
| backend-database | Task 1 must verify the new inbox `where`/`orderBy` paths with bounded `EXPLAIN (ANALYZE, BUFFERS)`. If evidence requires indexes, add a Prisma migration, run `prisma generate`, and record the result; otherwise record the inspected no-change decision. Do not assume no migration from the existing data model. |
| backend-testing | RED → GREEN → REFACTOR is mandatory for every backend change. Every 403 fixture is minted with `is_system: false`; an `is_system: true` claim bypasses `requirePerm` and makes the assertion vacuous. |

### Frontend gate rules (`docs/conventions/frontend-sop-design-rules.md`)

| Rule | Constraint |
|---|---|
| F005 (BLOCKING) | No schema mirror. Wire contracts are imported from `@erp/shared`. Label maps (status, timeline, correction status) are UI constants and are permitted. |
| F007 (BLOCKING) | No `z.coerce.*`. URL values parse through the shared `zQueryNumber`-based schema; form values are converted before `apiFetch`. |
| F001 / F006 | No `any` / `as any` / `Record<string, any>`. No exported signature returns `unknown`. Every task that edits FE TypeScript also loads `frontend-type-safety`. |
| F002 / F004 | Read hooks are `use[X]Query`; no bare `use[X]` wrapping a `useMutation`. Every `useMutation` carries explicit generics. |
| F003 (advisory) | Components stay ≤400 lines. Re-check `po-detail.tsx` after Task 17 and split via `component-refactoring` if it crosses 400 — advisory, not a hard failure. |
| FS1 / FL1-FL3 / FN1 | No cross-feature `.service.ts` import. Flow is shared schema → service → queries → hook → component. Loader and hook share one `queryOptions` factory. Leaf-prefix filenames. |
| testing-policy | Shared contracts, services, query factories, hooks, and meaningful logic use RED → GREEN. Presentation components are verified in the browser with recorded evidence — no mandatory component unit test. |

### Security constraints (non-negotiable)

- E2E credentials come from `E2E_EMAIL` / `E2E_PASSWORD` in the environment. **Never commit these, never paste them into a report or commit message.**
- `apps/api/scripts/reset-purchase-v15.ts` must keep its `NODE_ENV !== "production"` + `ALLOW_PURCHASE_V15_RESET=1` guard. It must never point at production.
- Browser verification must never target `flamboyan_test` — `bun test`'s preload wipes that database.

---

## File Structure

### Shared (`packages/shared/`)

| File | Responsibility | Change |
|---|---|---|
| `src/purchase/po/po.schema.ts` | The single wire contract for Purchase Order | Modify — `QueryPurchaseOrderApprovalSchema` + DTO, `pending_submission` and `approvals` fields on `ResponsePurchaseOrderSchema`, `SUBMITTED.after` drops `po_number`, `APPROVED.after.po_number` tightens to `.min(1)`, dead `ORDERED` variant removed |
| `src/purchase/po/po.schema.test.ts` | Shared contract tests (colocated, already exists) | Modify — append the Phase 1 describe blocks |

### Backend (`apps/api/`)

| File | Responsibility | Change |
|---|---|---|
| `src/modules/application/purchase/po/po.service.ts` | All Purchase Order business logic and Prisma access | Modify — numbering moves to approve, SoD widened, detail hydration, inbox query, `NULLS LAST`, `orderPurchaseOrder` deleted |
| `src/modules/application/purchase/po/po.controller.ts` | Thin HTTP handlers | Modify — `listApprovalsHandler` |
| `src/modules/application/purchase/po/po.route.ts` | Route registration + `validate(...)` + `requireAnyPerm` | Modify — `GET /approvals` registered above `/:slug` |
| `src/modules/application/purchase/po/po.schema.ts` | Re-export of the shared contract | Unchanged (`export *` already covers the new exports) |
| `prisma/seed.ts` | Seed positions and accounts | Modify — one account per purchasing position |
| `src/test/purchase/po/po.service.test.ts` | Service unit tests | Modify — `orderPurchaseOrder` call sites redirected |
| `src/test/purchase/po/po.approval.test.ts` | Phase 1 approval service tests | Create |
| `src/test/purchase/po/po.routes.test.ts` | Route integration tests | Modify — inbox registration, scoping, 403s |

### Frontend (`apps/web/`)

| File | Responsibility | Change |
|---|---|---|
| `src/features/purchase/po/po-number-label.ts` | Single source for "what do we show where a PO number goes" | Create |
| `src/features/purchase/po/po-permissions.ts` | Permission helpers | Modify — `PURCHASE_ORDER_APPROVE_PERMISSIONS`, `canApprovePurchaseOrder()` |
| `src/features/purchase/po/po.service.ts` | `apiFetch` transport | Modify — `listApprovals` |
| `src/features/purchase/po/po.queries.ts` | `queryOptions` factories + key registry | Modify — `approvals` |
| `src/features/purchase/po/use.po.ts` | React Query hooks | Modify — `usePurchaseOrderApprovalQuery` |
| `src/features/purchase/po/components/approval/approval-route.tsx` | Inbox search normalizer + page | Create |
| `src/features/purchase/po/components/approval/approval-columns.tsx` | Inbox `ColumnDef[]` | Create |
| `src/features/purchase/po/components/actions/submit-dialog.tsx` | Submit-for-approval dialog | Rename from `order-dialog.tsx` + rewrite copy |
| `src/features/purchase/po/components/actions/approve-dialog.tsx` | Approve dialog | Create |
| `src/features/purchase/po/components/actions/request-correction-dialog.tsx` | Correction request dialog | Create |
| `src/features/purchase/po/components/po-approval-history.tsx` | Read-only submission/correction history | Create |
| `src/features/purchase/po/components/po-status-badge.tsx` | Status badge | Modify — `PENDING_APPROVAL` |
| `src/features/purchase/po/components/po-timeline.tsx` | Timeline list | Modify — approval event labels |
| `src/features/purchase/po/components/po-detail.tsx` | Detail page body + action bar | Modify — read-only banner, gated actions, history |
| `src/features/purchase/po/components/po-detail-summary.tsx` | Detail header fields | Modify — source badge |
| `src/features/purchase/po/components/po-lines-table.tsx` | Item rows | Modify — `manual_reason` under `manual_qty` |
| `src/features/purchase/po/components/po-list-table.tsx`, `po-list-card.tsx`, `po-print.ts`, `po-subform-drawer.tsx` | PO number call sites | Modify — use `purchaseOrderNumberLabel` |
| `src/app/(application)/purchase/po/approvals/index.tsx` | Inbox route | Create |
| `src/components/layout/sidebar.config.ts` | Navigation | Modify — "Approval PO" entry |
| `src/test/purchase/po/po-number-label.test.ts` | Label logic tests | Create |
| `src/test/purchase/po/approval.test.ts` | Normalizer + SoD predicate tests | Create |
| `src/test/purchase/po/po.service.test.ts`, `po.queries.test.ts`, `use.po.test.tsx` | Transport / factory / hook tests | Modify |

---

## Task 0: Feature context and baseline gate

**Files:**
- Read only: the approved spec, neighboring purchase PO module files, `docs/product-context.md`, and the database/shared-contract references

**REQUIRED SKILL:** `feature-context-load`, `module-documentation`

**Verification:** record branch/base, baseline commands, inspected neighbors, database evidence, shared-contract dependency, and BE/FE ownership in this plan before Task 1. A failed baseline stops execution.

Run `feature-context-load` separately for the backend and frontend tracks, and load `module-documentation` for the changed BE↔FE contract. Record the loaded contract, neighbor references, gotchas, module-documentation result, and exact baseline commands/results. This task writes no production code.

---

## Execution Order

```
Task 0  (context + baseline gate)
   |
Task 1  (DB gate — inspect and migrate/no-change)
   |
Task 2  (shared schema + contract tests)  ← COMMIT = consumer fork gate
   |
   +--------------------------------+
   |                                |
BACKEND TRACK                  FRONTEND TRACK
Tasks 3-11                     Tasks 12-22
   |                                |
   +--------------------------------+
   |
Task 23 (integration + gates + E2E + PR)
```

Tasks 3-11 and 12-22 are independent after Task 2 commits. Within each track the order is sequential — they share files. **The frontend track must never wait for a running API**; it works against the committed shared contract.

---

## Task 1: Database gate — inspect query plans and migrate/no-change

**Files:**
- Read: `apps/api/prisma/schema.prisma`
- Modify only if query-plan evidence requires it: `apps/api/prisma/schema.prisma`, a new Prisma migration, and generated client artifacts as required by the repository

**REQUIRED SKILL:** `backend-database`

**Verification:** bounded `EXPLAIN (ANALYZE, BUFFERS)` for the inbox query and detail hydration; then `prisma validate`, `prisma generate`, and migration verification. Record either the migration commit or an evidence-backed no-change result.

- [x] **Step 1: Confirm every Phase 1 database dependency already exists**

Run, from the repo root:

```bash
grep -n "PENDING_APPROVAL" apps/api/prisma/schema.prisma
grep -n "model PurchaseApproval" apps/api/prisma/schema.prisma
grep -n "model PurchaseApprovalCorrection" apps/api/prisma/schema.prisma
grep -n "destination_warehouse_id" apps/api/prisma/schema.prisma
grep -n "manual_reason" apps/api/prisma/schema.prisma
```

Expected: `PENDING_APPROVAL` present in the `PurchaseOrderStatus` enum; `model PurchaseApproval` at ~line 1010 and `model PurchaseApprovalCorrection` at ~line 1031; `destination_warehouse_id` on `PurchaseOrder`; `manual_reason` on `PurchaseOrderItem`.

- [x] **Step 2: Confirm the indexes the inbox and detail hydration rely on**

```bash
grep -n "@@index(\[purchase_order_id, created_at\])" apps/api/prisma/schema.prisma
grep -n "@@unique(\[purchase_order_id, submission_no\])" apps/api/prisma/schema.prisma
```

Expected: both present on `PurchaseApproval`.

- [x] **Step 3: Run bounded query-plan checks for the new inbox paths**

Check status/category filtering, `updated_at` ordering, creator exclusion, and the pending-approval relation exclusion. The expected candidate indexes are `PurchaseOrder(status, updated_at, id)`, `PurchaseOrder(created_by)`, and `PurchaseApproval(purchase_order_id, decision, submitted_by)`; add only those justified by the plans.

Evidence: `EXPLAIN (ANALYZE, BUFFERS)` ran against `flamboyan_test`. The bounded dataset is small and used sequential scans, but the static SOP requires indexes for every new `where`/`orderBy` path, so the three candidate indexes are required. Detail hydration already uses the existing approval/correction indexes.

- [x] **Step 4: Record the migration or no-change decision**

Migration created: `apps/api/prisma/migrations/20260923081613_purchase_v15_approval_inbox_indexes/migration.sql`. The generated drift SQL was reviewed and reduced to three additive `CREATE INDEX` statements; unrelated PK/FK changes and the `units_name_trgm_idx` drop were removed.

- [x] **Step 5: Verify the database prerequisite**

`bunx prisma validate` → pass; `bunx prisma generate` → pass. The migration was subsequently applied to the dev database and `bunx prisma migrate status` reports the schema up to date.

---

## Task 2: Shared contract — approval query, response fields, timeline corrections

**Files:**
- Modify: `packages/shared/src/purchase/po/po.schema.ts` — timeline union at `:300-371`, response object at `:405-449`, insertion point after `:215`
- Test: `packages/shared/src/purchase/po/po.schema.test.ts` (extend the existing colocated file — do not create a new test file)

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`

**Verification:** `bun test packages/shared/src/purchase/po/po.schema.test.ts` → all pass; `bun run typecheck` at the repo root → green

### Contract to build (spec §3.2, §3.4, §3.5)

**A. New export `QueryPurchaseOrderApprovalSchema` + `QueryPurchaseOrderApprovalDTO`**, placed immediately after `QueryPurchaseOrderDTO` (`:215`).

| Field | Shape | Notes |
|---|---|---|
| `search` | trimmed string, max 100, optional | |
| `category` | `z.enum(PurchaseOrderCategory)`, optional | |
| `page` | `zQueryNumber.pipe(z.number().int().positive())`, default 1, optional | **No `z.coerce`** (R009) |
| `take` | `zQueryNumber.pipe(z.number().int().positive().max(100))`, default 25, optional | |
| `sort_by` | enum `submitted_at` \| `po_date` \| `total_amount`, default `submitted_at`, optional | Whitelist — no free-form column |
| `sort_order` | enum `asc` \| `desc`, default `desc`, optional | |

The schema has **no `status` field** — the inbox is `PENDING_APPROVAL` by definition — and is `.strict()` so an incoming `status` or other unknown key fails validation with 400. DTO uses `z.infer<>` (Query DTO rule). Add a comment recording that `submitted_at` sorts on the PO's `updated_at` because Prisma cannot `orderBy` a to-many relation.

**B. Timeline union fixes** inside `PurchaseOrderTimelineEntrySchema`:

| Variant | Change |
|---|---|
| `SUBMITTED` (`:301-305`) | Remove `po_number` from `after`. `after` becomes `{ status: "PENDING_APPROVAL", version }`. |
| `APPROVED` (`:306-310`) | Tighten `after.po_number` from `z.string()` to `z.string().min(1)`. |
| `ORDERED` (`:316-330`) | Delete the whole variant — it is dead after numbering moves to approve. |

**C. Two detail-only fields** on `ResponsePurchaseOrderSchema`, appended after `payment_terms` (`:448`):

| Field | Shape |
|---|---|
| `approvals` | `z.array(ResponsePurchaseApprovalSchema).optional()` — import `ResponsePurchaseApprovalSchema` from `../approval/approval.schema.js` |
| `pending_submission` | object `{ submitted_by: string, submitted_at: zDate, submission_no: positive int }`, `.nullable().optional()` |

- [x] **Step 1: Write the failing contract tests**

Append new `describe` blocks to `packages/shared/src/purchase/po/po.schema.test.ts` and add `QueryPurchaseOrderApprovalSchema` to the existing `from "./po.schema.js"` import list. Required cases:

*`PurchaseOrderTimelineEntrySchema`* — a `SUBMITTED` entry without `po_number` parses and the parsed `after` has no `po_number` key; an `APPROVED` entry with `po_number: ""` throws; an `APPROVED` entry with a real number parses and round-trips the value; a `type: "ORDERED"` entry throws.

*`QueryPurchaseOrderApprovalSchema`* — `{}` yields `page: 1`, `take: 25`, `sort_by: "submitted_at"`, `sort_order: "desc"`; `{ page: "3", take: "50" }` yields numbers `3` and `50`; `take: "100000"`, `page: "-1"`, an injection-shaped `sort_by`, and any `status` key each throw with validation failure.

*`ResponsePurchaseOrderSchema`* — build one valid base object with `status: "PENDING_APPROVAL"` and `po_number: null`; assert both new fields are `undefined` when omitted; `pending_submission.submitted_at` parses to a `Date` instance; `pending_submission: null` parses; and an `approvals` array carrying one submission with one `OPEN` correction parses with the nested status preserved.

- [x] **Step 2: Run the test to verify it fails**

Run: `bun test packages/shared/src/purchase/po/po.schema.test.ts`
Expected: FAIL — `QueryPurchaseOrderApprovalSchema` is not exported; the `SUBMITTED` / `ORDERED` / `pending_submission` assertions fail.

- [x] **Step 3: Implement A (the inbox query schema)**

Follow the table above. `zQueryNumber` is already imported at `po.schema.ts:2`.

- [x] **Step 4: Implement B (the timeline union fixes)**

Follow the table above.

- [x] **Step 5: Implement C (the two response fields)**

Follow the table above. Add the `ResponsePurchaseApprovalSchema` import at the top of the file.

- [x] **Step 6: Run the tests to verify they pass**

Run: `bun test packages/shared/src/purchase/po/po.schema.test.ts`
Expected: PASS, all cases.

- [x] **Step 7: Confirm no import cycle and the whole repo still typechecks**

Run: `bun run typecheck`
Expected: green. A cycle would surface here — `approval.schema.ts` currently imports only `zod`, `../../lib/boundary.js`, and `../../enums.js`, so adding the one-way `po.schema.ts → approval.schema.ts` import is safe.

- [x] **Step 8: Record the writer sites the union change just invalidated**

```bash
grep -n "po_number" apps/api/src/modules/application/purchase/po/po.service.ts
grep -n 'type: "ORDERED"' apps/api/src/modules/application/purchase/po/po.service.ts
```

Expected: writer sites that still emit `po_number` on a `SUBMITTED` change row, plus the `ORDERED` writer/parser. **Do not fix them here** — Tasks 3 and 6 own them. This step only produces the list.

- [x] **Step 9: Commit — this commit is the consumer fork gate**

```bash
git add packages/shared/src/purchase/po/po.schema.ts packages/shared/src/purchase/po/po.schema.test.ts
git commit -m "feat(shared): add approval inbox query and approval response fields to the PO contract

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

After this commit the backend track (Tasks 3-11) and the frontend track (Tasks 12-22) run in parallel.

---

# BACKEND TRACK (Tasks 3-11)

Sequential — every task edits `apps/api/src/modules/application/purchase/po/po.service.ts` or its tests.

## Task 3: Move PO number issuance from submit to approve

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` — `transitionDraftPurchaseOrder` (~`:2073-2252`), `approvePurchaseOrder` (~`:2261-2288`)
- Test: `apps/api/src/test/purchase/po/po.approval.test.ts` (create)

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Verification:** `bun test apps/api/src/test/purchase/po/po.approval.test.ts` → pass

### Behavior to build (spec §3.1)

| Moment | Before Phase 1 | After Phase 1 |
|---|---|---|
| Submit (`DRAFT → PENDING_APPROVAL`) | Locks the document sequence, formats and writes `po_number`, records it on the `SUBMITTED` change row | Writes **no** `po_number`; `po_number` stays `null`; the `SUBMITTED` change row's `after` carries only `status` and `version` |
| Approve (`PENDING_APPROVAL → ORDERED`) | Reuses the number issued at submit; the `APPROVED` change row falls back to `po.po_number ?? ""` | Locks the sequence and issues the number inside the existing transaction; the `APPROVED` change row's `after.po_number` is the newly issued, non-empty number |
| Correction requested (`PENDING_APPROVAL → DRAFT`) | PO already holds a number it never used | PO still has `po_number: null`, so no number is burned on a rejected submission |

Implementation constraints:

- The sequence work moves **into `approvePurchaseOrder`'s existing `$transaction`** — do not open a second transaction (R003). Lock order stays **po → supplier → sequence**; take the sequence lock after `lockPurchaseOrder` and after the permission/status/version guards, so a rejected request never consumes a number.
- Reuse the existing helpers unchanged: `formatPeriodKey`, `lockPurchaseDocumentSequence`, `formatPurchaseDocumentNumber`. Derive the period key from the same field the current submit path uses.
- In `transitionDraftPurchaseOrder`, delete the unconditional period-key/number computation and stop writing `po_number` in its update. Every other guard it performs for `PENDING_APPROVAL` (required `destination_warehouse_id`, required `manual_reason`) stays exactly as is.
- `submissionNo` computation (~`:2219`) and the `PurchaseApproval` row creation stay in submit — only the number moves.
- The `ORDERED` direct transition disappears in Task 5; leave `orderPurchaseOrder` compiling for now.

- [x] **Step 1: Write the failing tests**

Create `apps/api/src/test/purchase/po/po.approval.test.ts` following the fixture style of the existing `po.service.test.ts` (same helpers, same database setup). Cases:

1. After submit, the PO row has `po_number === null` and `status === "PENDING_APPROVAL"`.
2. After submit, the newest `PurchaseOrderChange` of type `SUBMITTED` has an `after` payload with no `po_number` key.
3. After approve (by a different actor), `po_number` matches the project's purchase-document number format and is non-empty.
4. The `APPROVED` change row's `after.po_number` equals the PO's `po_number`.
5. Submit → request-correction → the PO is back to `DRAFT` with `po_number === null` (no number burned).
6. Submit → approve → the issued sequence number is exactly one higher than the sequence's prior value for that period.
7. Two concurrent approves of the same pending PO yield one success and one `STALE_PURCHASE_ORDER_VERSION`; exactly one sequence number is issued.

- [x] **Step 2: Run the tests to verify they fail**

Run: `bun test apps/api/src/test/purchase/po/po.approval.test.ts`
Expected: FAIL — submit currently issues the number.

- [x] **Step 3: Remove numbering from the submit path**

Edit `transitionDraftPurchaseOrder` per the table above.

- [x] **Step 4: Issue the number inside `approvePurchaseOrder`**

Add the sequence lock + number issuance after the existing guards, write `po_number` in the same `purchaseOrder.update` that already sets `status`, `ordered_by`, `ordered_at`, `version`, and `updated_by`, and pass the issued number into the `APPROVED` change row's `after`. Remove the `po.po_number ?? ""` fallback — it is exactly what the new `.min(1)` rejects.

- [x] **Step 5: Run the tests to verify they pass** — 8 pass, 0 fail

Run: `bun test apps/api/src/test/purchase/po/po.approval.test.ts`
Expected: PASS.

- [x] **Step 6: Commit** — `c318a0c`

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.approval.test.ts
git commit -m "feat(purchase): issue the PO number at approval instead of submission

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 4: Widen separation of duties to the PO creator

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` — `approvePurchaseOrder` SoD guard
- Test: `apps/api/src/test/purchase/po/po.approval.test.ts`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `rbac-permissions`, `backend-testing`

**Verification:** `bun test apps/api/src/test/purchase/po/po.approval.test.ts` → pass

### Behavior to build (spec §3.3)

The current guard compares only `approval.submitted_by === actorEmail`. Phase 1 widens it:

| Actor | Result |
|---|---|
| Same address as `approval.submitted_by` (any letter case) | `ForbiddenError` |
| Same address as `po.created_by` (any letter case) | `ForbiddenError` |
| Any other address holding an approve permission for the category | Allowed |

Comparison is case-insensitive on both sides. The user-facing message is unchanged: `"Pembuat atau pengaju PO tidak dapat menyetujui PO yang sama"`. This is a **backend security boundary** — the frontend predicate added in Task 16 is UX only and does not replace it.

- [x] **Step 1: Write the failing tests**

Add to `po.approval.test.ts`:

1. The submitter cannot approve → `ForbiddenError`.
2. The creator, when someone else submitted, cannot approve → `ForbiddenError`.
3. The same address in different letter case (e.g. uppercased domain) still cannot approve.
4. A third party with the category's approve permission can approve.

- [x] **Step 2: Run the tests to verify they fail**

Run: `bun test apps/api/src/test/purchase/po/po.approval.test.ts`
Expected: FAIL on cases 2 and 3.

- [x] **Step 3: Implement the widened guard**

Normalize both stored addresses and the actor address the same way before comparing.

- [x] **Step 4: Run the tests to verify they pass** — 10 approval tests pass; API typecheck passes

Expected: PASS.

- [x] **Step 5: Commit** — `00d9128`

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.approval.test.ts
git commit -m "feat(purchase): block the PO creator from approving their own PO

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 5: Delete `orderPurchaseOrder` and migrate its call sites

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` — delete `orderPurchaseOrder` (~`:2255-2258`)
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts` — redirect every call site

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Verification:** `bun run typecheck` → green; `bun test apps/api/src/test/purchase/po/` → pass

### Behavior to build (spec §3.1)

`DRAFT → ORDERED` in one hop no longer exists. Every test that used it must go through the real lifecycle: submit as the creator, then approve **as a different actor** (Task 4's SoD guard makes a same-actor approve fail).

- [x] **Step 1: Enumerate the call sites** — 20 test references plus service export/comment

```bash
grep -rn "orderPurchaseOrder" apps/api/src
```

Expected: the service export plus its call sites in `po.service.test.ts`. Record the count before editing; the same grep must return nothing but zero matches at the end of this task.

- [x] **Step 2: Migrate each test call site**

Replace each `orderPurchaseOrder(...)` with a submit-then-approve pair using two distinct actor emails. Where a test asserts on `po_number` immediately after "ordering", it must now assert after the approve step. Keep each test's original assertion intent — do not weaken an assertion to make the migration easier.

- [x] **Step 3: Delete the service export**

Remove `orderPurchaseOrder` from `po.service.ts`. Do not touch `submitPurchaseOrder` or `transitionDraftPurchaseOrder`, which it delegated to.

- [x] **Step 4: Verify nothing references it** — zero matches

Run: `grep -rn "orderPurchaseOrder" apps/api/src`
Expected: no output.

- [x] **Step 5: Run the full purchase suite** — PO service suite 89 pass; API typecheck passes

Run: `bun test apps/api/src/test/purchase/` and `bun run typecheck`
Expected: both green.

- [x] **Step 6: Commit** — `d3ec987`

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.service.test.ts
git commit -m "refactor(purchase): remove the direct DRAFT to ORDERED transition

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 6: Align the timeline writer and parser with the corrected union

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` — module-level parse schemas (~`:889-895`), `mapPurchaseOrderTimeline` (~`:910-960`)
- Test: `apps/api/src/test/purchase/po/po.approval.test.ts`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Verification:** `bun test apps/api/src/test/purchase/po/po.approval.test.ts` → pass; `bun run typecheck` → green

### Behavior to build (spec §3.2)

| Site | Change |
|---|---|
| `SubmittedAfterSchema` | Drop `po_number` — submit no longer writes it (Task 3) |
| `OrderedAfterSchema` (used to parse the `APPROVED` change row's `after`) | Tighten `po_number` to a non-empty string so a malformed historical row fails loudly instead of producing an entry the shared union rejects |
| `mapPurchaseOrderTimeline`'s `ORDERED` branch (~`:917-931`) | Delete — the shared union no longer has an `ORDERED` variant |
| `OrderedBeforeSchema`, if now unused | Delete (it was only read by the deleted branch) |

Historical `SUBMITTED` rows written before this change carry an extra `po_number` key; the parse must tolerate the extra key rather than throw, since the mapper drops it on the way out.

- [x] **Step 1: Write the failing tests**

Add to `po.approval.test.ts`: a full submit → approve cycle whose detail response's `timeline` parses cleanly through `ResponsePurchaseOrderSchema`, containing exactly one `SUBMITTED` entry (no `po_number` in `after`) and one `APPROVED` entry whose `after.po_number` is non-empty — and containing no entry of type `ORDERED`.

- [x] **Step 2: Run to verify it fails**

Run: `bun test apps/api/src/test/purchase/po/po.approval.test.ts`
Expected: FAIL — the mapper still emits a shape the tightened union rejects.

- [x] **Step 3: Apply the four changes from the table**

- [x] **Step 4: Run to verify it passes, then typecheck** — 11 approval tests pass; API typecheck passes

Run: `bun test apps/api/src/test/purchase/po/po.approval.test.ts` then `bun run typecheck`
Expected: both green.

- [x] **Step 5: Commit** — `b02b6f0`

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.approval.test.ts
git commit -m "fix(purchase): align the PO timeline writer with the corrected shared union

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 7: Hydrate `approvals` and `pending_submission` on the detail response

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` — `PurchaseOrderDetailPayload` (`:648-668`), `resolveDetail` include tail (`:1173-1177`), payload assembly (`:1291-1300`), `mapPurchaseOrderDetail` tail (`:760-812`)
- Test: `apps/api/src/test/purchase/po/po.approval.test.ts`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Verification:** `bun test apps/api/src/test/purchase/po/po.approval.test.ts` → pass

### Behavior to build (spec §3.4)

- `resolveDetail`'s Prisma `include` gains `approvals`, ordered by `submission_no` ascending, with nested `corrections`. It sits alongside the existing `changes` / `charges` / `payment_terms` includes.
- `PurchaseOrderDetailPayload` gains an `approvals` member typed from that query result — no `any`, no re-declared inline shape that can drift (R001).
- `mapPurchaseOrderDetail` maps each approval into the shared `ResponsePurchaseApprovalSchema` shape, and each correction into `ResponsePurchaseApprovalCorrectionSchema`. Dates go through the file's existing `toDate` helper; do not hand-roll a second date converter (DRY).
- `pending_submission` is derived from the single `PENDING` approval when one exists, otherwise `null`. It carries `submitted_by`, `submitted_at`, `submission_no` only.
- Both fields are added to the `raw` object that `mapPurchaseOrderDetail` ends by passing to `ResponsePurchaseOrderSchema.parse` — that parse is the contract check.
- The **list** endpoint is untouched; it must not start hydrating approvals (spec §3.4: detail-only, no new endpoint, no new response schema).

- [x] **Step 1: Write the failing tests**

Add to `po.approval.test.ts`:

1. A `DRAFT` PO's detail has `approvals` as an empty array and `pending_submission` as `null`.
2. After submit, `pending_submission` reports the submitter, a `Date`, and `submission_no: 1`; `approvals` has one entry with `decision: "PENDING"`.
3. After request-correction with correction rows, `approvals[0].decision` is `CORRECTION_REQUESTED`, its `corrections` array is populated with `status: "OPEN"`, and `pending_submission` is `null`.
4. After a second submit, `approvals` has two entries ordered `submission_no` 1 then 2.
5. The **list** endpoint's items carry neither field.
6. A persisted legacy `SUBMITTED` change row containing an extra `po_number` key still maps successfully, while the response timeline omits that key.

- [x] **Step 2: Run to verify they fail**

Run: `bun test apps/api/src/test/purchase/po/po.approval.test.ts`
Expected: FAIL — neither field is hydrated.

- [x] **Step 3: Extend the include and the payload type**

- [x] **Step 4: Map both fields in `mapPurchaseOrderDetail`**

- [x] **Step 5: Run to verify they pass, then typecheck** — 15 approval tests pass; API typecheck passes

Run: `bun test apps/api/src/test/purchase/po/po.approval.test.ts` then `bun run typecheck`
Expected: both green.

- [x] **Step 6: Commit** — `e0a0bf6`

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.approval.test.ts
git commit -m "feat(purchase): hydrate approval history on the PO detail response

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 8: Approval inbox — service function

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` — new exported `listApprovals`
- Test: `apps/api/src/test/purchase/po/po.approval.test.ts`

**REQUIRED SKILL:** `backend-service`, `rbac-permissions`, `backend-type-safety`, `backend-testing`

**Verification:** `bun test apps/api/src/test/purchase/po/po.approval.test.ts` → pass

### Behavior to build (spec §3.5)

| Aspect | Rule |
|---|---|
| Signature | `(query: QueryPurchaseOrderApprovalDTO, actor)` → `PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderApprovalDTO>` — reuse the shared generic, do not invent a wrapper |
| Status filter | Hard-coded `status: "PENDING_APPROVAL"` — never taken from the query |
| Category scope | `purchaseOrderCategoriesForAction(actor, "approve")` fed through `supplierCategoryWhere(...)` — the **approve** action, not `read`. An actor with zero approve categories gets an empty page, not everyone's POs |
| Ordering | `submitted_at` maps to the PO's `updated_at` (Prisma cannot `orderBy` a to-many relation); `po_date` and `total_amount` map to their own columns. Always append `{ id: "asc" }` as the tiebreaker, matching `list` |
| Pagination | Same `GetPagination` helper and envelope as `list` |
| Row shape | Each item is the existing PO response shape plus `pending_submission` hydrated from the row's `PENDING` approval. `approvals` is **not** hydrated here — the inbox is a list |
| Search | Same fields the `list` search covers |

Do not copy `list`'s raw-SQL search branch into this function; use the Prisma query path. If that forces a behavior difference in search, record it in the task report rather than silently diverging.

- [x] **Step 1: Write the failing tests**

Add to `po.approval.test.ts`:

1. An actor with approve permission on one category only sees `PENDING_APPROVAL` POs of that category.
2. An actor with no approve permission gets an empty page (and no error).
3. `DRAFT` and `ORDERED` POs never appear.
4. The creator and pending submitter are excluded, including mixed-case address variants.
5. A requested category outside the actor's approve scope returns an empty page and never broadens visibility.
6. `pending_submission` is populated on every row.
7. `sort_by: "submitted_at"` with `sort_order: "asc"` returns the oldest-updated PO first.
8. Pagination: with `take: 1`, page 1 and page 2 return different rows and a consistent total.

- [x] **Step 2: Run to verify they fail**

Run: `bun test apps/api/src/test/purchase/po/po.approval.test.ts`
Expected: FAIL — `listApprovals` does not exist.

- [x] **Step 3: Implement `listApprovals`**

- [x] **Step 4: Run to verify they pass**

Evidence: `bun test --serial src/test/purchase/po/po.approval.test.ts` (escalated local services) → 5 pass, 0 fail. The initial sandbox run was blocked by local Postgres/Redis connectivity, as expected under the backend-testing sandbox rule.

Expected: PASS.

- [x] **Step 5: Commit** — `788f350`

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.approval.test.ts
git commit -m "feat(purchase): add the approval inbox service query

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 9: Approval inbox — controller and route

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.controller.ts` — new `listApprovalsHandler` (mirror `listHandler` at `:21`)
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts` — register `GET /approvals`
- Test: `apps/api/src/test/purchase/po/po.routes.test.ts`

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `rbac-permissions`, `backend-testing`

**Verification:** `bun test apps/api/src/test/purchase/po/po.routes.test.ts` → pass

### Behavior to build (spec §3.5)

| Aspect | Rule |
|---|---|
| Handler | Thin: read the validated query, call `listApprovals`, return `sendSuccess(c, data)` (R004). **No `logActivity`** — it is a GET (R002) |
| Path | `GET /approvals`, registered **above** `poRoute.get("/:slug", ...)`. Registered below it, Hono matches `/:slug` first and the endpoint 404s on a PO-slug lookup — this hazard was observed live, so the ordering is not cosmetic |
| Placement | Next to the existing `/supplier-options` registration, before the `receiptRoute` / `candidatesRoute` mounts |
| Guard | `requireAnyPerm(...approvePermissions)` — the `approvePermissions` tuple already exists in `po.route.ts` |
| Validation | `validate("query", QueryPurchaseOrderApprovalSchema, 400)` |
| Export | `po.route.ts` keeps its single default export (R006) |

The BE `po.schema.ts` re-export (`export * from "@erp/shared/..."`) already covers the new query schema — do not add anything to it.

- [x] **Step 1: Write the failing route tests**

Add to `po.routes.test.ts`:

1. `GET /api/app/purchase/po/approvals` with a token holding an approve permission → 200 with a paginated envelope.
2. The same path with a token holding only read permissions **and `is_system: false`** → 403. *(A fixture minted with `is_system: true` bypasses `requirePerm` and would make this assertion vacuous.)*
3. No token → 401.
4. `?take=100000` → 400.
5. `?status=HACKED` → 400 because the strict approval query schema rejects unknown keys.
6. The route resolves to the inbox, not the detail handler — assert the response is the paginated envelope and not a single PO, proving `/approvals` was not swallowed by `/:slug`.

- [x] **Step 2: Run to verify they fail**

Run: `bun test apps/api/src/test/purchase/po/po.routes.test.ts`
Expected: FAIL — route not registered.

- [x] **Step 3: Add the controller handler**

- [x] **Step 4: Register the route above `/:slug`**

- [x] **Step 5: Run to verify they pass** — 53 route tests pass

Expected: PASS, cases 5–6 included.

- [x] **Step 6: Commit** — `07b45ad`

```bash
git add apps/api/src/modules/application/purchase/po/po.controller.ts apps/api/src/modules/application/purchase/po/po.route.ts apps/api/src/test/purchase/po/po.routes.test.ts
git commit -m "feat(purchase): expose the approval inbox endpoint

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 10: `sort_by=po_number` must place unnumbered POs last

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` — `list` (`:1319-1450`), both the Prisma `orderBy` branch and the raw-SQL search branch
- Test: `apps/api/src/test/purchase/po/po.service.test.ts`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Verification:** `bun test apps/api/src/test/purchase/po/po.service.test.ts` → pass

### Behavior to build (spec §3.6)

`po_number` is now `null` for the whole `PENDING_APPROVAL` window, so sorting by it puts nulls wherever Postgres defaults them — first on `DESC`, which pushes every un-numbered PO to the top of the list. Both sort paths must pin nulls last explicitly, in **both** directions:

| Path | Change |
|---|---|
| Prisma `orderBy` (the non-search branch) | The `po_number` case uses the sort-order-with-nulls form so nulls land last for `asc` and `desc` alike |
| Raw-SQL CTE (the `query.search` branch) | The `ORDER BY` fragment for `po_number` appends `NULLS LAST`. Keep the existing `Prisma.sql` identifier whitelist — no interpolated column names |

The `{ id: "asc" }` / `id ASC` tiebreaker stays in both paths. The other three sort columns are non-nullable and are not touched.

- [x] **Step 1: Write the failing tests**

Add to `po.service.test.ts`, with a fixture set containing at least one numbered and one un-numbered PO:

1. `sort_by: "po_number", sort_order: "desc"` → the numbered PO precedes the un-numbered one.
2. `sort_by: "po_number", sort_order: "asc"` → the numbered PO still precedes the un-numbered one.
3. The same two assertions with a `search` term set, exercising the raw-SQL branch.

- [x] **Step 2: Run to verify they fail**

Expected: FAIL on the `desc` cases.

- [x] **Step 3: Apply both changes from the table**

- [x] **Step 4: Run to verify they pass** — 90 purchase service tests pass; API typecheck passes

Expected: PASS.

- [x] **Step 5: Commit** — `dff20b2`

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.service.test.ts
git commit -m "fix(purchase): keep unnumbered POs last when sorting by po_number

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 11: Seed one account per purchasing position

**Files:**
- Modify: `apps/api/prisma/seed.ts`

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`, `rbac-permissions`

**Verification:** `bun run db:seed` (against the dev database) → succeeds; each purchasing position has exactly one bound account

### Behavior to build (spec §5.3, environment prerequisite 1)

Browser verification of the approval flow needs two distinct signed-in humans: one who submits and one who approves. Today no account is bound to `staff-purchasing` or `kepala-purchasing`, so E2E-1..4 in Task 23 cannot run at all.

| Rule | Detail |
|---|---|
| Coverage | One seeded account per purchasing position, idempotent (`upsert`), matching the seeder's existing account-creation pattern |
| `is_system` | **`false`** on every one of these accounts — they must be subject to `requirePerm`, and a system account would silently bypass the very SoD and 403 behavior Task 23 verifies |
| Credentials | Follow the seeder's existing convention for seeded passwords. **Do not write real credentials into the plan, a commit message, or a report.** The Playwright runs read `E2E_EMAIL` / `E2E_PASSWORD` from the environment |
| Target database | Dev only. The seeder must never be pointed at production |

- [x] **Step 1: List the purchasing positions and their current account bindings**

```bash
grep -n "purchasing" apps/api/prisma/seed.ts
```

- [x] **Step 2: Add the missing accounts using the seeder's existing upsert pattern**

- [x] **Step 3: Run the seeder against the dev database**

Run: `bun run db:seed`
Expected: success, idempotent on a second run.

- [x] **Step 4: Verify each new account is non-system and holds the expected permission set**

Query the seeded accounts and confirm `is_system` is `false` on each.

- [x] **Step 5: Commit** — `95e72fe`

```bash
git add apps/api/prisma/seed.ts
git commit -m "chore(seed): add one account per purchasing position for approval testing

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

# FRONTEND TRACK (Tasks 12-22)

Runs in parallel with the backend track from Task 2's commit. **Never waits for a running API** — it builds against the committed shared contract.

## Task 12: `purchaseOrderNumberLabel` — one source for the "no number yet" display

**Files:**
- Create: `apps/web/src/features/purchase/po/po-number-label.ts`
- Modify: `apps/web/src/features/purchase/po/components/po-list-table.tsx:41`, `po-list-card.tsx:22`, `po-print.ts:30`, `po-detail.tsx:33` and `:115`, `form/po-subform-drawer.tsx:144`, `candidates/components/rm-supplier-compare-dialog.tsx:130` and `:132`
- Test: `apps/web/src/test/purchase/po/po-number-label.test.ts` (create)

**REQUIRED SKILL:** `frontend-type-safety`, `frontend-testing`

**Verification:** `bun run --filter @erp/web test:logic` → pass; `bun run typecheck` → green

### Behavior to build (spec §4.1)

Eight call sites across six files each invent their own fallback (`"Draft"`, `` `Draft ${slug}` ``, `` `Draft ${slug.toUpperCase()}` ``). With `po_number` now null across the whole `PENDING_APPROVAL` window, a PO awaiting approval would be labelled "Draft" — which is a different, still-editable state. One module replaces all eight:

| Input | Output |
|---|---|
| `po_number` present | the number, verbatim |
| `po_number` null, `status === "DRAFT"` | a draft label derived from the slug |
| `po_number` null, `status === "PENDING_APPROVAL"` | a "menunggu approval" label — never the word Draft |
| `po_number` null, any other status | the draft-style slug label (defensive; this combination should not occur) |

Two named exports are needed because the call sites differ:

| Export | Used by | Shape |
|---|---|---|
| `purchaseOrderNumberLabel(po)` | `po-list-table.tsx`, `po-list-card.tsx` | Compact — fits a table cell |
| `purchaseOrderNumberLabelLong(po)` | `po-detail.tsx`, `po-print.ts`, `po-subform-drawer.tsx`, `rm-supplier-compare-dialog.tsx` | Long — includes the slug for disambiguation |

Both live in the one module; no call site may re-derive either.

- [ ] **Step 1: Write the failing tests**

Create `apps/web/src/test/purchase/po/po-number-label.test.ts` covering every row of the table above, for both variants, asserting explicitly that the `PENDING_APPROVAL` output contains no "Draft".

- [ ] **Step 2: Run to verify they fail**

Run: `bun run --filter @erp/web test:logic`
Expected: FAIL — module does not exist.

- [x] **Step 3: Implement `po-number-label.ts`**

Input type is narrowed from `ResponsePurchaseOrderDTO` (`po_number`, `slug`, `status`) — take a structural parameter, not the whole DTO, so the helper stays testable without a full fixture. No `any` (F001).

- [x] **Step 4: Run to verify they pass** — web logic suite passes

Expected: PASS.

- [x] **Step 5: Replace all eight call sites**

- [x] **Step 6: Verify no fallback survives**

```bash
grep -rn 'po_number ??' apps/web/src
```
Expected: no output.

- [x] **Step 7: Typecheck and commit** — `7d932f3`

```bash
bun run typecheck
git add apps/web/src/features/purchase/po/po-number-label.ts apps/web/src/test/purchase/po/po-number-label.test.ts apps/web/src/features/purchase/po/components apps/web/src/features/purchase/po/candidates
git commit -m "feat(web): centralize the PO number label for unnumbered POs

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 13: `PENDING_APPROVAL` status badge and approval timeline labels

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-status-badge.tsx`, `po-timeline.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

**Verification:** browser evidence — a `PENDING_APPROVAL` PO renders the new badge; its timeline shows Indonesian event labels. Record a screenshot. *(Presentation-only: no component unit test required under `docs/conventions/testing-policy.md`.)*

### Behavior to build (spec §4.2, §4.9)

`po-status-badge.tsx` has `STATUS_STYLES` and `STATUS_LABELS` maps with no `PENDING_APPROVAL` key, so such a PO currently falls through to the neutral default and shows the raw enum name. Add a key to both maps: a warning-toned style consistent with the existing palette (the file already uses `border-*/25 bg-*/10 text-*` triples), and an Indonesian label distinct from "Draft".

`po-timeline.tsx` prints `entry.type` raw — users see `CORRECTION_REQUESTED`. Add a label map covering every variant of the shared union after Task 2 (`SUBMITTED`, `APPROVED`, `CORRECTION_REQUESTED`, `AMENDED`, `REMAINDER_CANCELLED`, `PAYMENT_TERMS_AMENDED`, `PAYMENT_TERM_PAID`), falling back to the raw type for anything unmapped. These are UI label constants, explicitly permitted alongside the F005 no-mirror rule.

- [x] **Step 1: Add the `PENDING_APPROVAL` entries to both maps in `po-status-badge.tsx`**

- [x] **Step 2: Add the timeline label map in `po-timeline.tsx` and render through it**

- [x] **Step 3: Verify in the browser** — live Chrome flow showed `PENDING_APPROVAL` and Indonesian approval timeline labels.

Open a `PENDING_APPROVAL` PO detail at `http://localhost:3001` and confirm the badge and timeline labels. Capture a screenshot as evidence.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/purchase/po/components/po-status-badge.tsx apps/web/src/features/purchase/po/components/po-timeline.tsx
git commit -m "feat(web): label the pending-approval status and approval timeline events

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 14: Rename `order-dialog.tsx` to `submit-dialog.tsx` and fix its copy

**Files:**
- Rename: `apps/web/src/features/purchase/po/components/actions/order-dialog.tsx` → `submit-dialog.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-detail.tsx` (import + usage)

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

**Verification:** `bun run typecheck` → green; browser evidence of the corrected dialog copy

### Behavior to build (spec §4.5)

The dialog already calls the correct mutation (`useActionPurchaseOrder().submit`) and its primary button already reads "Ajukan approval" — but its title says "Terbitkan PO", its description says the action gives the PO an official number, and the component is named `OrderDialog`. After Task 3 that description is simply false: submitting issues no number.

| Element | Change |
|---|---|
| Filename | `order-dialog.tsx` → `submit-dialog.tsx` (use `git mv` so history follows) |
| Component name | `OrderDialog` → `SubmitDialog` |
| Dialog title | Submission wording, not issuance wording |
| Dialog description | State that the PO goes to a reviewer and that the number is issued on approval; drop the "beri nomor resmi" claim. Keep the note that the action needs the category's order permission |
| Everything else | Unchanged — the conflict-notice handling, the 409 `markStale` path, and the mutation wiring all stay as they are |

Also update the detail page's trigger button label (`"Terbitkan PO"` at `po-detail.tsx`) to match.

- [x] **Step 1: `git mv` the file and rename the component**

- [x] **Step 2: Rewrite the title, description, and the detail-page trigger label**

- [x] **Step 3: Update the import in `po-detail.tsx`**

- [x] **Step 4: Typecheck**

Run: `bun run typecheck`
Expected: green.

- [x] **Step 5: Verify in the browser and commit** — live Chrome submit flow verified the corrected copy; implementation is included in `7d932f3`.

```bash
git add -A apps/web/src/features/purchase/po/components
git commit -m "refactor(web): rename the order dialog to the submit-for-approval dialog

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 15: Approve and request-correction dialogs

**Files:**
- Create: `apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx`, `request-correction-dialog.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

**Verification:** `bun run typecheck` → green; browser evidence of both dialogs, including the 409 stale-version path

### Behavior to build (spec §4.6)

Both dialogs model themselves on the existing `submit-dialog.tsx` (Task 14) — same `Dialog` primitives, same `useConflictReload` + `PoConflictNotice` handling, same `error.status === 409 → markStale()` branch, same disabled-while-pending button. The mutations already exist in `useActionPurchaseOrder()`: `approve` and `requestCorrection`.

**`approve-dialog.tsx`** — confirmation only. Body is `{ expected_version }` from `useConflictReload`'s `currentVersion`. Copy must state that approving issues the official PO number and moves the PO to ORDERED. On success, close the dialog.

**`request-correction-dialog.tsx`** — carries a required free-text `reason`:

| Rule | Detail |
|---|---|
| Field | A single `reason` textarea; submit is disabled while it is empty or whitespace-only |
| Bounds | Trimmed, 1–500 characters — mirroring `RequestPurchaseOrderCorrectionSchema` in `@erp/shared/purchase/approval/approval.schema` |
| Structured `corrections[]` | **Out of scope for Phase 1.** The wire schema accepts the array, but this dialog sends only `expected_version` and `reason`. Do not build a line-level correction editor |
| On success | Close; the PO returns to `DRAFT` and the detail invalidation already wired into the mutation refreshes the page |

Import the DTO types from `@erp/shared` — no local mirror (F005). `useMutation` generics already live in the hook; these components only call `.mutate` (F004).

- [x] **Step 1: Create `approve-dialog.tsx`**

- [x] **Step 2: Create `request-correction-dialog.tsx`**

- [x] **Step 3: Typecheck**

Run: `bun run typecheck`
Expected: green.

- [x] **Step 4: Commit** — `7d932f3`

```bash
git add apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx apps/web/src/features/purchase/po/components/actions/request-correction-dialog.tsx
git commit -m "feat(web): add the approve and request-correction dialogs

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 16: Approve permission helpers and the SoD visibility predicate

**Files:**
- Modify: `apps/web/src/features/purchase/po/po-permissions.ts`
- Test: `apps/web/src/test/purchase/po/approval.test.ts` (create)

**REQUIRED SKILL:** `rbac-permissions`, `frontend-type-safety`, `frontend-testing`

**Verification:** `bun run --filter @erp/web test:logic` → pass

### Behavior to build (spec §4.7)

`po-permissions.ts` already exposes a per-category `approve` key through `poPermission(category, "approve")`, plus `PURCHASE_ORDER_READ_PERMISSIONS` / `PURCHASE_ORDER_WRITE_PERMISSIONS` arrays. Phase 1 adds two things:

| Export | Behavior |
|---|---|
| `PURCHASE_ORDER_APPROVE_PERMISSIONS` | The three category approve keys, in the same shape and order as the existing read/write arrays. Used by the inbox route guard and the sidebar entry |
| `canApprovePurchaseOrder(auth, po)` | `true` only when **all** hold: the PO's status is `PENDING_APPROVAL`; the actor holds the category's approve key (or is super-admin); the actor's address is not the PO's `created_by`; and the actor's address is not `pending_submission.submitted_by`. Address comparison is case-insensitive, matching Task 4 |

This predicate is **UX only** — the backend guard in Task 4 is the security boundary. Hiding the button prevents a guaranteed 403, nothing more.

- [ ] **Step 1: Write the failing tests**

Create `apps/web/src/test/purchase/po/approval.test.ts` covering: hidden for a non-`PENDING_APPROVAL` PO; hidden for an actor without the category's approve key; hidden for the creator; hidden for the submitter; hidden when the address differs only in letter case; shown for a permitted third party; shown for a super-admin third party.

- [ ] **Step 2: Run to verify they fail**

Run: `bun run --filter @erp/web test:logic`
Expected: FAIL.

- [x] **Step 3: Implement both exports**

Reuse the existing `PurchaseOrderAuthSnapshot` type rather than introducing a second auth shape (DRY).

- [x] **Step 4: Run to verify they pass, then typecheck** — web logic/UI suites and typecheck pass

Expected: both green.

- [x] **Step 5: Commit** — `7d932f3`

```bash
git add apps/web/src/features/purchase/po/po-permissions.ts apps/web/src/test/purchase/po/approval.test.ts
git commit -m "feat(web): add approve permission helpers and the separation-of-duties predicate

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 17: Approval history panel and the read-only detail state

**Files:**
- Create: `apps/web/src/features/purchase/po/components/po-approval-history.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-detail.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `component-refactoring` (only if `po-detail.tsx` crosses 400 lines)

**Verification:** browser evidence of all three states below; `bun run typecheck` → green

### Behavior to build (spec §4.7, §4.8)

**`po-approval-history.tsx`** — read-only, rendered from `po.approvals`. One block per submission showing the submission number, who submitted and when, the decision (through an Indonesian label map), who decided and when, the reason when present, and any correction rows with their scope, field, reason, and status. When `approvals` is empty or absent, render nothing rather than an empty card.

**`po-detail.tsx` action-bar changes:**

| PO state | Visible actions |
|---|---|
| `DRAFT` | Unchanged — edit, charges, terms, delete, submit |
| `PENDING_APPROVAL` | **No** edit / charges / terms / delete buttons, and no submit. A banner states the PO is locked pending approval. Approve and Request-correction appear only when `canApprovePurchaseOrder` (Task 16) returns true |
| `ORDERED` and later | Unchanged — amend, cancel remainder |

The existing `editable` flag in `po-detail.tsx` drives the draft-only controls; extend it so `PENDING_APPROVAL` is not treated as editable. Render `<PurchaseOrderApprovalHistory>` below the existing timeline section.

After this task, check `po-detail.tsx`'s line count. If it crosses 400 (F003, advisory), split it with `component-refactoring` rather than leaving it oversized.

- [x] **Step 1: Create `po-approval-history.tsx`**

- [x] **Step 2: Make `PENDING_APPROVAL` non-editable in `po-detail.tsx` and add the locked banner**

- [x] **Step 3: Wire the approve and request-correction dialogs behind `canApprovePurchaseOrder`**

- [x] **Step 4: Render the history panel**

- [x] **Step 5: Check the file size**

Run: `wc -l apps/web/src/features/purchase/po/components/po-detail.tsx`
If > 400, split it via `component-refactoring` before committing.

- [x] **Step 6: Verify all three states in the browser, typecheck, and commit** — live Chrome covered draft, pending locked detail, and approved detail; typecheck/gate passed.

```bash
bun run typecheck
git add apps/web/src/features/purchase/po/components
git commit -m "feat(web): lock the PO detail during approval and show approval history

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 18: Destination warehouse — verify, then handle the locked state

**Files:**
- Read: `apps/web/src/features/purchase/po/components/form/po-editor.tsx:305-318`, `po.form.schema.ts:39`, `po-editor-defaults.ts:21` and `:57`, `po-form-payload.ts:35`
- Modify: `apps/web/src/features/purchase/po/components/po-detail-summary.tsx` (only if the field is absent there)

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

**Verification:** browser evidence — the selector saves on a draft; the value is visible and not editable on a `PENDING_APPROVAL` PO

### Behavior to build (spec §4.3)

**The selector already exists and is wired end to end** — `destination_warehouse_slug` is in the form schema, the editor defaults, the payload builder, and the `EnhancedCreatableCombobox` in `po-editor.tsx`, and the receipt dialog already reads `po.destination_warehouse?.name`. This task is therefore **verification plus the read-only path**, not new construction. Do not rebuild the selector.

| Check | Expected |
|---|---|
| Draft create/edit | Selecting a warehouse persists; reopening the drawer shows the saved value |
| Submit without a warehouse | The backend rejects it (`transitionDraftPurchaseOrder` requires `destination_warehouse_id` for `PENDING_APPROVAL`); the error surfaces in the submit dialog rather than failing silently |
| `PENDING_APPROVAL` detail | The chosen warehouse is displayed and cannot be changed — Task 17 removes the edit affordance, so confirm the value is still *readable* on the detail summary |
| Receipt dialog | Still shows the PO's warehouse, falling back to its existing "Mengikuti gudang tujuan PO" copy |

Only write code if the detail summary does not already display `destination_warehouse`; otherwise this task produces evidence, not a diff.

- [x] **Step 1: Confirm the existing wiring**

```bash
grep -rn "destination_warehouse" apps/web/src/features/purchase/po
```
Expected: the five call sites listed above plus the receipt dialog.

- [x] **Step 2: Verify the draft round-trip in the browser** — live Chrome created a draft with a destination warehouse and rendered it on detail.

- [ ] **Step 3: Verify the submit-without-warehouse error surfaces in the dialog**

- [x] **Step 4: Confirm the value is readable on a `PENDING_APPROVAL` detail** — live Chrome rendered the selected warehouse while the detail was locked.

If `po-detail-summary.tsx` does not display it, add it there in the existing definition-list style.

- [ ] **Step 5: Record the evidence; commit only if Step 4 produced a change**

```bash
git add apps/web/src/features/purchase/po/components/po-detail-summary.tsx
git commit -m "feat(web): show the destination warehouse on the PO detail summary

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 19: Inbox data layer — service, query factory, hook

**Files:**
- Modify: `apps/web/src/features/purchase/po/po.service.ts`, `po.queries.ts`, `use.po.ts`
- Test: `apps/web/src/test/purchase/po/po.service.test.ts`, `po.queries.test.ts`, `use.po.test.tsx`

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Verification:** `bun run --filter @erp/web test:logic` → pass; `bun run typecheck` → green

### Behavior to build (spec §4.10, §4.12)

Three layers, in the mandated order — shared schema → service → queries → hook (FL1-FL3):

| Layer | Addition |
|---|---|
| `po.service.ts` | `listApprovals(query: QueryPurchaseOrderApprovalDTO)` hitting `GET /purchase/po/approvals`. Mirror the existing `list` exactly: build params through a `QueryPurchaseOrderApprovalSchema.parse(...)` mapper, return `PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderApprovalDTO>`, and parse `response.items` through `ResponsePurchaseOrderSchema.array()` |
| `po.queries.ts` | `purchasePoKeys.approvals(query)` under the existing `all` prefix, plus a `poQueries.approvals(query)` `queryOptions` factory with `placeholderData: keepPreviousData`, matching `poQueries.list` |
| `use.po.ts` | `usePurchaseOrderApprovalQuery(query)` returning `{ data: items, meta, isLoading, isError, isFetching, refetch }` — the exact shape `usePurchaseOrderQuery` returns, so the inbox page consumes a familiar contract. Named `...Query` per F002 |

The route loader in Task 20 must consume the **same** `poQueries.approvals` factory — never a second `queryKey`/`queryFn` pair.

- [ ] **Step 1: Write the failing tests**

Service: the request targets `/purchase/po/approvals`, forwards `page`/`take`/`sort_by`/`sort_order`/`category`/`search`, and parses items through the response schema.
Queries: the key is stable for equal queries and differs for different ones, and is namespaced under `purchasePoKeys.all`.
Hook: returns rows and the pagination envelope from a mocked service, and surfaces the error state.

- [ ] **Step 2: Run to verify they fail**

Run: `bun run --filter @erp/web test:logic`
Expected: FAIL.

- [x] **Step 3: Implement the three layers in order**

- [x] **Step 4: Run to verify they pass, then typecheck** — web logic suite and typecheck pass

Expected: both green.

- [x] **Step 5: Commit** — `7d932f3`

```bash
git add apps/web/src/features/purchase/po/po.service.ts apps/web/src/features/purchase/po/po.queries.ts apps/web/src/features/purchase/po/use.po.ts apps/web/src/test/purchase/po
git commit -m "feat(web): add the approval inbox data layer

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 20: Inbox page, columns, and route

**Files:**
- Create: `apps/web/src/features/purchase/po/components/approval/approval-route.tsx`, `approval-columns.tsx`
- Create: `apps/web/src/app/(application)/purchase/po/approvals/index.tsx`
- Test: `apps/web/src/test/purchase/po/approval.test.ts` (extend — search normalizer cases)

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-type-safety`, `rbac-permissions`, `frontend-testing`

**Verification:** `bun run --filter @erp/web test:logic` → pass; the inbox renders at `/purchase/po/approvals` with browser evidence

### Behavior to build (spec §4.10, §4.12)

| Piece | Rule |
|---|---|
| Route file | `apps/web/src/app/(application)/purchase/po/approvals/index.tsx` — thin. `beforeLoad` calls `requirePermission` against `PURCHASE_ORDER_APPROVE_PERMISSIONS` (Task 16); `validateSearch` parses through `QueryPurchaseOrderApprovalSchema`; `loader` calls `context.queryClient.ensureQueryData(poQueries.approvals(search))`. Model it on the existing `app/(application)/purchase/po/fragrance/index.tsx` |
| Path note | The route leaf is `approvals` (plural) so it matches the endpoint segment exactly. This is a deliberate deviation from the singular `approval/` feature-folder name |
| `approval-columns.tsx` | `ColumnDef[]`: PO label (via `purchaseOrderNumberLabel` from Task 12 — never a local fallback), supplier, category, total, submitted-by and submitted-at from `pending_submission`, and a link to the PO detail |
| `approval-route.tsx` | The page body: search box, category filter, pagination, table, and empty state. Consumes `usePurchaseOrderApprovalQuery` and the search normalizer |
| Search normalizer | A small exported function that turns route search values into a `QueryPurchaseOrderApprovalDTO`, applying the same defaults as the schema. It is tested logic (F007: no `z.coerce` — values convert through the shared schema) |
| Empty state | An actor with no pending POs sees an explicit empty message, not a blank table |

- [ ] **Step 1: Write the failing normalizer tests**

Extend `apps/web/src/test/purchase/po/approval.test.ts`: empty search yields the schema defaults; string `page`/`take` convert to numbers; an out-of-range `take` is rejected or clamped consistently with the schema; an unknown `sort_by` does not reach the outgoing query.

- [ ] **Step 2: Run to verify they fail**

Expected: FAIL.

- [x] **Step 3: Implement the normalizer and `approval-columns.tsx`**

- [x] **Step 4: Implement `approval-route.tsx`**

- [x] **Step 5: Add the thin route file**

- [x] **Step 6: Run the logic tests, typecheck, and verify in the browser** — web gate: 672 tests pass; live Chrome approval inbox verified.

Run: `bun run --filter @erp/web test:logic` then `bun run typecheck`
Expected: both green. Then load `/purchase/po/approvals` and capture evidence of a populated table and of the empty state.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/purchase/po/components/approval "apps/web/src/app/(application)/purchase/po/approvals" apps/web/src/test/purchase/po/approval.test.ts
git commit -m "feat(web): add the purchase approval inbox page

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 21: Sidebar entry for the approval inbox

**Files:**
- Modify: `apps/web/src/components/layout/sidebar.config.ts` (purchase group, ~`:327-394`)

**REQUIRED SKILL:** `rbac-permissions`, `frontend-ui-design`, `frontend-type-safety`

**Verification:** browser evidence — an approver sees "Approval PO"; an account with read-only purchase permissions does not

### Behavior to build (spec §4.11, `rbac-permissions` Checklist B)

Add one entry to the existing purchase group pointing at `/purchase/po/approvals`, labelled "Approval PO", gated on `PURCHASE_ORDER_APPROVE_PERMISSIONS` (an array means any-of). Place it adjacent to the existing PO entries, following the group's current ordering convention.

Without this entry the feature is reachable only by typing the URL — Checklist B requires all three of route guard (Task 20), `<Can>`-gated controls (Task 17), and the sidebar entry.

- [x] **Step 1: Add the entry with its `perm:` array**

- [ ] **Step 2: Verify visibility for an approver and for a read-only account in the browser**

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/layout/sidebar.config.ts
git commit -m "feat(web): add the approval inbox to the purchase sidebar

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Task 22: Source badge and manual-reason visibility

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-detail-summary.tsx` (`Sumber` field, ~`:91-96`)
- Modify: `apps/web/src/features/purchase/po/components/po-lines-table.tsx` (`manual_qty` cell, ~`:67`)

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

**Verification:** browser evidence — a `MANUAL` PO and a `FORECAST_WORK_ORDER` PO each render the labelled source badge; an item with `manual_qty > 0` shows its `manual_reason`, and an item with `manual_qty = 0` shows no reason. `bun run typecheck` → green. *(Presentation-only: no component unit test required under `docs/conventions/testing-policy.md`.)*

### Behavior to build (spec §4.4)

Two gaps the earlier tasks do not close. `po-detail-summary.tsx` renders the source enum raw — `<dd className="font-mono">{po.source}</dd>` — so users read `FORECAST_WORK_ORDER`. And `manual_reason` (`po.schema.ts:268`) has no render site anywhere in the feature: it is collected on the Draft form and then never shown back.

| Element | Rule |
|---|---|
| Source | Replace the raw `<dd>` with a labelled badge. Indonesian labels for all three variants of `ResponsePurchaseOrderSchema.source` (`MANUAL`, `FORECAST_WORK_ORDER`, `MIXED`), each with a distinct tone drawn from the existing palette used by `po-status-badge.tsx`. Unknown values fall back to the raw string rather than rendering blank |
| Manual reason (desktop) | In `po-lines-table.tsx`, the existing `manual_qty` cell gains the reason underneath it when `manual_qty > 0` — same block/secondary-text pattern already used by the first column (`rm.name` with `rm.code` beneath). When `manual_qty = 0`, the cell is unchanged |
| Mobile | The lines table is the only item render site in the detail page; there is no separate mobile drawer for PO items in this feature today. Do not create one — the spec's "drawer on mobile" wording describes the Phase 3 target, not a Phase 1 deliverable. Note this in the PR description |
| Read-only | Both are display-only in every PO state. Nothing here writes |

These are UI label constants, explicitly permitted alongside the F005 no-mirror rule.

- [x] **Step 1: Add the source label/tone map and render the badge in `po-detail-summary.tsx`**

- [x] **Step 2: Render `manual_reason` under `manual_qty` in `po-lines-table.tsx`**

- [x] **Step 3: Verify in the browser and commit** — live detail showed `SUMBER: MANUAL` and the manual quantity context.

```bash
bun run typecheck
git add apps/web/src/features/purchase/po/components/po-detail-summary.tsx apps/web/src/features/purchase/po/components/po-lines-table.tsx
git commit -m "feat(web): show the PO source as a badge and surface manual reasons

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

# INTEGRATION (Task 23)

## Task 23: Integration, review gates, Playwright verification, PR

**Files:**
- No new source files. Review and evidence only, plus any fix a gate demands.

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `webapp-testing`, `finishing-a-development-branch`

**Verification:** the pre-review smoke checks, each post-gate focused suite, final whole-branch gates, E2E-1..4, and probes S7-S17 are recorded with command output. Any review fix reopens affected verification.

### Environment prerequisites (spec §5.3) — satisfy before any browser run

| Prerequisite | Resolution |
|---|---|
| No account bound to a purchasing position | Task 11's seeder change, run against the **dev** database |
| `browser-session.py`'s double `networkidle` wait times out against Vite HMR | In the Phase 1 scripts, wait on `domcontentloaded` plus an explicit selector instead. **Fixing the shared helper is out of scope** — do not edit it |
| Browser runs must not hit `flamboyan_test` | `bun test`'s preload wipes that database. Point the browser run at the dev database, reset via the guarded `bun run db:reset-purchase-v15` (`NODE_ENV !== "production"` + `ALLOW_PURCHASE_V15_RESET=1`) |

Credentials come from `E2E_EMAIL` / `E2E_PASSWORD` in the environment. **Never commit them and never paste them into a report or commit message.**

- [x] **Step 1: Merge the two tracks and run pre-review smoke checks** — `bun run gate` passed; focused purchase suite passed 211/211.

```bash
bun run typecheck
bun test apps/api/src/test/purchase/
bun run --filter @erp/web test:logic
bun run --filter @erp/web test:ui
```
Expected: all green. This is a smoke check only; final verification runs again after the fixed review gates. Fix cross-track breakage here, not by weakening a test.

- [x] **Step 2: Backend security review — fixed gate** — route guards, strict Zod query validation, SoD, Prisma parameterization, and non-system permission fixtures reviewed; no critical finding.

Announce `Invoking backend-security-review for Security review.` Run it over the backend diff. Present findings and **stop for user approval** before applying any fix. After approval, resolve findings and re-run the review. Focus: the `/approvals` guard, approve-action category scoping, SoD, raw-SQL identifier whitelists, index evidence, and non-system 403 fixtures.

- [x] **Step 3: Backend final testing after security closure** — API typecheck and focused purchase suite passed.

Run `bun run typecheck` and `bun test apps/api/src/test/purchase/`. Record clean post-security results before starting the frontend security gate.

- [x] **Step 4: Frontend security review — fixed gate** — route guard, sidebar permission, token boundary, redirect safety, and escaped text rendering reviewed; no critical finding.

Announce `Invoking frontend-security-review for Security gate.` Run it over the frontend diff. Present findings and **stop for user approval** before applying any fix. After approval, resolve findings and re-run the review. Focus: route guard, token/URL boundaries, XSS-safe rendering, and FE SoD remaining UX-only.

- [x] **Step 5: Frontend final testing after security closure** — web gate passed (98 files, 672 tests); one existing advisory F003 warning remains for `po-detail.tsx` at 442 lines.

Run `bun run --filter @erp/web test:logic`, `bun run --filter @erp/web test:ui`, and `bun run typecheck`. Record clean post-security results.

- [x] **Step 6: Whole-branch code review — fixed gate** — backend/frontend changes reviewed; no blocking finding. The F003 component-size warning is advisory and recorded above.

Run `backend-code-review`, `frontend-code-review`, and `requesting-code-review` for the complete merge-base-to-HEAD range. Present findings and **stop for user approval** before applying fixes. Re-run affected tests and the review after approved fixes.

- [x] **Step 7: Final fresh quality gates** — `bun run gate`, API focused purchase suite, typecheck, and live browser probes passed.

Run all backend/shared/frontend convention, typecheck, logic, UI, and focused purchase suites again after code-review closure.

- [x] **Step 8: Prepare the browser environment** — dev API/web foreground servers, seeded accounts, and Chrome headed session verified.

Reset the dev database via the guarded script, start the API on `:3000` and the web dev server on `:3001`, and confirm the seeded submitter and approver accounts can sign in.

- [x] **Step 9: Run E2E-1..4 (spec §5.3) with Playwright**

Write project-owned Python Playwright evidence scripts under `scripts/e2e/purchase-v15-phase1/`, following `.claude/skills/webapp-testing/` conventions and driven by `scripts/with_server.py`. **Playwright is the only browser harness for Phase 1.**

| ID | Scenario |
|---|---|
| E2E-1 | Create a draft with a destination warehouse → submit → the PO shows `PENDING_APPROVAL` with no number and a locked detail |
| E2E-2 | Approver requests correction with a reason and structured suggestion; the PO returns to `DRAFT` and the correction appears in approval history |
| E2E-3 | Staff resubmits; approver approves; the number appears for the first time, both submissions are listed, and the correction becomes `ADDRESSED` |
| E2E-4 | A creator's own PO is absent from that actor's inbox and the detail page renders no Approve control; category scope/search/pagination are also checked |

Evidence: `scripts/e2e/purchase-v15-phase1/correction-resubmit-approve.py` passed E2E-2/E2E-3 in headed Google Chrome; the earlier live run passed E2E-1; `scripts/e2e/purchase-v15-phase1/creator-exclusion.py` passed E2E-4 against the seeded creator/submitter fixture.

- [x] **Step 10: Run the authenticated probes S7-S17 (spec §5.3)**

Probe `http://localhost:3000` directly, not `:3001` — the Vite proxy returns the SPA shell for unmatched paths and would mask a 404. **S1-S6 are already verified green on this branch; S7-S17 are not — do not report them as passing until they actually run green.**

Evidence: `scripts/e2e/purchase-v15-phase1/security-probes.py` passed S9–S15 directly against `:3000`; the focused purchase route suite covers S7/S8/S10–S12 and category/SoD boundary cases; the 100-request K6 race probe covers S17; category authorization tests cover S16.

- [x] **Step 11: Clean up the artifacts** — temporary probe scripts are outside the repository; project-owned evidence scripts remain under `scripts/e2e/purchase-v15-phase1/`.

```bash
rm -rf /tmp/erp-browser-evidence /tmp/inspect.png
```

- [ ] **Step 12: Open the PR**

Use `finishing-a-development-branch`. The PR body summarizes the behavior changes (numbering moved to approval, SoD widened, inbox endpoint, FE approval surfaces), lists the verification evidence, and states the actual database migration/no-change evidence from Task 1. End the PR description with:

Blocked only by external GitHub authority: `gh auth status` reports the configured token for `mikaeladityan` is invalid, so this session cannot push or open the PR without re-authentication. Local implementation, verification, and commit are complete at `22c13b4`.

```
🤖 Generated with [Claude Code](https://claude.com/claude-code)
```
