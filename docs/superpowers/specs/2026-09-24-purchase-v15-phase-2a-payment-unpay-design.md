# Purchase V1.5 Phase 2a — Payment-Term Unpay & Status Recalculation

**Date:** 24 September 2026
**Status:** Design approved in conversation; pending written-spec review
**Branch:** `feature/purchase-v15-phase2`
**Reference:** `docs/App/purchase/Purchase_Module_V1.5_Adjustment_Plan.md` §8.1, Phase 2
**Predecessors:** `2026-09-22-purchase-v15-phase-0-contract-freeze-design.md`,
`2026-09-22-purchase-v15-phase-1-approval-design.md`

## 1. Purpose and scope

Phase 2 of the Purchase V1.5 plan bundles four independent subsystems. This
spec covers only the first: the inverse of the existing payment operation.

```text
PAID
 |
 | unpay(reason)
 v
UNPAID
```

The exit criterion this sub-phase owns is `Adjustment_Plan.md:634` — "salah
payment mark tidak membutuhkan direct DB edit". A payment term marked paid by
mistake must be reversible through the application, with an audit trail, and
the Purchase Order's derived `payment_status` must be recomputed from the
resulting term states.

It also consolidates the `payment_status` recalculation expression, which is
currently duplicated across two call sites and would become three.

### 1.1 Not in scope

The remaining Phase 2 subsystems each get their own spec and plan: delivery
discrepancy report, deleted-draft audit snapshot, and the cross-cutting
stale-version/error normalization plus permission/activity/timeline review.

Within the frontend, this sub-phase ships the minimum that makes unpay usable
and leaves the rest to Phase 3 (see §4.7).

## 2. Current behavior (verified in code)

- `payPurchaseOrderPaymentTerm` — `apps/api/src/modules/application/purchase/po/po.service.ts:2647`.
  Sequence: `lockPurchaseOrder` → `assertPurchaseOrderPermission(..., "pay")` →
  reject `DRAFT` → version guard → `lockPurchaseOrderPaymentTerm` (`FOR UPDATE`,
  `po.service.ts:470`) → reject already-`PAID` → update term → recompute
  `payment_status` → `updateMany` with version guard → write
  `purchaseOrderChange` of type `PAYMENT_TERM_PAID`.
- The recalculation expression
  `paidCount === 0 ? "UNPAID" : paidCount === terms.length ? "PAID" : "PARTIALLY_PAID"`
  exists twice: `po.service.ts:2608` (amend, computed from the incoming payload)
  and `po.service.ts:2668` (pay, computed from DB rows).
- Route: `PATCH /:slug/payment-terms/:term_slug/pay` — `po.route.ts:114`, guarded
  by `requireAnyPerm(...payPermissions)` (`po.route.ts:47`).
- `PurchaseOrderChangeType` — `packages/shared/src/enums.ts:54` — has no unpay
  member. The timeline is a discriminated union
  (`packages/shared/src/purchase/po/po.schema.ts:311`) whose `PAYMENT_TERM_PAID`
  variant pins `reason: z.null()` (`po.schema.ts:363`).
- The `pay` guard rejects only `DRAFT`, which means a `PENDING_APPROVAL` PO is
  payable today even though `2026-09-22-purchase-v15-phase-0-contract-freeze-design.md`
  §2.1 declares that state read-only. This is a pre-existing gap in `pay`, not
  something this sub-phase introduces (see R5).
- Frontend: `POPaymentTermsCard`
  (`apps/web/src/features/purchase/po/components/po-payment-terms-card.tsx:8`)
  renders a dead "Lunas" label for `PAID` terms, with no action.
- `PurchaseOrderPaymentTermResponseDTO` (`po.schema.ts:305`) exposes `paid_at`
  but not `paid_by`.

