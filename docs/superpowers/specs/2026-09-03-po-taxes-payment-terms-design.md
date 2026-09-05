# Purchase Order — Additional Charges & Flexible Payment Terms

**Date:** 2026-09-03
**Branch:** `feature/po-taxes-payment-terms`
**Status:** Approved design
**Scope:** Backend (`apps/api/src/modules/application/purchase/po/**`, schema in
`@erp/shared`) + Frontend (`apps/web/src/features/purchase/po/**`). Extends the
existing PO Draft/Open lifecycle (create → order → amend → cancel); does not
touch Purchase Draft's item-editing rules or receiving flow.

## 1. Decision Summary

Two additive capabilities on the existing `purchase_orders` model:

1. **Biaya Tambahan (Additional Charges)** — header-level, 1~N charges per PO,
   each a free-form label (not a fixed tax category) with either a percentage
   of the item subtotal or a fixed amount. Charges only ever add to the total
   (no discounts/negative charges). Percentages are always computed against
   the item subtotal directly (non-cascading — a second percent charge never
   compounds on the first charge's amount).
2. **Payment Status & Termin Payment** — header-level, 1~N payment terms per
   PO, each a percentage of the PO's grand total with an absolute due date.
   A term is paid atomically and in full (no partial payment within a term —
   splitting further means adding another term). Each term tracks its own
   status; the PO header also carries an aggregate payment status.

Both are part of the same Draft/Order/Amend lifecycle PO items already use,
with one deliberate asymmetry: **charges are frozen at `order` time exactly
like items already are** (the current `amendPurchaseOrder` never touches
items/prices — confirmed by reading `po.service.ts`), but **payment terms are
newly amend-editable**, restricted to terms that have not yet been paid. This
is a new capability, not a mirror of an existing one — items have no
amend-editing today, so terms are not "the same as items" in that regard,
they are additive.

## 2. Data Model

### 2.1 New enums (`schema.prisma`)

```prisma
enum PurchaseOrderChargeType {
  PERCENT
  FIXED
}

enum PurchaseOrderPaymentTermStatus {
  UNPAID
  PAID
}

enum PurchaseOrderPaymentStatus {
  UNPAID
  PARTIALLY_PAID
  PAID
}
```

`PurchaseOrderChangeType` gains two members: `PAYMENT_TERMS_AMENDED`,
`PAYMENT_TERM_PAID`. Charges need no new change type — they are frozen as
part of the existing `ORDERED` snapshot (before/after JSON already captures
the full order-time state), same as items.

### 2.2 `PurchaseOrder` — new columns

| Column | Type | Notes |
|---|---|---|
| `subtotal_amount` | `Decimal(18,2)` | Sum of item line totals only (today's `total_amount` calculation, unchanged formula). |
| `subtotal_amount_idr` | `Decimal(18,2)` | `subtotal_amount × exchange_rate`, 2dp HALF_UP. |
| `payment_status` | `PurchaseOrderPaymentStatus` | Default `UNPAID`. Aggregate of all payment terms. `@@index` — used in list `where` filter (§4.5). |

`total_amount` / `total_amount_idr` keep their existing name and column but
change meaning to **grand total = subtotal + Σ charges** — no rename, since
every existing consumer (receiving, reporting, PDF) already reads "the PO
total" and should keep reading the grand total. `subtotal_amount` is the new
field, additive.

### 2.3 New model `PurchaseOrderCharge`

```prisma
model PurchaseOrderCharge {
  id            String                   @id @default(cuid())
  slug          String                   @unique
  po_id         String
  label         String                   // free text, e.g. "Ongkos Kirim", "Biaya Admin Bank"
  charge_type   PurchaseOrderChargeType
  percent_value Decimal?                 @db.Decimal(5, 2) // only when charge_type = PERCENT
  amount        Decimal                  @db.Decimal(18, 2) // resolved amount in PO currency
  amount_idr    Decimal                  @db.Decimal(18, 2)
  sort_order    Int
  created_at    DateTime                 @default(now())
  updated_at    DateTime                 @updatedAt

  purchase_order PurchaseOrder @relation(fields: [po_id], references: [id])

  @@unique([po_id, sort_order])
  @@index([po_id])
}
```

`amount` is always populated (for `PERCENT`, computed as
`round2(percent_value / 100 × subtotal_amount)` at write time — not derived
lazily — so it survives currency/exchange-rate changes the same way item
totals already are recomputed on every draft replace and frozen at order).

### 2.4 New model `PurchaseOrderPaymentTerm`

```prisma
model PurchaseOrderPaymentTerm {
  id              String                          @id @default(cuid())
  slug            String                          @unique
  po_id           String
  sort_order      Int
  percent_of_total Decimal                        @db.Decimal(5, 2)
  due_date        DateTime                        @db.Date
  amount          Decimal                         @db.Decimal(18, 2)
  amount_idr      Decimal                         @db.Decimal(18, 2)
  status          PurchaseOrderPaymentTermStatus  @default(UNPAID)
  paid_at         DateTime?
  paid_by         String?
  created_at      DateTime                        @default(now())
  updated_at      DateTime                        @updatedAt

  purchase_order PurchaseOrder @relation(fields: [po_id], references: [id])

  @@unique([po_id, sort_order])
  @@index([po_id, status])
}
```

`@@index([po_id, status])` — supports both "all terms for this PO" (detail
page) and "unpaid terms for this PO" (pay-action lookup, amend-editability
check) without a table scan.

### 2.5 Rounding rule (charges and payment terms)

Both charges (when `PERCENT`) and payment terms split a total by percentage.
To guarantee `Σ(charge/term amounts)` reconciles exactly against the parent
total despite per-row rounding, the **last row by `sort_order` absorbs the
residual**: compute every row except the last as
`round2(percent × base)`, then set the last row's amount to
`base_total − Σ(other rows)`. Applied identically to charges (base =
`subtotal_amount`) and payment terms (base = `total_amount`, i.e. grand
total including charges).

### 2.6 Validation invariants (enforced in the service layer, mirrored by Zod `superRefine`)

- Charges: `label` non-empty, max 1 per (po, sort_order); `percent_value`
  required and `> 0` when `charge_type = PERCENT`, forbidden when `FIXED`;
  `amount`/resolved value always `> 0` (no discounts).
- Payment terms: `Σ percent_of_total` across all terms must equal exactly
  `100.00` (validated on the input percentages before the rounding-residual
  step above ever runs); `due_date` required; array capped at 20 entries
  (`.max(20)`, §4.1) — a sanity bound consistent in spirit with the existing
  per-PO array caps on `items[]`/`cancellations[]`, not an arbitrary new
  scale.

## 3. Lifecycle & API

### 3.1 Create Draft / Replace Draft (`POST /purchase/po`, `PUT /purchase/po/:slug`)

`RequestPurchaseOrderSchema` (in `@erp/shared`) gains two optional array
fields, `charges[]` and `payment_terms[]`, validated the same way `items[]`
already is (own input schema + `superRefine` for the invariants in §2.6).
Both arrays are **fully replaced** on every draft save — identical semantics
to how `items[]` already works for `replaceDraft` today. Freely editable
while the PO is `DRAFT`; `calculatePurchaseOrderTotals` is extended to also
resolve charges and produce `subtotal_amount` (existing item-sum formula) and
`total_amount = subtotal_amount + Σ charge.amount`.
`assertPurchaseDecimalBounds` is extended to check `total_amount` (now
inclusive of charges) against `MAX_DOCUMENT_TOTAL`, unchanged bound.

Payment terms are accepted at draft time too (mirrors items — "part of the
PO like items," per the approved design), but are **not required** to be
present before `order` — a PO may be ordered with an empty `payment_terms[]`
(e.g. paid outside any tracked schedule) with `payment_status` staying
`UNPAID` and unused, or `NULL`-equivalent aggregate that has no term to
track against. If any `payment_terms[]` are provided, they must satisfy the
100% sum invariant — partial schedules are rejected, not silently accepted.

### 3.2 Order (`PATCH /purchase/po/:slug/order`, DRAFT → ORDERED)

Same transaction as today's `orderPurchaseOrder`: recompute
`calculatePurchaseOrderTotals` one final time (locks in exchange rate,
`subtotal_amount`, charges' resolved `amount`, `total_amount`, and payment
terms' resolved `amount` against the final total), assign `po_number`, write
`PurchaseOrderChange (type: ORDERED)` with the full before/after snapshot
(now including `charges` and `payment_terms`). From this point, **charges are
frozen** — no endpoint ever mutates `PurchaseOrderCharge` rows post-order,
exactly like items.

### 3.3 Amend (`PATCH /purchase/po/:slug/amend`)

Extended to accept an optional `payment_terms[]` array (same input schema as
draft). Semantics:

- If omitted, payment terms are untouched.
- If provided, it **replaces the full set of `payment_terms`**, subject to:
  every term currently `status = PAID` on the PO must appear unchanged
  (same `slug`, `percent_of_total`, `due_date`, `amount`) in the new array —
  reordering, deleting, or editing a `PAID` term is rejected with a domain
  error (`PAID_PAYMENT_TERM_LOCKED`, 400). `UNPAID` terms may be freely
  added, removed, edited, or reordered, as long as the 100%-sum invariant
  (§2.6) still holds across the full resulting set (paid + unpaid).
- Writes `PurchaseOrderChange (type: PAYMENT_TERMS_AMENDED)` with
  before/after snapshot of `payment_terms` only, in the same
  `$transaction` as the existing amend mutation (version bump,
  `expected_delivery_date`).

Item/price fields and charges remain untouched by amend, unchanged from
today's behavior.

### 3.4 Pay a term — new action (`PATCH /purchase/po/:slug/payment-terms/:termSlug/pay`)

New endpoint, new permission action `"pay"` (§3.5). Body: `{ expected_version }`
only (same optimistic-concurrency shape as `order`/`amend`/`cancel`).

Inside one `$transaction`:
1. `lockPurchaseOrder` (existing `FOR UPDATE` helper) + a new
   `lockPurchaseOrderPaymentTerm` (`FOR UPDATE` on the target term row) —
   same locking pattern as `lockPurchaseOrderItems`/`lockWorkOrders`.
2. Reject with `ConflictError (STALE_PURCHASE_ORDER_VERSION)` on version
   mismatch — identical pattern to the other actions.
3. Reject with a domain error (`PAYMENT_TERM_ALREADY_PAID`, 400) if the
   locked term's `status` is already `PAID` (idempotency guard against
   double-submit/race).
4. Set the term `status = PAID`, `paid_at = now()`, `paid_by = actor.id`.
5. Recompute the PO's aggregate `payment_status` from the full set of terms:
   `PAID` if all terms are `PAID`, `PARTIALLY_PAID` if some but not all are
   `PAID`, `UNPAID` if none are (unchanged when the PO has zero terms — stays
   whatever it already was, effectively always `UNPAID` in that case).
   Bump PO `version`.
6. Write `PurchaseOrderChange (type: PAYMENT_TERM_PAID)` with the paid
   term's before/after.

This is ≥2 mutations (term update + PO update + change-log insert) → the
existing `$transaction` requirement (R003) applies, consistent with
`orderPurchaseOrder`/`amendPurchaseOrder`.

### 3.5 Permissions

`PurchaseOrderPermissionAction` gains `"pay"`. Per-category mapping follows
the existing pattern exactly:

```ts
pay: {
  FRAGRANCE: PERMISSIONS.purchase.fragrancePay,
  IMPORT: PERMISSIONS.purchase.importPay,
  LOCAL: PERMISSIONS.purchase.localPay,
}
```

Applied via the `rbac-permissions` skill during planning/implementation —
new permission keys added to the central `PERMISSIONS` registry, seeded the
same way `order`/`receive`/`reverse` already are, `is_system` bypass applies
unchanged.

## 4. Shared Contract (`@erp/shared`)

All new schemas live in `packages/shared/src/purchase/po/po.schema.ts`
(charges/payment-terms are part of the same PO contract, not a separate
sub-resource file — they're always read/written as part of one PO, unlike
`open-lines` which is its own top-level list).

### 4.1 New input/response shapes

```ts
export const PurchaseOrderChargeInputSchema = z.object({
  label: z.string().min(1).max(120),
  charge_type: z.enum(PurchaseOrderChargeType),
  percent_value: PurchasePercentSchema.optional(), // required iff charge_type = PERCENT
  fixed_amount: PurchaseNonnegativeDecimalSchema.optional(), // required iff charge_type = FIXED
}).superRefine((val, ctx) => {
  if (val.charge_type === "PERCENT" && val.percent_value === undefined) {
    ctx.addIssue({ code: "custom", message: "percent_value required for PERCENT charge" });
  }
  if (val.charge_type === "PERCENT" && val.fixed_amount !== undefined) {
    ctx.addIssue({ code: "custom", message: "fixed_amount not allowed for PERCENT charge" });
  }
  if (val.charge_type === "FIXED" && val.fixed_amount === undefined) {
    ctx.addIssue({ code: "custom", message: "fixed_amount required for FIXED charge" });
  }
  if (val.charge_type === "FIXED" && val.percent_value !== undefined) {
    ctx.addIssue({ code: "custom", message: "percent_value not allowed for FIXED charge" });
  }
  if (val.charge_type === "FIXED" && val.fixed_amount !== undefined && val.fixed_amount.lte(0)) {
    ctx.addIssue({ code: "custom", message: "fixed_amount must be > 0" });
  }
});

export const PurchaseOrderPaymentTermInputSchema = z.object({
  percent_of_total: PurchasePercentSchema,
  due_date: z.string(), // ISO date, validated like po_date already is
});
```

`PurchasePercentSchema` is a new reusable shared validator (min `0.01`, max
`100`, 2-decimal max) placed alongside the existing
`PurchaseQuantitySchema`/`PurchaseNonnegativeDecimalSchema`/
`PurchaseExchangeRateSchema` bounds validators in the same file — same
pattern, not a one-off.

`RequestPurchaseOrderSchema` gains:
```ts
charges: z.array(PurchaseOrderChargeInputSchema).max(20).optional(),
payment_terms: z.array(PurchaseOrderPaymentTermInputSchema).max(20).optional(),
```
plus a `superRefine` enforcing the payment-terms 100%-sum invariant (§2.6),
mirroring the existing duplicate-check `superRefine`s already on this schema.

`RequestPurchaseOrderAmendSchema` (existing amend request — currently just
`expected_delivery_date`/`reason`/`expected_version`) gains:
```ts
payment_terms: z.array(PurchaseOrderPaymentTermInputSchema).max(20).optional(),
```

New request for the pay action:
```ts
export const RequestPurchaseOrderPaymentTermPaySchema = z.object({
  expected_version: z.number().int(),
});
export type RequestPurchaseOrderPaymentTermPayDTO =
  z.input<typeof RequestPurchaseOrderPaymentTermPaySchema>;
```

### 4.2 Response DTO additions

`ResponsePurchaseOrderSchema` / `ResponsePurchaseOrderDTO` gains:
```ts
subtotal_amount: z.number(),
subtotal_amount_idr: z.number(),
payment_status: z.enum(PurchaseOrderPaymentStatus),
charges: z.array(z.object({
  slug: z.string(),
  label: z.string(),
  charge_type: z.enum(PurchaseOrderChargeType),
  percent_value: z.number().nullable(),
  amount: z.number(),
  amount_idr: z.number(),
})),
payment_terms: z.array(z.object({
  slug: z.string(),
  percent_of_total: z.number(),
  due_date: zDate,
  amount: z.number(),
  amount_idr: z.number(),
  status: z.enum(PurchaseOrderPaymentTermStatus),
  paid_at: zDate.nullable(),
})),
```

No new Param DTO — the pay action reuses `ParamPurchaseOrderSchema`'s
existing `slug` param shape, extended with a second path param `term_slug`
handled the same way any two-segment route already validates
(`param("slug"), param("term_slug")`), consistent with how nested resource
params are already validated elsewhere in this module (no precedent
violation — no other PO sub-resource has its own param file today since
this is the first one; a dedicated `ParamPurchaseOrderPaymentTermSchema`
`{ slug, term_slug }` is added instead of inventing an untyped two-string
tuple, per the existing "Param DTO for every resource" convention).

### 4.3 Query DTO addition

`QueryPurchaseOrderSchema` gains an optional
`payment_status: z.enum(PurchaseOrderPaymentStatus).optional()` filter,
applied only where the caller already filters by category/status today (Open
+ Draft list pages) — used by the `payment_status` column in §5.

## 5. Frontend

**Scope:** create/edit draft flow, PO detail page, amend dialog, and the
list page's filter row. No change to `open-lines` (§ from a prior spec) or
receiving flow.

- **Charges editor** — new component `po-charges-editor.tsx`
  (`features/purchase/po/components/`), used inside the existing create/edit
  draft form (wherever `items[]` is edited today). Row = label input +
  type toggle (Percent/Fixed) + value input; add/remove rows; live-computed
  running subtotal→charges→total breakdown shown beneath, using the same
  rounding rule as the backend (§2.5) so the number the user sees before
  submit matches what the server will persist.
- **Payment terms editor** — new component `po-payment-terms-editor.tsx`,
  used in both the create/edit draft form and the amend dialog
  (`amend-dialog.tsx`). Row = percent input + due-date picker + (in amend
  context only) a read-only badge + disabled inputs for any row whose
  `status = PAID`, matching the backend's PAID-lock rule (§3.3) — the client
  enforces the same lock as a UX affordance, the server remains the source
  of truth. Live percent-sum indicator ("Total: 100%" / "Total: 85%, sisa
  15%") mirrors the backend's 100%-sum invariant client-side before submit.
- **`po.schema.ts` (FE)** — no local `z.object`; imports
  `PurchaseOrderChargeInputSchema`/`PurchaseOrderPaymentTermInputSchema` and
  the extended `RequestPurchaseOrderSchema` directly from `@erp/shared`, per
  F005. Form-only extensions (if any, e.g. a temporary client-side row `id`
  for React list keys) go in a `.extend()` inside `po.form.schema.ts`, not a
  redeclaration.
- **`po.service.ts` (FE)** — new client function
  `payPurchaseOrderPaymentTerm(slug, termSlug, body)` → `PATCH
  /purchase/po/:slug/payment-terms/:termSlug/pay`, same shape as the existing
  `orderPurchaseOrder`/`amendPurchaseOrder` functions.
- **`use.po.ts` (FE)** — new mutation hook `useActionPurchaseOrderPayTerm`
  (name follows F002 — `useAction*` for a mutation hook), explicit
  `useMutation<ResponsePurchaseOrderDTO, ApiClientError,
  RequestPurchaseOrderPaymentTermPayDTO>` generic (F004), same
  `refreshAfterConflict`-on-409 pattern already used by
  `useActionPurchaseOrder`.
- **`po-lines-table.tsx`** — footer extended from a single "Total" row to a
  breakdown: Subtotal → each charge (label + amount) → Grand Total, reusing
  the existing currency-formatting helper.
- **PO detail page** — new payment terms section: table of terms (percent,
  due date, amount, status badge) each with a "Bayar" button, gated by
  `poPermission(category, "pay")`, disabled when the term's `status !==
  "UNPAID"`. PO header shows the aggregate `payment_status` as a badge next
  to the existing `PurchaseOrderStatusBadge`.
- **`po-permissions.ts`** — `PurchaseOrderPermissionAction` gains `"pay"`;
  the per-category `permissions` record gains a `pay` row mapping to
  `PERMISSIONS.purchase.<category>Pay`, mirroring every existing action.
- **`po-filter-dialog.tsx` / list page** — new optional `payment_status`
  filter `<Select>` (UNPAID/PARTIALLY_PAID/PAID), wired the same way the
  existing `status` filter is, sourced from the extended
  `QueryPurchaseOrderDTO`.

## 6. Error Handling

- 400 (Zod) — malformed `charges[]`/`payment_terms[]` shape, percent-sum
  invariant violated, `PurchaseOrderChargeInputSchema` type/value mismatch.
- 400 (`PAID_PAYMENT_TERM_LOCKED`) — amend attempts to alter/remove a `PAID`
  term.
- 400 (`PAYMENT_TERM_ALREADY_PAID`) — pay action retried on an already-paid
  term (idempotency guard).
- 403 (`ForbiddenError`) — actor lacks `purchase:{category}:pay` on the pay
  action; existing `write`/`order` checks unchanged for draft/amend/order.
- 409 (`ConflictError`, `STALE_PURCHASE_ORDER_VERSION`) — pay/amend against a
  stale `expected_version`, same pattern as every other PO action.
- 404 — unknown `slug`/`term_slug` combination (term not found under that
  PO).

## 7. Testing

- **Backend unit** (`apps/api/src/test/purchase/po/`):
  - `calculatePurchaseOrderTotals` with charges: PERCENT charge computed
    from `subtotal_amount` (not cascading onto a prior charge); FIXED charge
    passthrough; multi-charge rounding residual absorbed by the last charge
    by `sort_order`; `assertPurchaseDecimalBounds` rejects a `total_amount`
    (items + charges) over `MAX_DOCUMENT_TOTAL` even when the item subtotal
    alone is under it.
  - Payment-term percent-of-total split: multi-term rounding residual
    absorbed by the last term; rejects a `payment_terms[]` whose percentages
    don't sum to exactly 100.
  - `amendPurchaseOrder` with `payment_terms[]`: accepts edits to `UNPAID`
    terms; rejects any diff against a `PAID` term
    (`PAID_PAYMENT_TERM_LOCKED`); accepts omission (untouched) when the
    field isn't sent at all.
  - New pay-term service function: happy path flips term to `PAID` and
    recomputes aggregate `payment_status` correctly across
    UNPAID→PARTIALLY_PAID→PAID transitions; rejects a second pay on an
    already-`PAID` term; `ConflictError` on stale `expected_version`; row
    lock (`FOR UPDATE`) prevents a double-pay race (two concurrent calls,
    only one succeeds).
  - Charges are immutable after `order` — no service path allows a
    post-order mutation to `PurchaseOrderCharge` rows (assert no such
    function exists / amend ignores a `charges` field even if sent).
- **Backend integration** (`app.request`): full round trip — create draft
  with charges+terms → order → amend payment terms (UNPAID edit succeeds,
  PAID edit 400) → pay a term (200, then repeat pay 400) → assert response
  `payment_status`/`subtotal_amount`/`total_amount` at each step; 403 without
  `pay` permission; 409 on stale version.
- **Frontend** (`apps/web/src/test/purchase/po/`):
  - `po-charges-editor.tsx`: add/remove rows, percent vs fixed toggle,
    running total matches the backend rounding rule for a known fixture set.
  - `po-payment-terms-editor.tsx`: percent-sum indicator; PAID rows render
    read-only/disabled in amend context; editable in create/draft context.
  - Detail page: "Bayar" button hidden/disabled without `pay` permission and
    for non-`UNPAID` terms; `payment_status` badge renders per aggregate
    state.
  - `po-filter-dialog.tsx`: new `payment_status` filter round-trips through
    `QueryPurchaseOrderDTO` the same way `status` already does.

## 8. Non-goals

- No per-line (per-item) charges or taxes — header-level only (per approved
  Decision Summary answer 1).
- No partial payment within a single term — splitting an amount smaller than
  a full term means creating an additional term, not a partial-pay flow.
- No editing of items, prices, or charges via amend — unchanged from today;
  only payment terms gain amend-editability.
- No automatic due-date reminders/notifications for upcoming payment terms —
  out of scope for this design (could be a future addition once `due_date`
  exists as queryable data).
- No renaming of `total_amount`/`total_amount_idr` — they keep meaning
  "grand total," now inclusive of charges, to avoid touching every existing
  consumer (receiving, reporting, PDF export).

## 9. Monorepo Development Flow — Contract-First Fork Point

The fork point is the extended `packages/shared/src/purchase/po/po.schema.ts`
(§4) — new enums, `PurchaseOrderChargeInputSchema`,
`PurchaseOrderPaymentTermInputSchema`, `PurchasePercentSchema`, the extended
`Request`/`Response`/`Query`/`Param` DTOs, and
`RequestPurchaseOrderPaymentTermPaySchema`. Once that file is committed:

- **BE track** (independent): DB migration (new enums, `PurchaseOrder` columns,
  `PurchaseOrderCharge`/`PurchaseOrderPaymentTerm` tables + indexes, gate for
  everything downstream) → `po.service.ts` extensions
  (`calculatePurchaseOrderTotals`/`assertPurchaseDecimalBounds`/
  `orderPurchaseOrder`/`amendPurchaseOrder`, new
  `payPurchaseOrderPaymentTerm` service fn + lock helper) → controller/route
  (new pay endpoint) → RBAC permission keys (`rbac-permissions` skill).
- **FE track** (starts immediately once the schema is committed, does not
  wait for the DB migration or any BE service/controller/route file):
  `po.schema.ts`/`po.form.schema.ts` → `po.service.ts` (new `payPurchaseOrderPaymentTerm`
  client fn) → `use.po.ts` (`useActionPurchaseOrderPayTerm` hook) →
  `po-charges-editor.tsx` / `po-payment-terms-editor.tsx` /
  `po-permissions.ts` (`pay` action) → detail page / amend dialog / list
  filter wiring. FE only imports from `@erp/shared`, never from `apps/api`.
  Split further by sub-track if useful: charges editor (create/draft form)
  is file-disjoint from payment-terms editor + detail-page pay action, so
  those two can run in parallel within the FE track.

## 10. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | All new schemas (`PurchaseOrderChargeInputSchema`, `PurchaseOrderPaymentTermInputSchema`, `PurchasePercentSchema`, extended Request/Response/Query/Param) live in `packages/shared/src/purchase/po/po.schema.ts`; `apps/api`'s `po.schema.ts` only re-exports, per existing pattern. |
| Schema 4-pair + Iron Law (R005) | yes | Extends the existing 4 pairs (Request/Response/Query/Param) in place — no new `RequestCreate*`/`RequestUpdate*` derived export invented for charges/terms; the new pay-action request (`RequestPurchaseOrderPaymentTermPaySchema`) is its own named pair (Request+Param), not a derived variant of the base PO Request. |
| Mutation handler logActivity (R002) | yes | New `PATCH /purchase/po/:slug/payment-terms/:term_slug/pay` controller calls `logActivity`/`logActivityFor`, same as `order`/`amend`/`cancel` handlers today. |
| ≥2 mutations → $transaction (R003) | yes | Pay-term action mutates the term row, the PO row (`payment_status`, `version`), and inserts a `PurchaseOrderChange` row — wrapped in one `prisma.$transaction`, same as `orderPurchaseOrder`/`amendPurchaseOrder`. |
| Single mutation try/catch (R007) | N/A | No new single-mutation endpoint is introduced; every new/changed action (order, amend, pay) is multi-mutation and uses $transaction instead. |
| ApiResponse not c.json (R004) | yes | New pay-action controller returns `ApiResponse.sendSuccess(c, data, 200)`, matching every existing PO action controller. |
| Route default export (R006) | yes | The pay endpoint is added to the existing `po.route.ts` (or a sibling route file following the same module), `export default`-ing the Hono instance, unchanged pattern. |
| DB-isolation — only service touches prisma (D1) | yes | Only `po.service.ts` gains the new `payPurchaseOrderPaymentTerm`/`lockPurchaseOrderPaymentTerm` functions and touches `config/prisma`; controller/route stay thin. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | New logic lives inside the existing `po.{schema,service,controller,route}.ts` files (charges/terms are part of the PO resource, not a new module) — no new cross-feature import, no new layer. |
| Index design (backend-database) | yes | `PurchaseOrder.payment_status` gets `@@index` (used in list `where`); `PurchaseOrderCharge` gets `@@index([po_id])` + `@@unique([po_id, sort_order])`; `PurchaseOrderPaymentTerm` gets `@@index([po_id, status])` + `@@unique([po_id, sort_order])` — all named in §2.2-2.4 with the migration implied. |
| Raw SQL safety (backend-service §B) | yes | New `lockPurchaseOrderPaymentTerm` follows the existing `lockPurchaseOrderItems`/`lockWorkOrders` pattern — parametrized `Prisma.sql` `FOR UPDATE`, typed row result, no raw string interpolation. |
| HTTP status codes (backend-controller-routes) | yes | 200 for pay success; 400 for `PAID_PAYMENT_TERM_LOCKED`/`PAYMENT_TERM_ALREADY_PAID`/Zod validation; 403 `ForbiddenError`; 404 unknown term; 409 `ConflictError` on stale version — §6 enumerates all cases, no manual 500. |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | New service functions/DTOs are fully typed against the Prisma-generated `PurchaseOrderCharge`/`PurchaseOrderPaymentTerm` models and the shared DTOs; no `any`. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | yes | `PurchasePercentSchema` is a strict `z.number()`-based bound (like `PurchaseExchangeRateSchema`), not `z.coerce.number()`; `due_date` follows the existing `po_date` string-then-service-parse convention; Query's new `payment_status` filter is a plain `z.enum(...)`, no coercion needed. |
| Testing — unit + integration (backend-testing) | yes | §7 — unit coverage for totals/rounding/lock-amend rules/pay-term transitions/race safety; integration coverage for the full create→order→amend→pay round trip and every error status. |
| Import pipeline (backend-import-pipeline) | N/A | Not an import feature. |
| Export CSV (backend-export-csv) | N/A | Not an export feature (existing PO PDF/export, if any, is unaffected by this design — out of scope). |

## 11. Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | New editor components/hooks/service functions are typed against the shared DTOs (`PurchaseOrderChargeInputDTO`, `PurchaseOrderPaymentTermInputDTO`, `ResponsePurchaseOrderDTO`); no `any`. |
| Return type `unknown` — use specific DTO (F006) | yes | `useActionPurchaseOrderPayTerm` returns the typed mutation result (`ResponsePurchaseOrderDTO` on success), not `unknown`. |
| Mutation-hook naming (F002) | yes | New hook is named `useActionPurchaseOrderPayTerm`, following the existing `useActionPurchaseOrder` (`useAction*`) convention — not a bare `use[X]`. |
| Component ≤400 lines (F003, advisory) | yes | Charges editor and payment-terms editor are split into two separate focused components rather than one large combined editor, keeping each well under 400 lines. |
| useMutation explicit generic (F004) | yes | `useMutation<ResponsePurchaseOrderDTO, ApiClientError, RequestPurchaseOrderPaymentTermPayDTO>` explicit generic, matching the existing `useActionPurchaseOrder` mutations. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | FE imports `PurchaseOrderChargeInputSchema`/`PurchaseOrderPaymentTermInputSchema`/extended Request/Response schemas directly from `@erp/shared`; any FE-only field (e.g. a client-side list key) goes in `po.form.schema.ts` via `.extend()`, never a redeclared base schema. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | Charges/payment-terms editors convert string inputs (percent, amount, date) to numbers/ISO strings before building the request payload, same boundary-conversion pattern already used by the existing create/edit draft form; no FE-local `z.coerce`. |
| No cross-feature .service.ts import (FS1) | yes | All new files stay inside `features/purchase/po/`. |
| Layer direction (FL1-FL3) | yes | `po.schema.ts` (imports `@erp/shared`) → `po.service.ts` (new `payPurchaseOrderPaymentTerm` fetch fn) → `po.queries.ts`/`use.po.ts` (new hook) → `po-charges-editor.tsx`/`po-payment-terms-editor.tsx`/detail page/amend dialog (components) — no upward imports. |
| Leaf-prefix naming (FN1) | yes | `po-charges-editor.tsx`/`po-payment-terms-editor.tsx` follow the existing `po-lines-table.tsx`/`po-filter-dialog.tsx` naming convention inside `features/purchase/po/components/`; no dotted-compound repeats. |