## 3. Design decisions

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | Unpay is rejected only when the PO is `DRAFT`. `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, and `CANCELLED` all permit it. | A mistaken payment mark is most likely discovered after the PO is complete or cancelled. Locking those states would push users back to direct DB edits — the exact problem this feature removes. Mirrors the `pay` guard. |
| D1a | `PENDING_APPROVAL` is not specially guarded, mirroring `pay`. | Guarding it in `unpay` alone would make unpay stricter than `pay`, producing a term that can be paid but not reversed — the exact trap this feature exists to remove. The gap belongs to `pay` and is routed to the Phase 2 cross-cutting sub-phase (R5). |
| D2 | Backend plus minimal frontend in this sub-phase. | Phase 1 set the precedent that each phase ships its own frontend (`2026-09-22-purchase-v15-phase-1-approval-design.md` §4.0). A backend-only sub-phase cannot satisfy its own exit criterion, which requires a path through the UI. |
| D3 | The unpay audit entry snapshots `term_slug`, `amount`, `paid_at`, and `paid_by` in `before`; `after` carries only `version`. | `Adjustment_Plan.md:451` requires clearing `paid_at`/`paid_by`, which erases who marked the term paid. The change row is the only remaining place that can hold it, and it is exactly what an auditor needs. |
| D4 | Extract `recalculatePaymentStatus(paidCount, totalCount)` and use it at all three call sites. | `payment_status` is a derived invariant that already has two independent writers and would gain a third. Consolidating it is this sub-phase's stated subject ("status recalculation"), not incidental refactoring. |
| D5 | The helper is pure — it takes two numbers and does not touch `tx`. | Amend computes its count from the incoming payload, not from DB rows. A helper that queried the database itself could not serve amend, and folding the `updateMany` into it would drag the amend transaction into this sub-phase's blast radius. |
| D6 | `PATCH .../unpay`, not `DELETE .../pay`. | The request requires a body (`reason`, `expected_version`), and bodies on `DELETE` are unreliable across clients and proxies. `PATCH` with a verb sub-path is also the established pattern on this route (`/submit`, `/approve`, `/request-correction`, `/pay`). |
| D7 | Reject unpay on `DRAFT` with HTTP 422 via the existing `ValidationError` domain-rule path; payload validation remains 400. | The repository's `ValidationError` defaults to 422, while its forced-400 branch emits a boundary `{ errors }` envelope rather than the domain message. The user selected 422 to preserve this established distinction. |

## 4. Design

### 4.1 Shared schema — `packages/shared/src/purchase/po/po.schema.ts`

```ts
export const RequestPurchaseOrderPaymentTermUnpaySchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
}).strict();
export type RequestPurchaseOrderPaymentTermUnpayDTO =
  z.input<typeof RequestPurchaseOrderPaymentTermUnpaySchema>;
```

`z.input` because this is a JSON Request DTO. The `reason` constraint matches
the module convention (`po.schema.ts:152`, `approval.schema.ts:25`).
`ParamPurchaseOrderPaymentTermSchema` (`po.schema.ts:254`) is reused unchanged.

New timeline variant appended to `PurchaseOrderTimelineEntrySchema`:

```ts
z.object({
  type: z.literal("PAYMENT_TERM_UNPAID"), reason: z.string().min(1),
  actor: z.string(), created_at: zDate,
  before: z.object({
    version: z.number().int().positive(), term_slug: z.string(),
    amount: z.number().nonnegative(), paid_at: zDate, paid_by: z.string(),
  }),
  after: z.object({ version: z.number().int().positive() }),
}),
```

`paid_at` and `paid_by` are non-nullable: an unpaid term was necessarily `PAID`,
and `pay` always populates both (`po.service.ts:2665`). Making them nullable
would weaken the contract for a state that cannot occur.

`PurchaseOrderChangeType` (`packages/shared/src/enums.ts:54`) gains
`"PAYMENT_TERM_UNPAID"`.

### 4.2 Database

`apps/api/prisma/schema.prisma:75` gains the enum member, with a migration
containing:

```sql
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE IF NOT EXISTS 'PAYMENT_TERM_UNPAID';
```

This mirrors `20260903010000_po_charges_and_payment_terms/migration.sql:41`.

No new columns and no new indexes: unpay writes only `status`, `paid_at`, and
`paid_by`, all of which already exist, and introduces no new query predicate.

### 4.3 Service — recalculation helper

```ts
const recalculatePaymentStatus = (paidCount: number, totalCount: number) =>
  paidCount === 0 ? "UNPAID" : paidCount === totalCount ? "PAID" : "PARTIALLY_PAID";
```

Call sites: `po.service.ts:2608` (amend, with `resultingPaidCount` and
`body.payment_terms.length`), `po.service.ts:2668` (pay), and the new function.
Amend's surrounding control flow, version guard, and audit payload are
untouched — only the inline expression is replaced.

### 4.4 Service — `unpayPurchaseOrderPaymentTerm`

Signature mirrors `payPurchaseOrderPaymentTerm`, with the body type carrying
`reason`. All steps run inside one `prisma.$transaction`:

1. `lockPurchaseOrder(tx, slug)`, then
   `assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "pay")`.
2. `po.status === "DRAFT"` → `ValidationError`
   ("Termin Purchase Order DRAFT tidak dapat dibatalkan pembayarannya"). No
   other status is rejected (D1).
3. `po.version !== body.expected_version` → `ConflictError` with code
   `STALE_PURCHASE_ORDER_VERSION`.
4. `lockPurchaseOrderPaymentTerm(tx, po.id, termSlug)` → `NotFoundError` when
   absent.
5. `term.status !== "PAID"` → `BadRequestError` with code
   `PAYMENT_TERM_NOT_PAID` (mirrors `PAYMENT_TERM_ALREADY_PAID`).
6. Update the term to `{ status: "UNPAID", paid_at: null, paid_by: null }`.
7. Count remaining `PAID` terms, call `recalculatePaymentStatus`, then
   `updateMany` with `where: { id: po.id, version: po.version }`; a count other
   than 1 raises `ConflictError` with `STALE_PURCHASE_ORDER_VERSION`.
8. `purchaseOrderChange.create` of type `PAYMENT_TERM_UNPAID`, with
   `reason: body.reason` and the `before` payload of D3.

Step 8 depends on step 4: `paid_at` and `paid_by` must be read from the locked
row before step 6 clears them.

`mapPurchaseOrderTimeline` (`po.service.ts:993` area) gains a branch that parses
the new `before`/`after` shapes and rejects a blank `reason`, following the
`PAYMENT_TERMS_AMENDED` precedent at `po.service.ts:977`.

### 4.5 Controller — `apps/api/.../po.controller.ts`

```ts
export const unpayHandler = async (c: PurchaseContext) => {
    const { slug, term_slug } = getValidated<ParamPurchaseOrderPaymentTermDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderPaymentTermUnpayDTO>(c, "json");
    const actor = c.get("user");
    const data = await poService.unpayPurchaseOrderPaymentTerm(slug, term_slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Pembayaran termin Purchase Order dibatalkan ${term_slug}`);
    return sendSuccess(c, data, 200);
};
```

No business logic; `reason` is forwarded untouched, since validation belongs to
the schema.

### 4.6 Route — `apps/api/.../po.route.ts`

```ts
poRoute.patch(
  "/:slug/payment-terms/:term_slug/unpay",
  requireAnyPerm(...payPermissions),
  validate("param", ParamPurchaseOrderPaymentTermSchema, 400),
  validate("json", RequestPurchaseOrderPaymentTermUnpaySchema, 400),
  unpayHandler,
);
```

`payPermissions` (`po.route.ts:47`) is reused as-is. No new permission key, so
the RBAC registry is untouched.

| Condition | Status | Source |
|---|---|---|
| Success | 200 | `sendSuccess(c, data, 200)` |
| Invalid payload or param | 400 | `validate(..., 400)` |
| PO is `DRAFT` | 422 | `ValidationError` (domain rule; class defaults to 422) |
| Term is not `PAID` | 400 | `BadRequestError` / `PAYMENT_TERM_NOT_PAID` |
| Missing permission | 403 | `requireAnyPerm`, `assertPurchaseOrderPermission` |
| PO or term not found | 404 | `NotFoundError` |
| Stale version | 409 | `ConflictError` / `STALE_PURCHASE_ORDER_VERSION` |

The two permission layers are deliberate rather than redundant: the route guard
rejects anyone without a `pay` permission in any category, while the service
assertion matches the permission to the PO's actual category, which is known
only after the supplier row is locked. This is the existing `pay` pattern.

### 4.7 Frontend

**Service** — `apps/web/src/features/purchase/po/po.service.ts`:
`unpayPurchaseOrderPaymentTerm` mirrors `payPurchaseOrderPaymentTerm`
(`po.service.ts:137`), calling
`PATCH ${BASE}/${slug}/payment-terms/${termSlug}/unpay` with
`encodeURIComponent` on both segments and parsing the response as
`ResponsePurchaseOrderDTO`.

**Hook** — `use.po.ts:353`. `useActionPurchaseOrderPayTerm` gains `unpayTerm`
alongside `payTerm` rather than a second hook, because both mutate the same
entity and need identical invalidation:

```ts
const unpayTerm = useMutation<ResponsePurchaseOrderDTO, ApiClientError,
  { slug: string; termSlug: string; body: RequestPurchaseOrderPaymentTermUnpayDTO }>({
    mutationFn: ({ slug, termSlug, body }) =>
      poService.unpayPurchaseOrderPaymentTerm(slug, termSlug, body),
});
return { payTerm, unpayTerm, refreshAfterConflict };
```

**Dialog** — new `components/actions/unpay-term-dialog.tsx`, following
`request-correction-dialog.tsx`, the closest existing template for a
destructive action with a mandatory reason and a version guard: `useForm` with
`zodResolver(RequestPurchaseOrderPaymentTermUnpaySchema)`, `useConflictReload`
(`actions/use-conflict-reload.ts`) driving `PoConflictNotice`, `form.reset` on
open, a `Textarea` for the reason, `onError` mapping 409 to `markStale()` and
anything else to `form.setError("root", ...)`, and a `variant="destructive"`
submit button. It receives the PO and the term, and shows the term's amount and
due date so the target is unambiguous.

**Card** — `po-payment-terms-card.tsx:8`. The `PAID` branch becomes a "Lunas"
badge plus a "Batalkan Pembayaran" button when `canPay`, via new `onUnpay` and
`isUnpaying` props alongside the existing `onPay` and `isPaying`.

**Detail** — `po-detail.tsx:285` holds
`unpayTarget: PurchaseOrderPaymentTermResponseDTO | null`; `onUnpay` sets it and
the dialog renders while it is non-null. Unlike `onPay`, this cannot be a
one-click mutation because the reason is mandatory.

**Timeline** — `po-timeline.tsx:3`. `TIMELINE_LABELS` is a
`Record<string, string>` with an `?? entry.type` fallback, so the new entry
cannot break rendering; it would merely display raw. The map gains
`PAYMENT_TERM_UNPAID` and, in the same edit, the four labels that are already
produced by the backend but missing from the map: `AMENDED`,
`REMAINDER_CANCELLED`, `PAYMENT_TERMS_AMENDED`, and `PAYMENT_TERM_PAID`. The
component already renders `entry.reason` generically (`po-timeline.tsx:25`), so
the unpay reason appears without further work.

**Deliberately excluded**, and deferred to Phase 3 or to the Phase 2
cross-cutting sub-phase: stale-version recovery UX, rendering the timeline
entry's detail payload (`paid_at`/`paid_by` are stored and auditable through the
API, which satisfies this sub-phase's criterion), adding `paid_by` to
`PurchaseOrderPaymentTermResponseDTO`, and frontend state-machine consolidation.

## 5. Testing

Per `docs/conventions/testing-policy.md`.

### 5.1 Backend — mandatory RED → GREEN

Unit service, in `apps/api/src/test/purchase/po/po.service.test.ts`:

| Case | Assertion |
|---|---|
| Unpay a `PAID` term | term is `UNPAID`, `paid_at`/`paid_by` null, `payment_status` recomputed |
| 2 of 2 paid, unpay one | `payment_status` becomes `PARTIALLY_PAID` |
| 1 of 1 paid, unpay it | `payment_status` becomes `UNPAID` |
| PO is `DRAFT` | `ValidationError` |
| PO is `CANCELLED` or `RECEIVED` | succeeds (D1) |
| Term is `UNPAID` | `BadRequestError`, `PAYMENT_TERM_NOT_PAID` |
| Stale `expected_version` | `ConflictError`, `STALE_PURCHASE_ORDER_VERSION` |
| Two concurrent unpays on one term | one succeeds, one conflicts |
| Audit row | `before` holds the pre-clear `paid_at`/`paid_by` |
| Wrong-category permission | `ForbiddenError` |

`recalculatePaymentStatus` is tested directly as a pure function: none paid, all
paid, partial, and `totalCount === 0`.

`mapPurchaseOrderTimeline` maps a `PAYMENT_TERM_UNPAID` row and throws on a
blank `reason`, following `po.service.test.ts:47`.

Integration, in `po.routes.test.ts`: 200 on success; 400 for a blank reason and
for a strict-schema violation; 422 for the DRAFT domain rule; 403 without the permission, using an
`is_system: false` fixture; 404 for a missing term; 409 for a stale version; and
`logActivity` invocation. The endpoint is added to the auth matrix at
`po.routes.test.ts:167`.

Shared contract, in `packages/shared/src/purchase/po/po.schema.test.ts`: the
enum accepts the new member; the request schema rejects a blank, whitespace-only,
or over-length reason and rejects unknown keys; the timeline variant rejects null
`paid_at`/`paid_by`.

### 5.2 Frontend

TDD is mandatory for the service (URL, method, encoding, error mapping) and the
hook (mutation shape, invalidation, 409 handling).

The dialog and card are standard dialog and button wiring, which
`testing-policy.md` explicitly exempts from component unit tests. They are
verified in the browser with Playwright, following the Phase 1 evidence
approach: the `Pay → Unpay → Pay` round trip
(`Adjustment_Plan.md:699` scenario 9), the 409 conflict notice, and light/dark
rendering.

## 6. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | Unpay on a `CANCELLED` or `RECEIVED` PO changes the financial status of a document considered closed | Deliberate (D1); mandatory reason, immutable audit entry, version bump |
| R2 | `paid_at`/`paid_by` are permanently lost from the term row | Snapshotted in the audit `before` payload (D3) |
| R3 | The recalculation helper touches the untouched `amend` path | Helper is pure and takes two numbers (D5); amend's control flow, guards, and audit payload are unchanged |
| R4 | Scope creep into Phase 3 | Explicit exclusion list in §4.7 |
| R5 | A `PENDING_APPROVAL` PO is payable and therefore unpayable, contradicting the Phase 0 read-only rule | Pre-existing in `pay`; unpay deliberately does not diverge (D1a). Raised as an input to the Phase 2 cross-cutting sub-phase, which owns the permission-guard review, so both operations are fixed together |

## 7. Acceptance criteria

1. A `PAID` payment term can be returned to `UNPAID` through the API with a
   mandatory reason, on any PO that is not `DRAFT` — the same state set `pay`
   accepts, so no term can be paid without being reversible.
2. The PO's `payment_status` reflects the resulting term states, computed by a
   single helper shared with `pay` and `amend`.
3. Every unpay writes an immutable timeline entry carrying the reason and the
   cleared `paid_at`/`paid_by`.
4. `Pay → Unpay → Pay` completes without a direct database edit.
5. Concurrent unpays and stale-version requests fail with
   `STALE_PURCHASE_ORDER_VERSION` and leave a single applied change.
6. A user holding the `pay` permission can perform the operation from the PO
   detail screen; a user without it sees no action.
7. Backend and shared tests of §5.1 pass; frontend service and hook tests pass;
   browser evidence for §5.2 is recorded.

## 8. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | `RequestPurchaseOrderPaymentTermUnpaySchema`, the timeline variant, and the enum member are defined in `packages/shared`; the BE module schema file only re-exports. |
| Schema 4-pair + Iron Law (R005) | Yes | Adds one Request schema alongside the existing pay schema, reusing `ParamPurchaseOrderPaymentTermSchema` and `ResponsePurchaseOrderSchema`. No derived `RequestCreate*`/`RequestUpdate*` export. |
| Mutation handler logActivity (R002) | Yes | `unpayHandler` calls `logActivity(c, "UPDATE", ...)` (§4.5). |
| ≥2 mutations → $transaction (R003) | Yes | Term update, PO update, and change insert run inside one `prisma.$transaction` (§4.4). |
| Single mutation try/catch (R007) | N/A | The term `update` is preceded by `lockPurchaseOrderPaymentTerm` (`FOR UPDATE`) in the same transaction, so P2025 is unreachable — the same justification already recorded for `pay` at `po.service.ts:2663`. |
| ApiResponse not c.json (R004) | Yes | `sendSuccess(c, data, 200)`. |
| Route default export (R006) | Yes | The route is added to the existing `poRoute` instance, which is already default-exported. |
| DB-isolation — only service touches prisma (D1) | Yes | All Prisma access stays in `po.service.ts`; the controller only calls the service. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Changes stay within `purchase/po/{schema,service,controller,route}.ts`; route → controller → service only; no new files, no cross-feature import, no new dependency edge. |
| Index design (backend-database) | N/A | No new column and no new query predicate; the migration only adds an enum value (§4.2). |
| Raw SQL safety (backend-service §B) | Yes | Reuses the existing parameterized `lockPurchaseOrder` and `lockPurchaseOrderPaymentTerm` tagged templates with their explicit row types; no new raw SQL. |
| HTTP status codes (backend-controller-routes) | Yes | Matrix in §4.6; 200 for the mutation, 409 for the lock conflict, no manual 500. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | Typed DTOs throughout; `tx: Prisma.TransactionClient`; the locked term uses the existing `LockedPaymentTerm` type; audit payloads are parsed with Zod. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | Yes | `expected_version` is `z.number().int().positive()`, `reason` is `z.string()`, and the timeline uses shared `zDate`. |
| Testing — unit + integration (backend-testing) | Yes | §5.1: unit service including a concurrency case, plus route integration in the auth matrix. |
| Import pipeline (backend-import-pipeline) | N/A | No queue, worker, or bulk import involved. |
| Export CSV (backend-export-csv) | N/A | No export surface. |

## 9. Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | The dialog uses `useForm<z.infer<...>>` with the shared schema; the mutation and card props use shared DTOs. |
| Return type `unknown` — use specific DTO (F006) | Yes | The service function returns `Promise<ResponsePurchaseOrderDTO>`. |
| Mutation-hook naming (F002) | Yes | `unpayTerm` is added inside the existing `useActionPurchaseOrderPayTerm`. |
| Component ≤400 lines (F003, advisory) | Yes (advisory) | The new dialog is well under the limit. `po-payment-terms-card.tsx` gains two props and stays far below 400 lines; splitting it would exceed this sub-phase's scope. |
| useMutation explicit generic (F004) | Yes | `useMutation<ResponsePurchaseOrderDTO, ApiClientError, { slug; termSlug; body }>` (§4.7). |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | The dialog imports `RequestPurchaseOrderPaymentTermUnpaySchema` from `@erp/shared`; no local `z.object` and no `.extend()` is needed. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | Yes | `expected_version` comes from the PO DTO as a number; `reason` is a string straight from the textarea. No conversion and no coercion. |
| No cross-feature .service.ts import (FS1) | Yes | All touched files stay inside `features/purchase/po/`. |
| Layer direction (FL1-FL3) | Yes | schema (shared) → `po.service.ts` → hooks in `use.po.ts` → components; no upward import. |
| Leaf-prefix naming (FN1) | Yes | `unpay-term-dialog.tsx` sits in `components/actions/` next to `cancel-dialog.tsx`, with no dotted compound repeating an ancestor folder. |

## 10. Handoff

This spec produces no code. After written-spec approval, the implementation plan
is written through `superpowers:writing-plans`, with each task citing its
required skill per the root `CLAUDE.md` annotation rule. Execution mode and
executor stay `PENDING` until the plan is complete and approved.
