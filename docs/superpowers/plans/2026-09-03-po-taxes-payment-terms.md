# PO Additional Charges & Flexible Payment Terms — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add header-level additional charges (percentage or fixed, always positive) and 1~N payment terms (percentage of grand total + absolute due date, paid atomically per term) to the Purchase Order module.

**Architecture:** Two new Prisma child tables (`purchase_order_charges`, `purchase_order_payment_terms`) hang off `PurchaseOrder`, replaced wholesale on every draft save exactly like `PurchaseOrderItem`. `PurchaseOrder` gains `subtotal_amount` / `subtotal_amount_idr` (items only) and keeps `total_amount` as the grand total (subtotal + charges), plus an aggregate `payment_status`. A new `PATCH /purchase/po/:slug/payment-terms/:termSlug/pay` endpoint flips one term to PAID inside a row-locked transaction and recomputes the aggregate. The shared Zod contract in `@erp/shared` is the single fork point; BE and FE build in parallel after it lands.

**Tech Stack:** Bun, Prisma 7 + `@prisma/adapter-pg`, Hono, Zod v4 (`@erp/shared`), React 19 + TanStack Start + TanStack Query, `bun test` (api/shared) and `vitest` (web).

**Spec:** `docs/superpowers/specs/2026-09-03-po-taxes-payment-terms-design.md`

---

## Global Constraints

Every task must respect these. They are gate rules carried from the spec's SOP Compliance sections (§10 backend, §11 frontend).

1. **Contract-First Fork Point.** Task 1–3 (the `@erp/shared` contract) is the **only** real fork point. Once Task 3 is committed, the **BE track (Tasks 4–13)** and the **FE track (Tasks 14–24)** are two *independent parallel* tracks. FE never imports from `apps/api` and must **not** be gated behind the DB migration (Task 4) or `prisma generate`. Task numbers are sequential *within* a track for readability, not a global chain. Within the FE track, Tasks 18 (charges editor) and 19–21 (payment terms + detail) are file-disjoint and may run in parallel. **Task 25 (whole-branch review) is the one task that joins both tracks** — it runs only after Tasks 13 and 24 are both done.
2. **Import direction is downward only.** `route → controller → service → schema`. A service never imports a controller; a schema never imports a service.
3. **`@erp/shared` is the single source of truth for Zod.** `apps/api/.../po.schema.ts` stays a one-line `export *` re-export. No schema is redefined in `apps/api` or `apps/web`.
4. **4-pair export contract.** Every new schema exports its DTO alongside it. Request DTOs use `z.input`; Query/Param/Response DTOs use `z.infer`. **No derived `RequestCreate*` / `RequestUpdate*` exports** (Iron Law) — route-level shaping happens with `.pick()/.required()/.strict()` inside `po.route.ts`.
5. **`z.coerce.*` is banned.** Dates at the boundary use `zDate` from `packages/shared/src/lib/boundary.ts`; query numbers use `zQueryNumber`. JSON request bodies use strict `z.number()`.
6. **Money is `Prisma.Decimal`, 2 dp, HALF_UP.** Always `.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)`. Never `parseFloat` a Decimal for arithmetic.
7. **Optimistic concurrency everywhere.** Every write takes `expected_version`, bumps `version`, and throws `ConflictError(..., "STALE_PURCHASE_ORDER_VERSION")` on mismatch. Every write is inside one `prisma.$transaction` with the PO row locked `FOR UPDATE` first.
8. **Audit trail.** Every state change writes a `PurchaseOrderChange` row inside the same transaction.
9. **RBAC.** The new `pay` action is per-category (`fragrancePay` / `importPay` / `localPay`) on both BE and FE. `is_system` bypass already exists; 403 fixtures must use `is_system: false`.
10. **`ValidationError` cannot carry a custom code** (it hard-codes `"VALIDATION_ERROR"` and returns 422). The spec's 400-with-custom-code errors use **`BadRequestError(message, code)`** instead — `BadRequestError("...", "PAID_PAYMENT_TERM_LOCKED")` and `BadRequestError("...", "PAYMENT_TERM_ALREADY_PAID")`.
11. **`uuid()` not `cuid()`.** The spec's §2.3/§2.4 model sketches show `@default(cuid())`; the existing `PurchaseOrder` and `PurchaseOrderItem` both use `@default(uuid())`. Follow the codebase: `uuid()`.
12. **Rounding residual applies to payment terms only.** Spec §2.5's "last row by `sort_order` absorbs the residual" exists because payment-term percentages must sum to exactly 100% of a fixed grand total. Charges are heterogeneous (PERCENT ∥ FIXED) with no aggregate-sum invariant, so each charge is rounded independently with no residual pass.
13. **`ResponsePurchaseOrderSchema` is parsed on BOTH the detail and the list path** (`mapPurchaseOrderDetail` *and* `mapPurchaseOrderListRow`). Any **required** new response field must be produced by both, or `GET /purchase/po` 500s. `subtotal_amount`, `subtotal_amount_idr` and `payment_status` are required and are threaded through the list query; `charges[]` and `payment_terms[]` are `.optional()` detail-only collections, matching the existing `items`/`receipts`/`timeline` pattern.

### Verification commands

| Package | Test | Check |
|---|---|---|
| `packages/shared` | `bun test` | `bun run gate` (conventions + `tsc --noEmit` + `bun test`) |
| `apps/api` | `NODE_ENV=test bun test --serial` (`bun run test`) | `bun run check` (conventions + arch) |
| `apps/web` | `vitest run` (`bun run test`) | `bun run check` (conventions + arch + typecheck) |

`apps/api` tests need the test DB migrated first: `bun run test:setup` from `apps/api`.

---

## File Structure

### Created

| File | Responsibility |
|---|---|
| `apps/api/prisma/migrations/20260903010000_po_charges_and_payment_terms/migration.sql` | Hand-written DDL: 3 new enums, 2 new tables, 3 new `purchase_orders` columns, 2 new `PurchaseOrderChangeType` values, 1 new index. |
| `apps/web/src/features/purchase/po/components/form/po-charges-editor.tsx` | Draft-form field array for `charges[]` — label, type toggle, percent/fixed input, live resolved amount. |
| `apps/web/src/features/purchase/po/components/form/po-payment-terms-editor.tsx` | Draft-form field array for `payment_terms[]` — percent, due date, live amount, 100 %-sum indicator. |
| `apps/web/src/features/purchase/po/components/po-payment-status-badge.tsx` | Aggregate `payment_status` pill, mirroring `po-status-badge.tsx`. |
| `apps/web/src/features/purchase/po/components/po-payment-terms-card.tsx` | Detail-page read-only term list + per-term "Bayar" button. |
| `apps/api/src/test/purchase/po/po.charges.test.ts` | Service unit tests for charge resolution + totals. |
| `apps/api/src/test/purchase/po/po.payment-terms.test.ts` | Service unit tests for term amounts, residual, pay flow. |
| `apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx` | Charges editor component tests. |
| `apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx` | Payment-terms editor + detail card + pay-button RBAC tests. |

### Modified

| File | Change |
|---|---|
| `packages/shared/src/enums.ts` | 3 new enums (`PurchaseOrderChargeType`, `PurchaseOrderPaymentStatus`, `PurchaseOrderPaymentTermStatus`) in all three parallel blocks; `PurchaseOrderChangeType` gains 2 members. |
| `packages/shared/src/purchase/po/po.schema.ts` | `PurchasePercentSchema`; charge + payment-term input schemas; `RequestPurchaseOrderSchema` extension + 100 %-sum refine; `ParamPurchaseOrderPaymentTermSchema`; `RequestPurchaseOrderPaymentTermPaySchema`; `QueryPurchaseOrderSchema.payment_status`; charge/term response schemas; 2 new timeline union members; `ResponsePurchaseOrderSchema` additions. |
| `packages/shared/src/rbac/permissions.ts` | `fragrancePay` / `importPay` / `localPay` in `CATALOG.purchase`. |
| `apps/api/prisma/schema.prisma` | 3 new enums; `PurchaseOrderChangeType` +2; `PurchaseOrder` +3 columns +2 relations +1 index; 2 new models. |
| `apps/api/src/modules/application/purchase/po/po.service.ts` | Everything in Tasks 5–10. |
| `apps/api/src/modules/application/purchase/po/po.controller.ts` | `payHandler`. |
| `apps/api/src/modules/application/purchase/po/po.route.ts` | `payPermissions`, pay route, `amendSchema` `.pick()` gains `payment_terms`. |
| `apps/web/src/features/purchase/po/po-permissions.ts` | `"pay"` action + 3 permission entries. |
| `apps/web/src/features/purchase/po/po.service.ts` | `payment_status` in `toParams`; `payPurchaseOrderPaymentTerm`. |
| `apps/web/src/features/purchase/po/use.po.ts` | `paymentStatus` table state; `useActionPurchaseOrderPayTerm`. |
| `apps/web/src/features/purchase/po/components/form/po.form.schema.ts` | `charges` / `payment_terms` form arrays + preprocessing. |
| `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts` | Map response `charges`/`payment_terms` back into form values. |
| `apps/web/src/features/purchase/po/components/form/po-editor.tsx` | Mount both editors; grand-total display uses subtotal + charges. |
| `apps/web/src/features/purchase/po/components/po-lines-table.tsx` | Footer: Subtotal → per-charge rows → Grand Total. |
| `apps/web/src/features/purchase/po/components/po-detail.tsx` | Payment-status badge, payment-terms card, `canPay`. |
| `apps/web/src/features/purchase/po/components/po-filter-dialog.tsx` | `payment_status` select. |
| `apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx` | Send `payment_terms[]` on amend; lock PAID rows. |

---

## TRACK 0 — Shared Contract (`packages/shared`) — the fork point

> Tasks 1–3 are strictly sequential and must all land before either track starts.

### TASK 1: Shared enums

**REQUIRED SKILL:** `frontend-schema-dto` (the `@erp/shared` contract layer is shared; `backend-schema-dto` applies equally), plus `backend-type-safety`

**Files:**
- Modify: `packages/shared/src/enums.ts`
- Test: `packages/shared/src/purchase/po/po.schema.test.ts`

`enums.ts` keeps three parallel blocks — a `as const` array, a `z.enum` wrapper, and a `z.infer` DTO type. Every new enum needs an entry in **all three**.

- [ ] **Step 1: Write the failing test**

Append to `packages/shared/src/purchase/po/po.schema.test.ts`:

```ts
import {
    PurchaseOrderChargeTypeEnumSchema,
    PurchaseOrderPaymentStatusEnumSchema,
    PurchaseOrderPaymentTermStatusEnumSchema,
    PurchaseOrderChangeTypeEnumSchema,
} from "../../enums.js";

describe("purchase order charge & payment enums", () => {
    test("charge type accepts PERCENT and FIXED only", () => {
        expect(PurchaseOrderChargeTypeEnumSchema.safeParse("PERCENT").success).toBe(true);
        expect(PurchaseOrderChargeTypeEnumSchema.safeParse("FIXED").success).toBe(true);
        expect(PurchaseOrderChargeTypeEnumSchema.safeParse("DISCOUNT").success).toBe(false);
    });

    test("aggregate payment status has three states", () => {
        for (const value of ["UNPAID", "PARTIALLY_PAID", "PAID"]) {
            expect(PurchaseOrderPaymentStatusEnumSchema.safeParse(value).success).toBe(true);
        }
        expect(PurchaseOrderPaymentStatusEnumSchema.safeParse("OVERDUE").success).toBe(false);
    });

    test("per-term status has two states", () => {
        expect(PurchaseOrderPaymentTermStatusEnumSchema.safeParse("UNPAID").success).toBe(true);
        expect(PurchaseOrderPaymentTermStatusEnumSchema.safeParse("PAID").success).toBe(true);
        expect(PurchaseOrderPaymentTermStatusEnumSchema.safeParse("PARTIALLY_PAID").success).toBe(false);
    });

    test("change type gains the two new audit kinds", () => {
        expect(PurchaseOrderChangeTypeEnumSchema.safeParse("PAYMENT_TERMS_AMENDED").success).toBe(true);
        expect(PurchaseOrderChangeTypeEnumSchema.safeParse("PAYMENT_TERM_PAID").success).toBe(true);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd packages/shared && bun test src/purchase/po/po.schema.test.ts
```

Expected: FAIL — `PurchaseOrderChargeTypeEnumSchema` is not exported from `../../enums.js`.

- [ ] **Step 3: Write minimal implementation**

In the **array block** of `packages/shared/src/enums.ts`, extend the existing change-type array and add three new arrays next to it:

```ts
export const PurchaseOrderChangeType = [
    "ORDERED",
    "AMENDED",
    "REMAINDER_CANCELLED",
    "PAYMENT_TERMS_AMENDED",
    "PAYMENT_TERM_PAID",
] as const;

export const PurchaseOrderChargeType = ["PERCENT", "FIXED"] as const;
export const PurchaseOrderPaymentStatus = ["UNPAID", "PARTIALLY_PAID", "PAID"] as const;
export const PurchaseOrderPaymentTermStatus = ["UNPAID", "PAID"] as const;
```

In the **z.enum block**:

```ts
export const PurchaseOrderChargeTypeEnumSchema = z.enum(PurchaseOrderChargeType);
export const PurchaseOrderPaymentStatusEnumSchema = z.enum(PurchaseOrderPaymentStatus);
export const PurchaseOrderPaymentTermStatusEnumSchema = z.enum(PurchaseOrderPaymentTermStatus);
```

In the **DTO type block**:

```ts
export type PurchaseOrderChargeTypeDTO = z.infer<typeof PurchaseOrderChargeTypeEnumSchema>;
export type PurchaseOrderPaymentStatusDTO = z.infer<typeof PurchaseOrderPaymentStatusEnumSchema>;
export type PurchaseOrderPaymentTermStatusDTO = z.infer<typeof PurchaseOrderPaymentTermStatusEnumSchema>;
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd packages/shared && bun test src/purchase/po/po.schema.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/enums.ts packages/shared/src/purchase/po/po.schema.test.ts
git commit -m "feat(shared): add PO charge and payment enums"
```

---

### TASK 2: Shared PO schema — inputs, params, query

**REQUIRED SKILL:** `frontend-schema-dto` (shared contract layer), plus `backend-type-safety`

**Files:**
- Modify: `packages/shared/src/purchase/po/po.schema.ts`
- Test: `packages/shared/src/purchase/po/po.schema.test.ts`

Insert the new *input* schemas immediately after `PurchaseExchangeRateSchema` (currently ends at line 44) and before `PurchaseOrderItemInputSchema` (line 46), so `RequestPurchaseOrderSchema` at line 110 can reference them.

- [ ] **Step 1: Write the failing test**

Append to `packages/shared/src/purchase/po/po.schema.test.ts`:

```ts
import {
    PurchaseOrderChargeInputSchema,
    PurchaseOrderPaymentTermInputSchema,
    RequestPurchaseOrderSchema,
    RequestPurchaseOrderPaymentTermPaySchema,
    ParamPurchaseOrderPaymentTermSchema,
    QueryPurchaseOrderSchema,
} from "./po.schema.js";

const percentCharge = { label: "PPN", charge_type: "PERCENT", percent_value: 11 };
const fixedCharge = { label: "Ongkir", charge_type: "FIXED", fixed_amount: 250000 };

describe("PurchaseOrderChargeInputSchema", () => {
    test("accepts a percent charge", () => {
        expect(PurchaseOrderChargeInputSchema.safeParse(percentCharge).success).toBe(true);
    });

    test("accepts a fixed charge", () => {
        expect(PurchaseOrderChargeInputSchema.safeParse(fixedCharge).success).toBe(true);
    });

    test("rejects a blank label", () => {
        expect(PurchaseOrderChargeInputSchema.safeParse({ ...percentCharge, label: "   " }).success).toBe(false);
    });

    test("rejects a percent charge without percent_value", () => {
        expect(PurchaseOrderChargeInputSchema.safeParse({ label: "PPN", charge_type: "PERCENT" }).success).toBe(false);
    });

    test("rejects a percent charge carrying fixed_amount", () => {
        expect(
            PurchaseOrderChargeInputSchema.safeParse({ ...percentCharge, fixed_amount: 1000 }).success,
        ).toBe(false);
    });

    test("rejects a fixed charge of zero", () => {
        expect(PurchaseOrderChargeInputSchema.safeParse({ ...fixedCharge, fixed_amount: 0 }).success).toBe(false);
    });
});

describe("PurchaseOrderPaymentTermInputSchema", () => {
    test("accepts a percent + due date term", () => {
        const result = PurchaseOrderPaymentTermInputSchema.safeParse({
            percent_of_total: 30,
            due_date: "2026-10-01",
        });
        expect(result.success).toBe(true);
    });

    test("rejects a term without a due date", () => {
        expect(PurchaseOrderPaymentTermInputSchema.safeParse({ percent_of_total: 30 }).success).toBe(false);
    });

    test("rejects a zero percent", () => {
        expect(
            PurchaseOrderPaymentTermInputSchema.safeParse({ percent_of_total: 0, due_date: "2026-10-01" }).success,
        ).toBe(false);
    });
});

describe("RequestPurchaseOrderSchema payment terms", () => {
    const base = {
        supplier_slug: "sup-1",
        items: [{ rm_slug: "rm-1", ordered_qty: 10, unit_price: 1000 }],
    };

    test("accepts terms summing to exactly 100", () => {
        const result = RequestPurchaseOrderSchema.safeParse({
            ...base,
            payment_terms: [
                { percent_of_total: 30, due_date: "2026-10-01" },
                { percent_of_total: 70, due_date: "2026-11-01" },
            ],
        });
        expect(result.success).toBe(true);
    });

    test("rejects terms summing to less than 100", () => {
        const result = RequestPurchaseOrderSchema.safeParse({
            ...base,
            payment_terms: [{ percent_of_total: 30, due_date: "2026-10-01" }],
        });
        expect(result.success).toBe(false);
    });

    test("accepts an omitted payment_terms array", () => {
        expect(RequestPurchaseOrderSchema.safeParse(base).success).toBe(true);
    });

    test("rejects more than 20 charges", () => {
        const result = RequestPurchaseOrderSchema.safeParse({
            ...base,
            charges: Array.from({ length: 21 }, (_, i) => ({
                label: `c${i}`,
                charge_type: "FIXED",
                fixed_amount: 1,
            })),
        });
        expect(result.success).toBe(false);
    });
});

describe("pay endpoint contract", () => {
    test("pay body needs expected_version", () => {
        expect(RequestPurchaseOrderPaymentTermPaySchema.safeParse({ expected_version: 3 }).success).toBe(true);
        expect(RequestPurchaseOrderPaymentTermPaySchema.safeParse({}).success).toBe(false);
    });

    test("param carries both slugs", () => {
        expect(
            ParamPurchaseOrderPaymentTermSchema.safeParse({ slug: "po-1", term_slug: "pot-1" }).success,
        ).toBe(true);
        expect(ParamPurchaseOrderPaymentTermSchema.safeParse({ slug: "po-1" }).success).toBe(false);
    });

    test("query accepts a payment_status filter", () => {
        const result = QueryPurchaseOrderSchema.safeParse({ payment_status: "UNPAID" });
        expect(result.success).toBe(true);
        expect(QueryPurchaseOrderSchema.safeParse({ payment_status: "OVERDUE" }).success).toBe(false);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd packages/shared && bun test src/purchase/po/po.schema.test.ts
```

Expected: FAIL — `PurchaseOrderChargeInputSchema` is not exported from `./po.schema.js`.

- [ ] **Step 3: Write minimal implementation**

Extend the import on line 2 of `packages/shared/src/purchase/po/po.schema.ts` (it currently imports `zDate, zQueryNumber`) — no change needed, both are already there. Add the enum import alongside the existing enum imports:

```ts
import {
    PurchaseOrderChargeTypeEnumSchema,
    PurchaseOrderPaymentStatusEnumSchema,
    PurchaseOrderPaymentTermStatusEnumSchema,
} from "../../enums.js";
```

Insert **after** `PurchaseExchangeRateSchema` (line 44) and **before** `PurchaseOrderItemInputSchema` (line 46):

```ts
/** 0.01–100.00 with at most 2 decimal places. Percentages are never zero. */
export const PurchasePercentSchema = z
    .number()
    .finite()
    .min(0.01, "Persentase minimal 0.01")
    .max(100, "Persentase maksimal 100")
    .refine((value) => Number.isInteger(Math.round(value * 100)), "Maksimal 2 angka di belakang koma");

/**
 * One header-level additional charge. Always positive — this module has no
 * discounts. PERCENT charges resolve against the item subtotal directly
 * (non-cascading); FIXED charges are taken as-is.
 */
export const PurchaseOrderChargeInputSchema = z
    .object({
        label: z.string().trim().min(1, "Label biaya wajib diisi").max(120),
        charge_type: PurchaseOrderChargeTypeEnumSchema,
        percent_value: PurchasePercentSchema.optional(),
        fixed_amount: PurchaseNonnegativeDecimalSchema.optional(),
    })
    .superRefine((val, ctx) => {
        if (val.charge_type === "PERCENT") {
            if (val.percent_value === undefined) {
                ctx.addIssue({ code: "custom", path: ["percent_value"], message: "Persentase wajib diisi" });
            }
            if (val.fixed_amount !== undefined) {
                ctx.addIssue({ code: "custom", path: ["fixed_amount"], message: "Nominal tetap tidak boleh diisi untuk biaya persentase" });
            }
            return;
        }
        if (val.fixed_amount === undefined || val.fixed_amount <= 0) {
            ctx.addIssue({ code: "custom", path: ["fixed_amount"], message: "Nominal tetap wajib lebih dari 0" });
        }
        if (val.percent_value !== undefined) {
            ctx.addIssue({ code: "custom", path: ["percent_value"], message: "Persentase tidak boleh diisi untuk biaya nominal tetap" });
        }
    });

/** One payment term: a percentage of the PO grand total, due on an absolute date. */
export const PurchaseOrderPaymentTermInputSchema = z.object({
    percent_of_total: PurchasePercentSchema,
    due_date: zDate,
});
```

> `PurchaseNonnegativeDecimalSchema` (line 25) is a module-local `const` and is *not* exported. Both new schemas live in the same file, so no export change is needed. Note it is a plain `z.number()` — the guard is `val.fixed_amount <= 0`, **not** a `Prisma.Decimal` method call.

Extend `RequestPurchaseOrderSchema` (line 110) — add two fields to the object and one `superRefine` after it:

```ts
        charges: z.array(PurchaseOrderChargeInputSchema).max(20, "Maksimal 20 biaya tambahan").optional(),
        payment_terms: z
            .array(PurchaseOrderPaymentTermInputSchema)
            .max(20, "Maksimal 20 termin pembayaran")
            .optional(),
```

and, chained onto the existing `.superRefine(...)` calls:

```ts
    .superRefine((val, ctx) => {
        if (val.payment_terms === undefined || val.payment_terms.length === 0) return;
        // Compare in integer basis points so 33.33 + 33.33 + 33.34 sums exactly.
        const totalBps = val.payment_terms.reduce((sum, term) => sum + Math.round(term.percent_of_total * 100), 0);
        if (totalBps !== 10_000) {
            ctx.addIssue({
                code: "custom",
                path: ["payment_terms"],
                message: "Total persentase termin pembayaran harus tepat 100%",
            });
        }
    })
```

Add, next to `ParamPurchaseOrderSchema` (line ~200):

```ts
export const ParamPurchaseOrderPaymentTermSchema = z.object({
    slug: z.string().min(1),
    term_slug: z.string().min(1),
});
export type ParamPurchaseOrderPaymentTermDTO = z.infer<typeof ParamPurchaseOrderPaymentTermSchema>;

export const RequestPurchaseOrderPaymentTermPaySchema = z.object({
    expected_version: z.number().int(),
});
export type RequestPurchaseOrderPaymentTermPayDTO = z.input<typeof RequestPurchaseOrderPaymentTermPaySchema>;
```

Add to `QueryPurchaseOrderSchema` (line 164):

```ts
    payment_status: PurchaseOrderPaymentStatusEnumSchema.optional(),
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd packages/shared && bun test src/purchase/po/po.schema.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/purchase/po/po.schema.ts packages/shared/src/purchase/po/po.schema.test.ts
git commit -m "feat(shared): add PO charge and payment term input contracts"
```

---

### TASK 3: Shared PO schema — responses, timeline, permissions

**REQUIRED SKILL:** `frontend-schema-dto` (shared contract layer), plus `rbac-permissions` and `backend-type-safety`

**Files:**
- Modify: `packages/shared/src/purchase/po/po.schema.ts`
- Modify: `packages/shared/src/rbac/permissions.ts`
- Test: `packages/shared/src/purchase/po/po.schema.test.ts`

Response schemas for charges and terms must be declared **before** `PurchaseOrderTimelineEntrySchema` (line 241) so nothing forward-references.

- [ ] **Step 1: Write the failing test**

Append to `packages/shared/src/purchase/po/po.schema.test.ts`:

```ts
import {
    PurchaseOrderChargeResponseSchema,
    PurchaseOrderPaymentTermResponseSchema,
    PurchaseOrderTimelineEntrySchema,
    ResponsePurchaseOrderSchema,
} from "./po.schema.js";
import { PERMISSIONS } from "../../rbac/permissions.js";

describe("charge & payment term response shapes", () => {
    test("charge response round-trips", () => {
        const result = PurchaseOrderChargeResponseSchema.safeParse({
            slug: "poc-1",
            label: "PPN",
            charge_type: "PERCENT",
            percent_value: 11,
            amount: 110000,
            amount_idr: 110000,
        });
        expect(result.success).toBe(true);
    });

    test("charge response allows a null percent_value for FIXED", () => {
        const result = PurchaseOrderChargeResponseSchema.safeParse({
            slug: "poc-2",
            label: "Ongkir",
            charge_type: "FIXED",
            percent_value: null,
            amount: 250000,
            amount_idr: 250000,
        });
        expect(result.success).toBe(true);
    });

    test("payment term response round-trips with a null paid_at", () => {
        const result = PurchaseOrderPaymentTermResponseSchema.safeParse({
            slug: "pot-1",
            percent_of_total: 30,
            due_date: "2026-10-01",
            amount: 330000,
            amount_idr: 330000,
            status: "UNPAID",
            paid_at: null,
        });
        expect(result.success).toBe(true);
    });
});

describe("timeline entries", () => {
    test("PAYMENT_TERMS_AMENDED parses", () => {
        const result = PurchaseOrderTimelineEntrySchema.safeParse({
            type: "PAYMENT_TERMS_AMENDED",
            at: "2026-09-03T00:00:00.000Z",
            by: "ops@flamboyan.test",
            reason: "reschedule",
            term_count: 3,
        });
        expect(result.success).toBe(true);
    });

    test("PAYMENT_TERM_PAID parses", () => {
        const result = PurchaseOrderTimelineEntrySchema.safeParse({
            type: "PAYMENT_TERM_PAID",
            at: "2026-09-03T00:00:00.000Z",
            by: "ops@flamboyan.test",
            term_slug: "pot-1",
            amount: 330000,
        });
        expect(result.success).toBe(true);
    });
});

describe("ResponsePurchaseOrderSchema additions", () => {
    const listRow = {
        slug: "po-1",
        po_number: "PO/2026/0001",
        category: "LOCAL",
        status: "ORDERED",
        po_date: "2026-09-01T00:00:00.000Z",
        currency: "IDR",
        subtotal_amount: 1000000,
        subtotal_amount_idr: 1000000,
        total_amount: 1110000,
        total_amount_idr: 1110000,
        payment_status: "UNPAID",
        version: 1,
    };

    test("list rows parse without charges or payment_terms", () => {
        const result = ResponsePurchaseOrderSchema.safeParse({ ...listRow });
        // Other required fields already existed; assert only that the new
        // collections are not what fails.
        const issuePaths = result.success ? [] : result.error.issues.map((i) => i.path.join("."));
        expect(issuePaths).not.toContain("charges");
        expect(issuePaths).not.toContain("payment_terms");
    });

    test("payment_status is required", () => {
        const { payment_status: _omit, ...withoutStatus } = listRow;
        const result = ResponsePurchaseOrderSchema.safeParse(withoutStatus);
        const issuePaths = result.success ? [] : result.error.issues.map((i) => i.path.join("."));
        expect(issuePaths).toContain("payment_status");
    });
});

describe("pay permissions", () => {
    test("each PO category has a pay key", () => {
        expect(PERMISSIONS.purchase.fragrancePay).toBe("purchase:po:fragrance:pay");
        expect(PERMISSIONS.purchase.importPay).toBe("purchase:po:import:pay");
        expect(PERMISSIONS.purchase.localPay).toBe("purchase:po:local:pay");
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd packages/shared && bun test src/purchase/po/po.schema.test.ts
```

Expected: FAIL — `PurchaseOrderChargeResponseSchema` is not exported.

- [ ] **Step 3: Write minimal implementation**

Insert into `packages/shared/src/purchase/po/po.schema.ts` **after** `PurchaseOrderItemResponseSchema` (ends line 240) and **before** `PurchaseOrderTimelineEntrySchema` (line 241):

```ts
export const PurchaseOrderChargeResponseSchema = z
    .object({
        slug: z.string(),
        label: z.string(),
        charge_type: PurchaseOrderChargeTypeEnumSchema,
        /** Null for FIXED charges — the percentage is not applicable. */
        percent_value: z.number().nullable(),
        amount: z.number(),
        amount_idr: z.number(),
    })
    .strict();
export type PurchaseOrderChargeResponseDTO = z.infer<typeof PurchaseOrderChargeResponseSchema>;

export const PurchaseOrderPaymentTermResponseSchema = z
    .object({
        slug: z.string(),
        percent_of_total: z.number(),
        due_date: zDate,
        amount: z.number(),
        amount_idr: z.number(),
        status: PurchaseOrderPaymentTermStatusEnumSchema,
        paid_at: zDate.nullable(),
    })
    .strict();
export type PurchaseOrderPaymentTermResponseDTO = z.infer<typeof PurchaseOrderPaymentTermResponseSchema>;
```

Add two members to the `PurchaseOrderTimelineEntrySchema` discriminated union (line 241–287), after the existing `REMAINDER_CANCELLED` member:

```ts
    z.object({
        type: z.literal("PAYMENT_TERMS_AMENDED"),
        at: zDate,
        by: z.string(),
        reason: z.string(),
        term_count: z.number().int(),
    }),
    z.object({
        type: z.literal("PAYMENT_TERM_PAID"),
        at: zDate,
        by: z.string(),
        term_slug: z.string(),
        amount: z.number(),
    }),
```

Add to `ResponsePurchaseOrderSchema` (line 320–358) — three **required** aggregate fields alongside `total_amount`:

```ts
    subtotal_amount: z.number(),
    subtotal_amount_idr: z.number(),
    payment_status: PurchaseOrderPaymentStatusEnumSchema,
```

and two **optional** detail-only collections, beside the existing `items` / `receipts` / `timeline`:

```ts
    // Detail-only collections: the list endpoint omits them to keep its payload
    // and its aggregate-only SQL unchanged.
    charges: z.array(PurchaseOrderChargeResponseSchema).optional(),
    payment_terms: z.array(PurchaseOrderPaymentTermResponseSchema).optional(),
```

In `packages/shared/src/rbac/permissions.ts`, add one entry per category inside `CATALOG.purchase`, matching the existing shape:

```ts
        fragrancePay: {
            key: "purchase:po:fragrance:pay",
            description: "Bayar termin Purchase Order fragrance",
            group: "Purchase Order — Fragrance",
        },
        importPay: {
            key: "purchase:po:import:pay",
            description: "Bayar termin Purchase Order import",
            group: "Purchase Order — Import",
        },
        localPay: {
            key: "purchase:po:local:pay",
            description: "Bayar termin Purchase Order local",
            group: "Purchase Order — Local",
        },
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd packages/shared && bun test src/purchase/po/po.schema.test.ts && bun run gate
```

Expected: PASS, and `gate` (conventions + `tsc --noEmit` + tests) clean.

- [ ] **Step 5: Commit — this is the fork point**

```bash
git add packages/shared/src
git commit -m "feat(shared): add PO charge/payment response contract and pay permissions"
```

> **FORK POINT REACHED.** Tasks 4–13 (BE) and Tasks 14–24 (FE) now run in parallel. FE does **not** wait for Task 4.

---

## TRACK 1 — Backend (`apps/api`)

> Starts as soon as Task 3 is committed. Tasks 4 → 13 are sequential within this track.

### TASK 4: Prisma schema + migration

**REQUIRED SKILL:** `backend-database`

**Files:**
- Modify: `apps/api/prisma/schema.prisma:33-56` (enum block), `:804-841` (`model PurchaseOrder`)
- Create: `apps/api/prisma/migrations/20260903010000_po_charges_and_payment_terms/migration.sql`

Migrations in this repo are **hand-written** `migration.sql` files. The folder timestamp must sort after the current latest, `20260831010000_remove_legacy_po_permission_keys`.

- [ ] **Step 1: Extend `schema.prisma` enums**

In the enum block (lines 33–56), extend `PurchaseOrderChangeType` and add three enums:

```prisma
enum PurchaseOrderChangeType {
  ORDERED
  AMENDED
  REMAINDER_CANCELLED
  PAYMENT_TERMS_AMENDED
  PAYMENT_TERM_PAID
}

enum PurchaseOrderChargeType {
  PERCENT
  FIXED
}

enum PurchaseOrderPaymentStatus {
  UNPAID
  PARTIALLY_PAID
  PAID
}

enum PurchaseOrderPaymentTermStatus {
  UNPAID
  PAID
}
```

- [ ] **Step 2: Extend `model PurchaseOrder`**

Add three columns next to `total_amount` / `total_amount_idr`, two relations next to `items`, and one index:

```prisma
  subtotal_amount            Decimal                    @default(0) @db.Decimal(18, 2)
  subtotal_amount_idr        Decimal                    @default(0) @db.Decimal(18, 2)
  payment_status             PurchaseOrderPaymentStatus @default(UNPAID)

  charges       PurchaseOrderCharge[]
  payment_terms PurchaseOrderPaymentTerm[]

  @@index([payment_status, po_date])
```

- [ ] **Step 3: Add the two models**

Append after `model PurchaseOrderItem`:

```prisma
model PurchaseOrderCharge {
  id           String                  @id @default(uuid())
  slug         String                  @unique
  po_id        String
  label        String                  @db.VarChar(120)
  charge_type  PurchaseOrderChargeType
  percent_value Decimal?               @db.Decimal(6, 2)
  amount       Decimal                 @db.Decimal(18, 2)
  amount_idr   Decimal                 @db.Decimal(18, 2)
  sort_order   Int
  created_at   DateTime                @default(now())
  updated_at   DateTime                @updatedAt

  po PurchaseOrder @relation(fields: [po_id], references: [id], onDelete: Cascade)

  @@unique([po_id, sort_order])
  @@index([po_id])
  @@map("purchase_order_charges")
}

model PurchaseOrderPaymentTerm {
  id               String                        @id @default(uuid())
  slug             String                        @unique
  po_id            String
  percent_of_total Decimal                       @db.Decimal(6, 2)
  due_date         DateTime                      @db.Date
  amount           Decimal                       @db.Decimal(18, 2)
  amount_idr       Decimal                       @db.Decimal(18, 2)
  status           PurchaseOrderPaymentTermStatus @default(UNPAID)
  paid_at          DateTime?
  paid_by          String?
  sort_order       Int
  created_at       DateTime                      @default(now())
  updated_at       DateTime                      @updatedAt

  po PurchaseOrder @relation(fields: [po_id], references: [id], onDelete: Cascade)

  @@unique([po_id, sort_order])
  @@index([po_id])
  @@index([status, due_date])
  @@map("purchase_order_payment_terms")
}
```

> `onDelete: Cascade` (not `Restrict` like `PurchaseOrderItem`) — charges and terms have no downstream FK dependents, so a draft delete can drop them directly and `replaceDraft` needs no ordered pre-delete of allocations.

- [ ] **Step 4: Write the migration SQL**

Create `apps/api/prisma/migrations/20260903010000_po_charges_and_payment_terms/migration.sql`:

```sql
-- New enums
CREATE TYPE "PurchaseOrderChargeType" AS ENUM ('PERCENT', 'FIXED');
CREATE TYPE "PurchaseOrderPaymentStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID');
CREATE TYPE "PurchaseOrderPaymentTermStatus" AS ENUM ('UNPAID', 'PAID');

-- Extend the audit change type
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE IF NOT EXISTS 'PAYMENT_TERMS_AMENDED';
ALTER TYPE "PurchaseOrderChangeType" ADD VALUE IF NOT EXISTS 'PAYMENT_TERM_PAID';

-- Header aggregates. Existing rows have no charges, so subtotal == total.
ALTER TABLE "purchase_orders"
  ADD COLUMN "subtotal_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN "subtotal_amount_idr" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN "payment_status" "PurchaseOrderPaymentStatus" NOT NULL DEFAULT 'UNPAID';

UPDATE "purchase_orders"
SET "subtotal_amount" = "total_amount",
    "subtotal_amount_idr" = "total_amount_idr";

CREATE INDEX "purchase_orders_payment_status_po_date_idx"
  ON "purchase_orders" ("payment_status", "po_date");

-- Charges
CREATE TABLE "purchase_order_charges" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "po_id" TEXT NOT NULL,
  "label" VARCHAR(120) NOT NULL,
  "charge_type" "PurchaseOrderChargeType" NOT NULL,
  "percent_value" DECIMAL(6,2),
  "amount" DECIMAL(18,2) NOT NULL,
  "amount_idr" DECIMAL(18,2) NOT NULL,
  "sort_order" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "purchase_order_charges_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "purchase_order_charges_slug_key" ON "purchase_order_charges" ("slug");
CREATE UNIQUE INDEX "purchase_order_charges_po_id_sort_order_key" ON "purchase_order_charges" ("po_id", "sort_order");
CREATE INDEX "purchase_order_charges_po_id_idx" ON "purchase_order_charges" ("po_id");

ALTER TABLE "purchase_order_charges"
  ADD CONSTRAINT "purchase_order_charges_po_id_fkey"
  FOREIGN KEY ("po_id") REFERENCES "purchase_orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Payment terms
CREATE TABLE "purchase_order_payment_terms" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "po_id" TEXT NOT NULL,
  "percent_of_total" DECIMAL(6,2) NOT NULL,
  "due_date" DATE NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "amount_idr" DECIMAL(18,2) NOT NULL,
  "status" "PurchaseOrderPaymentTermStatus" NOT NULL DEFAULT 'UNPAID',
  "paid_at" TIMESTAMP(3),
  "paid_by" TEXT,
  "sort_order" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "purchase_order_payment_terms_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "purchase_order_payment_terms_slug_key" ON "purchase_order_payment_terms" ("slug");
CREATE UNIQUE INDEX "purchase_order_payment_terms_po_id_sort_order_key" ON "purchase_order_payment_terms" ("po_id", "sort_order");
CREATE INDEX "purchase_order_payment_terms_po_id_idx" ON "purchase_order_payment_terms" ("po_id");
CREATE INDEX "purchase_order_payment_terms_status_due_date_idx" ON "purchase_order_payment_terms" ("status", "due_date");

ALTER TABLE "purchase_order_payment_terms"
  ADD CONSTRAINT "purchase_order_payment_terms_po_id_fkey"
  FOREIGN KEY ("po_id") REFERENCES "purchase_orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

> `ALTER TYPE ... ADD VALUE` cannot run in the same transaction as a statement that *uses* the new value in PostgreSQL < 12. Nothing in this migration uses the new change-type values, so a single migration file is safe.

- [ ] **Step 5: Apply and generate**

```bash
cd apps/api
bunx prisma generate
DATABASE_URL="postgresql://Flamboyan@localhost:5432/flamboyan_test?schema=public" bunx prisma migrate deploy
```

Expected: `2 migrations found` … `The following migration(s) have been applied` listing `20260903010000_po_charges_and_payment_terms`.

- [ ] **Step 6: Verify the schema is valid**

```bash
cd apps/api && bunx prisma validate
```

Expected: `The schema at prisma/schema.prisma is valid 🚀`.

- [ ] **Step 7: Commit**

```bash
git add apps/api/prisma
git commit -m "feat(purchase): add PO charge and payment term tables"
```

---

### TASK 5: Charge & payment-term calculation helpers

**REQUIRED SKILL:** `backend-service`, plus `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:213-261`
- Test: `apps/api/src/test/purchase/po/po.charges.test.ts` (create)

`calculatePurchaseOrderTotals` currently returns `{ totalAmount, totalAmountIdr }` from items alone. It becomes the *subtotal* producer and gains a charges pass.

- [ ] **Step 1: Write the failing test**

Create `apps/api/src/test/purchase/po/po.charges.test.ts`:

```ts
import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import {
    calculatePurchaseOrderCharges,
    calculatePurchaseOrderTotals,
} from "../../../modules/application/purchase/po/po.service.js";

const d = (value: string): Prisma.Decimal => new Prisma.Decimal(value);
const lines = [
    { orderedQty: d("10"), unitPrice: d("1000") },
    { orderedQty: d("5"), unitPrice: d("2000") },
];

describe("calculatePurchaseOrderCharges", () => {
    test("resolves a percent charge against the subtotal", () => {
        const result = calculatePurchaseOrderCharges(d("20000.00"), d("1"), [
            { label: "PPN", charge_type: "PERCENT", percent_value: 11 },
        ]);
        expect(result.charges[0]?.amount.toFixed(2)).toBe("2200.00");
        expect(result.chargeTotal.toFixed(2)).toBe("2200.00");
    });

    test("resolves a fixed charge as-is", () => {
        const result = calculatePurchaseOrderCharges(d("20000.00"), d("1"), [
            { label: "Ongkir", charge_type: "FIXED", fixed_amount: 250 },
        ]);
        expect(result.charges[0]?.amount.toFixed(2)).toBe("250.00");
        expect(result.charges[0]?.percentValue).toBeNull();
    });

    test("percent charges never cascade — each one uses the raw subtotal", () => {
        const result = calculatePurchaseOrderCharges(d("1000.00"), d("1"), [
            { label: "A", charge_type: "PERCENT", percent_value: 10 },
            { label: "B", charge_type: "PERCENT", percent_value: 10 },
        ]);
        expect(result.charges[0]?.amount.toFixed(2)).toBe("100.00");
        expect(result.charges[1]?.amount.toFixed(2)).toBe("100.00");
        expect(result.chargeTotal.toFixed(2)).toBe("200.00");
    });

    test("rounds each charge to 2dp HALF_UP independently", () => {
        const result = calculatePurchaseOrderCharges(d("333.33"), d("1"), [
            { label: "PPN", charge_type: "PERCENT", percent_value: 11 },
        ]);
        // 333.33 * 0.11 = 36.6663 -> 36.67
        expect(result.charges[0]?.amount.toFixed(2)).toBe("36.67");
    });

    test("multiplies amount_idr by the exchange rate", () => {
        const result = calculatePurchaseOrderCharges(d("100.00"), d("16000"), [
            { label: "Freight", charge_type: "FIXED", fixed_amount: 10 },
        ]);
        expect(result.charges[0]?.amountIdr.toFixed(2)).toBe("160000.00");
    });

    test("returns zero totals for an empty charge list", () => {
        const result = calculatePurchaseOrderCharges(d("100.00"), d("1"), []);
        expect(result.charges).toHaveLength(0);
        expect(result.chargeTotal.toFixed(2)).toBe("0.00");
    });
});

describe("calculatePurchaseOrderTotals", () => {
    test("subtotal is items only; total adds charges", () => {
        const totals = calculatePurchaseOrderTotals(lines, d("1"), [
            { label: "PPN", charge_type: "PERCENT", percent_value: 10 },
        ]);
        expect(totals.subtotalAmount.toFixed(2)).toBe("20000.00");
        expect(totals.totalAmount.toFixed(2)).toBe("22000.00");
    });

    test("total equals subtotal when there are no charges", () => {
        const totals = calculatePurchaseOrderTotals(lines, d("1"), []);
        expect(totals.subtotalAmount.toFixed(2)).toBe("20000.00");
        expect(totals.totalAmount.toFixed(2)).toBe("20000.00");
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.charges.test.ts
```

Expected: FAIL — `calculatePurchaseOrderCharges` is not exported from `po.service.js`.

- [ ] **Step 3: Write minimal implementation**

Replace `calculatePurchaseOrderTotals` (lines 213–233) and add the charge helper above it:

```ts
const round2 = (value: Prisma.Decimal): Prisma.Decimal =>
    value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

export type ChargeInput = {
    label: string;
    charge_type: "PERCENT" | "FIXED";
    percent_value?: number | undefined;
    fixed_amount?: number | undefined;
};

export type ResolvedCharge = {
    label: string;
    chargeType: "PERCENT" | "FIXED";
    percentValue: Prisma.Decimal | null;
    amount: Prisma.Decimal;
    amountIdr: Prisma.Decimal;
    sortOrder: number;
};

/**
 * Resolves each charge against the item subtotal. Percentages are
 * non-cascading: every PERCENT charge multiplies the raw subtotal, never a
 * running total. Each charge rounds independently — there is no aggregate-sum
 * invariant here, so no residual pass (contrast payment terms).
 */
export const calculatePurchaseOrderCharges = (
    subtotal: Prisma.Decimal,
    exchangeRate: Prisma.Decimal,
    charges: ChargeInput[],
): { charges: ResolvedCharge[]; chargeTotal: Prisma.Decimal; chargeTotalIdr: Prisma.Decimal } => {
    const resolved = charges.map((charge, index): ResolvedCharge => {
        const percentValue =
            charge.charge_type === "PERCENT" && charge.percent_value !== undefined
                ? new Prisma.Decimal(charge.percent_value)
                : null;
        const amount = round2(
            percentValue === null
                ? new Prisma.Decimal(charge.fixed_amount ?? 0)
                : subtotal.mul(percentValue).div(100),
        );
        return {
            label: charge.label.trim(),
            chargeType: charge.charge_type,
            percentValue,
            amount,
            amountIdr: round2(amount.mul(exchangeRate)),
            sortOrder: index,
        };
    });

    return {
        charges: resolved,
        chargeTotal: round2(resolved.reduce((sum, c) => sum.add(c.amount), new Prisma.Decimal(0))),
        chargeTotalIdr: round2(resolved.reduce((sum, c) => sum.add(c.amountIdr), new Prisma.Decimal(0))),
    };
};

export const calculatePurchaseOrderTotals = (
    lines: { orderedQty: Prisma.Decimal; unitPrice: Prisma.Decimal }[],
    exchangeRate: Prisma.Decimal,
    charges: ChargeInput[] = [],
): {
    subtotalAmount: Prisma.Decimal;
    subtotalAmountIdr: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
    totalAmountIdr: Prisma.Decimal;
    resolvedCharges: ResolvedCharge[];
} => {
    const subtotalAmount = round2(
        lines.reduce((sum, line) => sum.add(line.orderedQty.mul(line.unitPrice)), new Prisma.Decimal(0)),
    );
    const subtotalAmountIdr = round2(subtotalAmount.mul(exchangeRate));
    const charge = calculatePurchaseOrderCharges(subtotalAmount, exchangeRate, charges);

    return {
        subtotalAmount,
        subtotalAmountIdr,
        totalAmount: round2(subtotalAmount.add(charge.chargeTotal)),
        totalAmountIdr: round2(subtotalAmountIdr.add(charge.chargeTotalIdr)),
        resolvedCharges: charge.charges,
    };
};
```

The `charges` parameter defaults to `[]`, so every existing `calculatePurchaseOrderTotals(lines, rate)` call site keeps compiling — but each one now returns `subtotalAmount` too, and callers that persist totals must be updated (Tasks 8–10).

Extend `assertPurchaseDecimalBounds` (lines 235–261) to bound the **grand** total, not just items:

```ts
export const assertPurchaseDecimalBounds = ({
    lines,
    exchangeRate,
    charges = [],
}: {
    lines: { orderedQty: Prisma.Decimal; unitPrice: Prisma.Decimal }[];
    exchangeRate: Prisma.Decimal;
    charges?: ChargeInput[];
}): void => {
    // ...existing exchange-rate bound check unchanged...
    const totals = calculatePurchaseOrderTotals(lines, exchangeRate, charges);
    if (totals.totalAmount.gt(MAX_DOCUMENT_TOTAL) || totals.totalAmountIdr.gt(MAX_DOCUMENT_TOTAL)) {
        throw new ValidationError("Total Purchase Order melebihi batas yang diizinkan");
    }
};
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.charges.test.ts
```

Expected: PASS (12 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.charges.test.ts
git commit -m "feat(purchase): resolve PO additional charges into totals"
```

---

### TASK 6: Payment-term amount calculation with residual

**REQUIRED SKILL:** `backend-service`, plus `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` (next to Task 5's helpers)
- Test: `apps/api/src/test/purchase/po/po.payment-terms.test.ts` (create)

Payment-term percentages sum to exactly 100 %, so their amounts must sum to exactly the grand total. Every term but the last rounds normally; the **last term by `sort_order` absorbs the residual**.

- [ ] **Step 1: Write the failing test**

Create `apps/api/src/test/purchase/po/po.payment-terms.test.ts`:

```ts
import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { calculatePurchaseOrderPaymentTerms } from "../../../modules/application/purchase/po/po.service.js";

const d = (value: string): Prisma.Decimal => new Prisma.Decimal(value);
const dueDate = new Date("2026-10-01T00:00:00.000Z");

describe("calculatePurchaseOrderPaymentTerms", () => {
    test("splits a clean total across two terms", () => {
        const terms = calculatePurchaseOrderPaymentTerms(d("1000.00"), d("1"), [
            { percent_of_total: 30, due_date: dueDate },
            { percent_of_total: 70, due_date: dueDate },
        ]);
        expect(terms.map((t) => t.amount.toFixed(2))).toEqual(["300.00", "700.00"]);
    });

    test("the last term absorbs the rounding residual", () => {
        // 100.00 split three ways: 33.33 + 33.33 + 33.34
        const terms = calculatePurchaseOrderPaymentTerms(d("100.00"), d("1"), [
            { percent_of_total: 33.33, due_date: dueDate },
            { percent_of_total: 33.33, due_date: dueDate },
            { percent_of_total: 33.34, due_date: dueDate },
        ]);
        expect(terms.map((t) => t.amount.toFixed(2))).toEqual(["33.33", "33.33", "33.34"]);
        const sum = terms.reduce((acc, t) => acc.add(t.amount), new Prisma.Decimal(0));
        expect(sum.toFixed(2)).toBe("100.00");
    });

    test("term amounts always sum to the grand total exactly", () => {
        const terms = calculatePurchaseOrderPaymentTerms(d("1000.01"), d("1"), [
            { percent_of_total: 33.33, due_date: dueDate },
            { percent_of_total: 33.33, due_date: dueDate },
            { percent_of_total: 33.34, due_date: dueDate },
        ]);
        const sum = terms.reduce((acc, t) => acc.add(t.amount), new Prisma.Decimal(0));
        expect(sum.toFixed(2)).toBe("1000.01");
    });

    test("idr amounts also sum to the idr grand total exactly", () => {
        const terms = calculatePurchaseOrderPaymentTerms(d("100.00"), d("16000"), [
            { percent_of_total: 33.33, due_date: dueDate },
            { percent_of_total: 33.33, due_date: dueDate },
            { percent_of_total: 33.34, due_date: dueDate },
        ]);
        const sum = terms.reduce((acc, t) => acc.add(t.amountIdr), new Prisma.Decimal(0));
        expect(sum.toFixed(2)).toBe("1600000.00");
    });

    test("assigns sequential sort orders and keeps due dates", () => {
        const terms = calculatePurchaseOrderPaymentTerms(d("100.00"), d("1"), [
            { percent_of_total: 50, due_date: dueDate },
            { percent_of_total: 50, due_date: dueDate },
        ]);
        expect(terms.map((t) => t.sortOrder)).toEqual([0, 1]);
        expect(terms[0]?.dueDate.toISOString()).toBe(dueDate.toISOString());
    });

    test("returns an empty array for no terms", () => {
        expect(calculatePurchaseOrderPaymentTerms(d("100.00"), d("1"), [])).toHaveLength(0);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.payment-terms.test.ts
```

Expected: FAIL — `calculatePurchaseOrderPaymentTerms` is not exported.

- [ ] **Step 3: Write minimal implementation**

Add below `calculatePurchaseOrderTotals`:

```ts
export type PaymentTermInput = { percent_of_total: number; due_date: Date };

export type ResolvedPaymentTerm = {
    percentOfTotal: Prisma.Decimal;
    dueDate: Date;
    amount: Prisma.Decimal;
    amountIdr: Prisma.Decimal;
    sortOrder: number;
};

/**
 * Splits the grand total across terms whose percentages sum to exactly 100.
 * Every term but the last rounds normally; the last term by sort order absorbs
 * the residual so the amounts sum to the grand total to the cent.
 */
export const calculatePurchaseOrderPaymentTerms = (
    totalAmount: Prisma.Decimal,
    exchangeRate: Prisma.Decimal,
    terms: PaymentTermInput[],
): ResolvedPaymentTerm[] => {
    if (terms.length === 0) return [];
    const totalAmountIdr = round2(totalAmount.mul(exchangeRate));

    let allocated = new Prisma.Decimal(0);
    let allocatedIdr = new Prisma.Decimal(0);

    return terms.map((term, index): ResolvedPaymentTerm => {
        const percentOfTotal = new Prisma.Decimal(term.percent_of_total);
        const isLast = index === terms.length - 1;
        const amount = isLast
            ? totalAmount.sub(allocated)
            : round2(totalAmount.mul(percentOfTotal).div(100));
        const amountIdr = isLast
            ? totalAmountIdr.sub(allocatedIdr)
            : round2(totalAmountIdr.mul(percentOfTotal).div(100));
        allocated = allocated.add(amount);
        allocatedIdr = allocatedIdr.add(amountIdr);

        return { percentOfTotal, dueDate: term.due_date, amount, amountIdr, sortOrder: index };
    });
};
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.payment-terms.test.ts
```

Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.payment-terms.test.ts
git commit -m "feat(purchase): split PO grand total across payment terms"
```

---

### TASK 7: Row lock, columns, and RBAC action for `pay`

**REQUIRED SKILL:** `backend-service` and `rbac-permissions`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:307-365` (columns + lock helpers) and the `PurchaseOrderAction` / `PURCHASE_ORDER_PERMISSIONS` block

- [ ] **Step 1: Write the failing test**

Append to `apps/api/src/test/purchase/po/po.payment-terms.test.ts`:

```ts
import { PURCHASE_ORDER_PERMISSIONS } from "../../../modules/application/purchase/po/po.service.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";

describe("pay permission map", () => {
    test("every category maps to its own pay key", () => {
        expect(PURCHASE_ORDER_PERMISSIONS.pay).toEqual({
            FRAGRANCE: PERMISSIONS.purchase.fragrancePay,
            IMPORT: PERMISSIONS.purchase.importPay,
            LOCAL: PERMISSIONS.purchase.localPay,
        });
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.payment-terms.test.ts
```

Expected: FAIL — `PURCHASE_ORDER_PERMISSIONS.pay` is `undefined`.

- [ ] **Step 3: Write minimal implementation**

Extend the action union and permission map:

```ts
export type PurchaseOrderAction = "read" | "write" | "delete" | "order" | "receive" | "reverse" | "pay";

export const PURCHASE_ORDER_PERMISSIONS: Record<
    PurchaseOrderAction,
    Record<PurchaseOrderCategory, PermissionKey>
> = {
    // ...existing entries unchanged...
    pay: {
        FRAGRANCE: PERMISSIONS.purchase.fragrancePay,
        IMPORT: PERMISSIONS.purchase.importPay,
        LOCAL: PERMISSIONS.purchase.localPay,
    },
};
```

Extend `PURCHASE_ORDER_COLUMNS` (lines 307–313) so the locked row carries the new aggregates:

```ts
const PURCHASE_ORDER_COLUMNS = `
    po.id, po.slug, po.po_number, po.status, po.version, po.supplier_id,
    po.currency, po.exchange_rate, po.po_date, po.expected_delivery_date,
    po.subtotal_amount, po.subtotal_amount_idr,
    po.total_amount, po.total_amount_idr, po.payment_status
`;
```

Extend `LockedPurchaseOrderRow` with the matching fields:

```ts
    subtotal_amount: Prisma.Decimal;
    subtotal_amount_idr: Prisma.Decimal;
    payment_status: "UNPAID" | "PARTIALLY_PAID" | "PAID";
```

Add the term lock helper, modeled on `lockPurchaseOrderItems` (lines 353–365):

```ts
const PURCHASE_ORDER_PAYMENT_TERM_COLUMNS = `
    id, slug, po_id, percent_of_total, due_date, amount, amount_idr,
    status, paid_at, paid_by, sort_order
`;

type LockedPurchaseOrderPaymentTermRow = {
    id: string;
    slug: string;
    po_id: string;
    percent_of_total: Prisma.Decimal;
    due_date: Date;
    amount: Prisma.Decimal;
    amount_idr: Prisma.Decimal;
    status: "UNPAID" | "PAID";
    paid_at: Date | null;
    paid_by: string | null;
    sort_order: number;
};

const lockPurchaseOrderPaymentTerm = async (
    tx: Prisma.TransactionClient,
    poId: string,
    termSlug: string,
): Promise<LockedPurchaseOrderPaymentTermRow | null> => {
    const rows = await tx.$queryRawUnsafe<LockedPurchaseOrderPaymentTermRow[]>(
        `SELECT ${PURCHASE_ORDER_PAYMENT_TERM_COLUMNS}
         FROM purchase_order_payment_terms
         WHERE po_id = $1 AND slug = $2
         FOR UPDATE`,
        poId,
        termSlug,
    );
    return rows[0] ?? null;
};
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.payment-terms.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.payment-terms.test.ts
git commit -m "feat(purchase): add pay permission and payment term row lock"
```

---

### TASK 8: Persist charges and terms on draft create/replace

**REQUIRED SKILL:** `backend-service`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:756-778` (`PurchaseOrderDraftInput`), `:1612-1716` (`createDraft`), `:2204-2361` (`replaceDraft`)
- Test: `apps/api/src/test/purchase/po/po.service.test.ts`

`charges[]` and `payment_terms[]` are replaced wholesale on every draft save, exactly like items.

- [ ] **Step 1: Write the failing test**

Append to `apps/api/src/test/purchase/po/po.service.test.ts`:

```ts
describe("draft charges and payment terms", () => {
    test("createDraft persists charges with resolved amounts", async () => {
        const po = await createDraft(
            {
                supplier_slug: LOCAL_SUPPLIER_SLUG,
                po_date: inMonth(0, 1),
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, unit_price: 1000 }],
                charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11 }],
            },
            ACTOR_EMAIL,
            ACTOR,
        );

        expect(po.subtotal_amount).toBe(10000);
        expect(po.total_amount).toBe(11100);
        expect(po.charges).toHaveLength(1);
        expect(po.charges?.[0]?.amount).toBe(1100);
        expect(po.charges?.[0]?.label).toBe("PPN");
    });

    test("createDraft persists payment terms summing to the grand total", async () => {
        const po = await createDraft(
            {
                supplier_slug: LOCAL_SUPPLIER_SLUG,
                po_date: inMonth(0, 1),
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, unit_price: 1000 }],
                payment_terms: [
                    { percent_of_total: 30, due_date: inMonth(1, 1) },
                    { percent_of_total: 70, due_date: inMonth(2, 1) },
                ],
            },
            ACTOR_EMAIL,
            ACTOR,
        );

        expect(po.payment_status).toBe("UNPAID");
        expect(po.payment_terms?.map((t) => t.amount)).toEqual([3000, 7000]);
    });

    test("replaceDraft replaces the whole charge set", async () => {
        const created = await createDraft(
            {
                supplier_slug: LOCAL_SUPPLIER_SLUG,
                po_date: inMonth(0, 1),
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, unit_price: 1000 }],
                charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11 }],
            },
            ACTOR_EMAIL,
            ACTOR,
        );

        const replaced = await replaceDraft(
            created.slug,
            {
                supplier_slug: LOCAL_SUPPLIER_SLUG,
                po_date: inMonth(0, 1),
                expected_version: created.version,
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, unit_price: 1000 }],
                charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 500 }],
            },
            ACTOR_EMAIL,
            ACTOR,
        );

        expect(replaced.charges).toHaveLength(1);
        expect(replaced.charges?.[0]?.label).toBe("Ongkir");
        expect(replaced.total_amount).toBe(10500);
    });

    test("omitting charges clears them", async () => {
        const created = await createDraft(
            {
                supplier_slug: LOCAL_SUPPLIER_SLUG,
                po_date: inMonth(0, 1),
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, unit_price: 1000 }],
                charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11 }],
            },
            ACTOR_EMAIL,
            ACTOR,
        );

        const replaced = await replaceDraft(
            created.slug,
            {
                supplier_slug: LOCAL_SUPPLIER_SLUG,
                po_date: inMonth(0, 1),
                expected_version: created.version,
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, unit_price: 1000 }],
            },
            ACTOR_EMAIL,
            ACTOR,
        );

        expect(replaced.charges).toEqual([]);
        expect(replaced.total_amount).toBe(10000);
    });
});
```

> `LOCAL_SUPPLIER_SLUG`, `RM_SLUG`, `ACTOR_EMAIL`, `ACTOR`, and `inMonth` are the fixtures already defined at the top of `po.service.test.ts`. Reuse them; do not redefine.

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.service.test.ts
```

Expected: FAIL — `po.charges` is `undefined` (charges are never written).

- [ ] **Step 3: Write minimal implementation**

Extend `PurchaseOrderDraftInput` (lines 756–778):

```ts
type PurchaseOrderDraftInput = {
    // ...existing fields unchanged...
    charges?: ChargeInput[];
    payment_terms?: { percent_of_total: number; due_date: Date }[];
};
```

Add a shared writer next to `createItemsAndAllocationsBatch`:

```ts
/**
 * Charges and payment terms are replaced wholesale on every draft save, so the
 * caller deletes first and calls this to recreate. Both tables cascade from the
 * PO, so no ordered pre-delete is needed.
 */
const createChargesAndPaymentTerms = async (
    tx: Prisma.TransactionClient,
    poId: string,
    resolvedCharges: ResolvedCharge[],
    resolvedTerms: ResolvedPaymentTerm[],
): Promise<void> => {
    if (resolvedCharges.length > 0) {
        await tx.purchaseOrderCharge.createMany({
            data: resolvedCharges.map((charge) => ({
                slug: makeSlug("poc"),
                po_id: poId,
                label: charge.label,
                charge_type: charge.chargeType,
                percent_value: charge.percentValue,
                amount: charge.amount,
                amount_idr: charge.amountIdr,
                sort_order: charge.sortOrder,
            })),
        });
    }
    if (resolvedTerms.length > 0) {
        await tx.purchaseOrderPaymentTerm.createMany({
            data: resolvedTerms.map((term) => ({
                slug: makeSlug("pot"),
                po_id: poId,
                percent_of_total: term.percentOfTotal,
                due_date: term.dueDate,
                amount: term.amount,
                amount_idr: term.amountIdr,
                sort_order: term.sortOrder,
            })),
        });
    }
};
```

In `createDraft` (lines 1612–1716), pass charges into the totals call and persist the new columns:

```ts
    const totals = calculatePurchaseOrderTotals(lines, exchangeRate, body.charges ?? []);
    const resolvedTerms = calculatePurchaseOrderPaymentTerms(
        totals.totalAmount,
        exchangeRate,
        body.payment_terms ?? [],
    );
```

and inside `tx.purchaseOrder.create({ data: { ... } })`:

```ts
            subtotal_amount: totals.subtotalAmount,
            subtotal_amount_idr: totals.subtotalAmountIdr,
            total_amount: totals.totalAmount,
            total_amount_idr: totals.totalAmountIdr,
```

then, after `createItemsAndAllocationsBatch(...)`:

```ts
        await createChargesAndPaymentTerms(tx, created.id, totals.resolvedCharges, resolvedTerms);
```

Also update the `assertPurchaseDecimalBounds` call to pass `charges: body.charges ?? []`.

In `replaceDraft` (lines 2204–2361), after the existing allocation/item deletes, add:

```ts
        await tx.purchaseOrderCharge.deleteMany({ where: { po_id: locked.id } });
        await tx.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: locked.id } });
```

then compute the same way as `createDraft`, extend the `updateMany` `data` with `subtotal_amount` / `subtotal_amount_idr`, and after item recreation call:

```ts
        await createChargesAndPaymentTerms(tx, locked.id, totals.resolvedCharges, resolvedTerms);
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.service.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.service.test.ts
git commit -m "feat(purchase): persist PO charges and payment terms on draft save"
```

---

### TASK 9: Read paths — detail, list, timeline

**REQUIRED SKILL:** `backend-service`, plus `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:480-491` (`PurchaseOrderDetailPayload`), `:506-622` (`mapPurchaseOrderDetail`), `:624-689` (list row payload + mapper), `:691-753` (`mapPurchaseOrderTimeline`), `:812-999` (`resolveDetail`), `:1017-1205` (`list`)
- Test: `apps/api/src/test/purchase/po/po.service.test.ts`

**This is the task that keeps `GET /purchase/po` alive** (Global Constraint 13). `mapPurchaseOrderListRow` also parses `ResponsePurchaseOrderSchema`, so `subtotal_amount`, `subtotal_amount_idr` and `payment_status` must be produced there too.

- [ ] **Step 1: Write the failing test**

Append to `apps/api/src/test/purchase/po/po.service.test.ts`:

```ts
describe("read paths carry the new aggregates", () => {
    test("list rows include subtotal and payment_status", async () => {
        await createDraft(
            {
                supplier_slug: LOCAL_SUPPLIER_SLUG,
                po_date: inMonth(0, 1),
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, unit_price: 1000 }],
                charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11 }],
            },
            ACTOR_EMAIL,
            ACTOR,
        );

        const result = await list({ status: "DRAFT", page: 1, take: 25 }, ACTOR);
        const row = result.items[0];
        expect(row?.subtotal_amount).toBe(10000);
        expect(row?.total_amount).toBe(11100);
        expect(row?.payment_status).toBe("UNPAID");
        // Detail-only collections stay off the list payload.
        expect(row?.charges).toBeUndefined();
        expect(row?.payment_terms).toBeUndefined();
    });

    test("payment_status filter narrows the list", async () => {
        const result = await list({ payment_status: "PAID", page: 1, take: 25 }, ACTOR);
        expect(result.items.every((row) => row.payment_status === "PAID")).toBe(true);
    });

    test("timeline renders PAYMENT_TERMS_AMENDED", () => {
        const entries = mapPurchaseOrderTimeline([
            {
                type: "PAYMENT_TERMS_AMENDED",
                created_at: new Date("2026-09-03T00:00:00.000Z"),
                created_by: "ops@flamboyan.test",
                reason: "reschedule",
                before: null,
                after: { term_count: 3 },
            },
        ] as never);
        expect(entries[0]).toMatchObject({ type: "PAYMENT_TERMS_AMENDED", term_count: 3 });
    });

    test("timeline renders PAYMENT_TERM_PAID", () => {
        const entries = mapPurchaseOrderTimeline([
            {
                type: "PAYMENT_TERM_PAID",
                created_at: new Date("2026-09-03T00:00:00.000Z"),
                created_by: "ops@flamboyan.test",
                reason: null,
                before: null,
                after: { term_slug: "pot-1", amount: "3000.00" },
            },
        ] as never);
        expect(entries[0]).toMatchObject({ type: "PAYMENT_TERM_PAID", term_slug: "pot-1", amount: 3000 });
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.service.test.ts
```

Expected: FAIL — `ResponsePurchaseOrderSchema.parse` throws on a missing `payment_status`.

- [ ] **Step 3: Write minimal implementation**

**3a — detail payload.** Extend `PurchaseOrderDetailPayload` (lines 480–491):

```ts
type PurchaseOrderDetailPayload = {
    // ...existing fields unchanged...
    charges: PurchaseOrderChargeRow[];
    payment_terms: PurchaseOrderPaymentTermRow[];
};
```

where the row types are the Prisma model types (`Prisma.PurchaseOrderChargeGetPayload<object>` and `Prisma.PurchaseOrderPaymentTermGetPayload<object>`).

**3b — `resolveDetail`.** Add both relations to the `findUnique` include (lines 812–999):

```ts
            charges: { orderBy: { sort_order: "asc" } },
            payment_terms: { orderBy: { sort_order: "asc" } },
```

and thread them into the payload literal at the end:

```ts
    const payload: PurchaseOrderDetailPayload = {
        po,
        supplier: po.supplier,
        items: detailItems,
        receipts: receiptSummaries,
        timeline: mapPurchaseOrderTimeline(po.changes),
        charges: po.charges,
        payment_terms: po.payment_terms,
    };
```

**3c — `mapPurchaseOrderDetail`.** Add to the `raw` object built before `ResponsePurchaseOrderSchema.parse(raw)`:

```ts
        subtotal_amount: toNumber(po.subtotal_amount),
        subtotal_amount_idr: toNumber(po.subtotal_amount_idr),
        payment_status: po.payment_status,
        charges: charges.map((charge) => ({
            slug: charge.slug,
            label: charge.label,
            charge_type: charge.charge_type,
            percent_value: charge.percent_value === null ? null : toNumber(charge.percent_value),
            amount: toNumber(charge.amount),
            amount_idr: toNumber(charge.amount_idr),
        })),
        payment_terms: payment_terms.map((term) => ({
            slug: term.slug,
            percent_of_total: toNumber(term.percent_of_total),
            due_date: toDate(term.due_date),
            amount: toNumber(term.amount),
            amount_idr: toNumber(term.amount_idr),
            status: term.status,
            paid_at: term.paid_at === null ? null : toDate(term.paid_at),
        })),
```

**3d — list row.** Extend `PurchaseOrderListRowPayload` (lines 624–653) with `subtotal_amount: Prisma.Decimal`, `subtotal_amount_idr: Prisma.Decimal`, `payment_status: PurchaseOrderPaymentStatusDTO`, and add to `mapPurchaseOrderListRow`'s parse object (lines 655–689):

```ts
        subtotal_amount: toNumber(po.subtotal_amount),
        subtotal_amount_idr: toNumber(po.subtotal_amount_idr),
        payment_status: po.payment_status,
```

The `list` function's `findMany` selects the whole `purchaseOrder` row already, so the three new scalar columns arrive without a select change. Add the filter to the `where` builder (lines ~1060):

```ts
        ...(query.payment_status === undefined ? {} : { payment_status: query.payment_status }),
```

**3e — timeline.** Add two parse schemas next to the existing four (lines 691–694):

```ts
const PaymentTermsAmendedAfterSchema = z.object({ term_count: z.number().int() });
const PaymentTermPaidAfterSchema = z.object({ term_slug: z.string(), amount: z.coerce.number() });
```

> `z.coerce.number()` is permitted **here only**: this parses a stored JSON audit blob, not a wire boundary. The `z.coerce` ban in Global Constraint 5 governs request/response contracts in `@erp/shared`.

Then, in `mapPurchaseOrderTimeline` (lines 696–753), add two branches **before** the existing unguarded fallthrough and convert that fallthrough to an explicit narrowing:

```ts
        if (row.type === "PAYMENT_TERMS_AMENDED") {
            const after = PaymentTermsAmendedAfterSchema.parse(row.after);
            return {
                type: "PAYMENT_TERMS_AMENDED" as const,
                at: row.created_at,
                by: row.created_by,
                reason: row.reason ?? "",
                term_count: after.term_count,
            };
        }
        if (row.type === "PAYMENT_TERM_PAID") {
            const after = PaymentTermPaidAfterSchema.parse(row.after);
            return {
                type: "PAYMENT_TERM_PAID" as const,
                at: row.created_at,
                by: row.created_by,
                term_slug: after.term_slug,
                amount: after.amount,
            };
        }
        if (row.type === "REMAINDER_CANCELLED") {
            // ...the body that used to be the fallthrough, unchanged...
        }
        return null;
```

and filter the `null`s out of the mapped array (`.filter((entry) => entry !== null)`), so an unknown future change type never produces a malformed timeline entry.

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.service.test.ts
```

Expected: PASS, and no existing list/detail test regresses.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.service.test.ts
git commit -m "feat(purchase): expose PO charges, terms and payment status on read paths"
```

---

### TASK 10: Order freeze + amend of payment terms

**REQUIRED SKILL:** `backend-service`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts:1721-1887` (`orderPurchaseOrder`), `:1912-1973` (`amendPurchaseOrder`)
- Test: `apps/api/src/test/purchase/po/po.service.test.ts`

Ordering recomputes and freezes totals. Amend may replace the whole term set — but every currently-PAID term must reappear **unchanged** (same slug, percent, due date, amount) or the request is rejected.

- [ ] **Step 1: Write the failing test**

Append to `apps/api/src/test/purchase/po/po.service.test.ts`:

```ts
describe("amend payment terms", () => {
    test("replaces the term set on an ordered PO", async () => {
        const draft = await createDraft(
            {
                supplier_slug: LOCAL_SUPPLIER_SLUG,
                po_date: inMonth(0, 1),
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, unit_price: 1000 }],
                payment_terms: [{ percent_of_total: 100, due_date: inMonth(1, 1) }],
            },
            ACTOR_EMAIL,
            ACTOR,
        );
        const ordered = await orderPurchaseOrder(draft.slug, { expected_version: draft.version }, ACTOR_EMAIL, ACTOR);

        const amended = await amendPurchaseOrder(
            ordered.slug,
            {
                expected_version: ordered.version,
                reason: "reschedule",
                payment_terms: [
                    { percent_of_total: 40, due_date: inMonth(1, 1) },
                    { percent_of_total: 60, due_date: inMonth(2, 1) },
                ],
            },
            ACTOR_EMAIL,
            ACTOR,
        );

        expect(amended.payment_terms).toHaveLength(2);
        expect(amended.payment_terms?.map((t) => t.amount)).toEqual([4000, 6000]);
        expect(amended.timeline?.some((e) => e.type === "PAYMENT_TERMS_AMENDED")).toBe(true);
    });

    test("rejects an amend that drops a PAID term", async () => {
        const draft = await createDraft(
            {
                supplier_slug: LOCAL_SUPPLIER_SLUG,
                po_date: inMonth(0, 1),
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, unit_price: 1000 }],
                payment_terms: [
                    { percent_of_total: 50, due_date: inMonth(1, 1) },
                    { percent_of_total: 50, due_date: inMonth(2, 1) },
                ],
            },
            ACTOR_EMAIL,
            ACTOR,
        );
        const ordered = await orderPurchaseOrder(draft.slug, { expected_version: draft.version }, ACTOR_EMAIL, ACTOR);
        const paidSlug = ordered.payment_terms?.[0]?.slug ?? "";
        const paid = await payPurchaseOrderPaymentTerm(
            ordered.slug,
            paidSlug,
            { expected_version: ordered.version },
            ACTOR_EMAIL,
            ACTOR,
        );

        await expect(
            amendPurchaseOrder(
                paid.slug,
                {
                    expected_version: paid.version,
                    reason: "drop paid term",
                    payment_terms: [{ percent_of_total: 100, due_date: inMonth(3, 1) }],
                },
                ACTOR_EMAIL,
                ACTOR,
            ),
        ).rejects.toMatchObject({ code: "PAID_PAYMENT_TERM_LOCKED" });
    });

    test("accepts an amend that keeps the PAID term unchanged", async () => {
        const draft = await createDraft(
            {
                supplier_slug: LOCAL_SUPPLIER_SLUG,
                po_date: inMonth(0, 1),
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, unit_price: 1000 }],
                payment_terms: [
                    { percent_of_total: 50, due_date: inMonth(1, 1) },
                    { percent_of_total: 50, due_date: inMonth(2, 1) },
                ],
            },
            ACTOR_EMAIL,
            ACTOR,
        );
        const ordered = await orderPurchaseOrder(draft.slug, { expected_version: draft.version }, ACTOR_EMAIL, ACTOR);
        const paidTerm = ordered.payment_terms?.[0];
        const paid = await payPurchaseOrderPaymentTerm(
            ordered.slug,
            paidTerm?.slug ?? "",
            { expected_version: ordered.version },
            ACTOR_EMAIL,
            ACTOR,
        );

        const amended = await amendPurchaseOrder(
            paid.slug,
            {
                expected_version: paid.version,
                reason: "reschedule the unpaid half",
                payment_terms: [
                    { slug: paidTerm?.slug, percent_of_total: 50, due_date: paidTerm?.due_date },
                    { percent_of_total: 50, due_date: inMonth(4, 1) },
                ],
            },
            ACTOR_EMAIL,
            ACTOR,
        );

        expect(amended.payment_status).toBe("PARTIALLY_PAID");
        expect(amended.payment_terms?.find((t) => t.slug === paidTerm?.slug)?.status).toBe("PAID");
    });
});
```

> The kept-PAID term is identified by its `slug`, so `PurchaseOrderPaymentTermInputSchema` needs an optional `slug` passthrough for the amend path. Add it in this task: `slug: z.string().min(1).optional()` on `PurchaseOrderPaymentTermInputSchema` in `packages/shared/src/purchase/po/po.schema.ts`. It is ignored on draft create/replace.

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.service.test.ts
```

Expected: FAIL — `payPurchaseOrderPaymentTerm` is not exported (it lands in Task 11) and `amendPurchaseOrder` ignores `payment_terms`.

> Task 11 must be implemented before this task's tests go green. Implement Task 11's `payPurchaseOrderPaymentTerm` first if executing strictly TDD-red-to-green, or accept that Task 10's third test stays red until Task 11 lands. Recommended order: do Task 11's Step 3 implementation, then return here.

- [ ] **Step 3: Write minimal implementation**

**3a — `orderPurchaseOrder`.** Recompute against charges before writing, and freeze:

```ts
    const totals = calculatePurchaseOrderTotals(lines, exchangeRate, chargeInputsFromRows(existingCharges));
```

where `chargeInputsFromRows` converts the persisted charge rows back into `ChargeInput`:

```ts
const chargeInputsFromRows = (rows: { label: string; charge_type: "PERCENT" | "FIXED"; percent_value: Prisma.Decimal | null; amount: Prisma.Decimal }[]): ChargeInput[] =>
    rows.map((row) => ({
        label: row.label,
        charge_type: row.charge_type,
        percent_value: row.percent_value === null ? undefined : row.percent_value.toNumber(),
        fixed_amount: row.percent_value === null ? row.amount.toNumber() : undefined,
    }));
```

Extend the `updateMany` `data` with `subtotal_amount: totals.subtotalAmount, subtotal_amount_idr: totals.subtotalAmountIdr`. Charges are now frozen — no later path recomputes them.

**3b — `amendPurchaseOrder`.** Widen the body type to accept `payment_terms`:

```ts
export const amendPurchaseOrder = async (
    slug: string,
    body: Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason">> &
        Pick<RequestPurchaseOrderDTO, "expected_delivery_date" | "payment_terms">,
    actorEmail: string,
    actor: Actor,
): Promise<ResponsePurchaseOrderDTO> => {
```

Inside the transaction, after the version check and before the `updateMany`, add the payment-terms replacement:

```ts
        if (body.payment_terms !== undefined) {
            const existing = await tx.purchaseOrderPaymentTerm.findMany({
                where: { po_id: locked.id },
                orderBy: { sort_order: "asc" },
            });
            const paid = existing.filter((term) => term.status === "PAID");
            const incomingBySlug = new Map(
                body.payment_terms.filter((term) => term.slug !== undefined).map((term) => [term.slug as string, term]),
            );

            for (const term of paid) {
                const incoming = incomingBySlug.get(term.slug);
                if (
                    incoming === undefined ||
                    !term.percent_of_total.equals(new Prisma.Decimal(incoming.percent_of_total)) ||
                    new Date(incoming.due_date).getTime() !== term.due_date.getTime()
                ) {
                    throw new BadRequestError(
                        "Termin pembayaran yang sudah dibayar tidak dapat diubah",
                        "PAID_PAYMENT_TERM_LOCKED",
                    );
                }
            }

            const resolved = calculatePurchaseOrderPaymentTerms(
                locked.total_amount,
                locked.exchange_rate,
                body.payment_terms.map((term) => ({
                    percent_of_total: term.percent_of_total,
                    due_date: new Date(term.due_date),
                })),
            );

            // Verify each PAID term's recomputed amount still matches before writing.
            for (const [index, term] of body.payment_terms.entries()) {
                if (term.slug === undefined) continue;
                const previous = paid.find((p) => p.slug === term.slug);
                if (previous !== undefined && !previous.amount.equals(resolved[index]?.amount ?? new Prisma.Decimal(-1))) {
                    throw new BadRequestError(
                        "Termin pembayaran yang sudah dibayar tidak dapat diubah",
                        "PAID_PAYMENT_TERM_LOCKED",
                    );
                }
            }

            await tx.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: locked.id } });
            await tx.purchaseOrderPaymentTerm.createMany({
                data: resolved.map((term, index) => {
                    const incoming = body.payment_terms?.[index];
                    const previous =
                        incoming?.slug === undefined ? undefined : paid.find((p) => p.slug === incoming.slug);
                    return {
                        slug: previous?.slug ?? makeSlug("pot"),
                        po_id: locked.id,
                        percent_of_total: term.percentOfTotal,
                        due_date: term.dueDate,
                        amount: term.amount,
                        amount_idr: term.amountIdr,
                        sort_order: term.sortOrder,
                        status: previous === undefined ? "UNPAID" : "PAID",
                        paid_at: previous?.paid_at ?? null,
                        paid_by: previous?.paid_by ?? null,
                    };
                }),
            });

            await tx.purchaseOrderChange.create({
                data: {
                    po_id: locked.id,
                    type: "PAYMENT_TERMS_AMENDED",
                    reason: body.reason,
                    created_by: actorEmail,
                    before: { term_count: existing.length },
                    after: { term_count: resolved.length },
                },
            });
        }
```

Import `BadRequestError` from the shared error module alongside the existing `ConflictError` / `ValidationError` imports.

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.service.test.ts
```

Expected: PASS (once Task 11's `payPurchaseOrderPaymentTerm` exists).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts packages/shared/src/purchase/po/po.schema.ts apps/api/src/test/purchase/po/po.service.test.ts
git commit -m "feat(purchase): amend PO payment terms with PAID rows locked"
```

---

### TASK 11: `payPurchaseOrderPaymentTerm`

**REQUIRED SKILL:** `backend-service` and `rbac-permissions`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts` (new exported function, next to `orderPurchaseOrder`)
- Test: `apps/api/src/test/purchase/po/po.payment-terms.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `apps/api/src/test/purchase/po/po.payment-terms.test.ts`:

```ts
describe("payPurchaseOrderPaymentTerm", () => {
    const seedOrderedWithTerms = async () => {
        const draft = await createDraft(
            {
                supplier_slug: LOCAL_SUPPLIER_SLUG,
                po_date: inMonth(0, 1),
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, unit_price: 1000 }],
                payment_terms: [
                    { percent_of_total: 50, due_date: inMonth(1, 1) },
                    { percent_of_total: 50, due_date: inMonth(2, 1) },
                ],
            },
            ACTOR_EMAIL,
            ACTOR,
        );
        return orderPurchaseOrder(draft.slug, { expected_version: draft.version }, ACTOR_EMAIL, ACTOR);
    };

    test("marks one term PAID and moves the aggregate to PARTIALLY_PAID", async () => {
        const po = await seedOrderedWithTerms();
        const result = await payPurchaseOrderPaymentTerm(
            po.slug,
            po.payment_terms?.[0]?.slug ?? "",
            { expected_version: po.version },
            ACTOR_EMAIL,
            ACTOR,
        );

        expect(result.payment_status).toBe("PARTIALLY_PAID");
        expect(result.payment_terms?.[0]?.status).toBe("PAID");
        expect(result.payment_terms?.[0]?.paid_at).not.toBeNull();
        expect(result.version).toBe(po.version + 1);
    });

    test("paying every term moves the aggregate to PAID", async () => {
        const po = await seedOrderedWithTerms();
        const first = await payPurchaseOrderPaymentTerm(
            po.slug,
            po.payment_terms?.[0]?.slug ?? "",
            { expected_version: po.version },
            ACTOR_EMAIL,
            ACTOR,
        );
        const second = await payPurchaseOrderPaymentTerm(
            first.slug,
            first.payment_terms?.[1]?.slug ?? "",
            { expected_version: first.version },
            ACTOR_EMAIL,
            ACTOR,
        );

        expect(second.payment_status).toBe("PAID");
    });

    test("rejects paying an already-PAID term", async () => {
        const po = await seedOrderedWithTerms();
        const termSlug = po.payment_terms?.[0]?.slug ?? "";
        const paid = await payPurchaseOrderPaymentTerm(
            po.slug,
            termSlug,
            { expected_version: po.version },
            ACTOR_EMAIL,
            ACTOR,
        );

        await expect(
            payPurchaseOrderPaymentTerm(paid.slug, termSlug, { expected_version: paid.version }, ACTOR_EMAIL, ACTOR),
        ).rejects.toMatchObject({ code: "PAYMENT_TERM_ALREADY_PAID" });
    });

    test("rejects a stale expected_version", async () => {
        const po = await seedOrderedWithTerms();
        await expect(
            payPurchaseOrderPaymentTerm(
                po.slug,
                po.payment_terms?.[0]?.slug ?? "",
                { expected_version: po.version - 1 },
                ACTOR_EMAIL,
                ACTOR,
            ),
        ).rejects.toMatchObject({ code: "STALE_PURCHASE_ORDER_VERSION" });
    });

    test("rejects an unknown term slug with 404", async () => {
        const po = await seedOrderedWithTerms();
        await expect(
            payPurchaseOrderPaymentTerm(po.slug, "pot-nope", { expected_version: po.version }, ACTOR_EMAIL, ACTOR),
        ).rejects.toMatchObject({ status: 404 });
    });

    test("writes a PAYMENT_TERM_PAID audit entry", async () => {
        const po = await seedOrderedWithTerms();
        const result = await payPurchaseOrderPaymentTerm(
            po.slug,
            po.payment_terms?.[0]?.slug ?? "",
            { expected_version: po.version },
            ACTOR_EMAIL,
            ACTOR,
        );
        expect(result.timeline?.some((entry) => entry.type === "PAYMENT_TERM_PAID")).toBe(true);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.payment-terms.test.ts
```

Expected: FAIL — `payPurchaseOrderPaymentTerm` is not exported.

- [ ] **Step 3: Write minimal implementation**

```ts
export const payPurchaseOrderPaymentTerm = async (
    slug: string,
    termSlug: string,
    body: { expected_version: number },
    actorEmail: string,
    actor: Actor,
): Promise<ResponsePurchaseOrderDTO> => {
    await prisma.$transaction(async (tx) => {
        const locked = await lockPurchaseOrder(tx, slug);
        if (locked === null) throw new NotFoundError("Purchase Order tidak ditemukan");

        assertPurchaseOrderPermission(actor, locked.category, "pay");

        if (locked.version !== body.expected_version) {
            throw new ConflictError(
                "Purchase Order telah diubah oleh pengguna lain",
                "STALE_PURCHASE_ORDER_VERSION",
            );
        }

        const term = await lockPurchaseOrderPaymentTerm(tx, locked.id, termSlug);
        if (term === null) throw new NotFoundError("Termin pembayaran tidak ditemukan");
        if (term.status === "PAID") {
            throw new BadRequestError("Termin pembayaran sudah dibayar", "PAYMENT_TERM_ALREADY_PAID");
        }

        const paidAt = new Date();
        await tx.purchaseOrderPaymentTerm.update({
            where: { id: term.id },
            data: { status: "PAID", paid_at: paidAt, paid_by: actorEmail },
        });

        // Recompute the aggregate from the post-update row set.
        const terms = await tx.purchaseOrderPaymentTerm.findMany({
            where: { po_id: locked.id },
            select: { status: true },
        });
        const paidCount = terms.filter((row) => row.status === "PAID").length;
        const paymentStatus =
            paidCount === 0 ? "UNPAID" : paidCount === terms.length ? "PAID" : "PARTIALLY_PAID";

        await tx.purchaseOrder.updateMany({
            where: { id: locked.id, version: body.expected_version },
            data: {
                payment_status: paymentStatus,
                version: body.expected_version + 1,
                updated_by: actorEmail,
            },
        });

        await tx.purchaseOrderChange.create({
            data: {
                po_id: locked.id,
                type: "PAYMENT_TERM_PAID",
                created_by: actorEmail,
                before: { status: term.status, payment_status: locked.payment_status },
                after: { term_slug: term.slug, amount: term.amount.toFixed(2), payment_status: paymentStatus },
            },
        });
    });

    return resolveDetail(slug, actor, false);
};
```

`assertPurchaseOrderPermission` is the existing helper that reads `PURCHASE_ORDER_PERMISSIONS[action][category]` and honours the `is_system` bypass — it now resolves `"pay"` thanks to Task 7.

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po
```

Expected: PASS across `po.charges.test.ts`, `po.payment-terms.test.ts`, `po.service.test.ts`.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po/po.service.ts apps/api/src/test/purchase/po/po.payment-terms.test.ts
git commit -m "feat(purchase): pay a PO payment term atomically"
```

---

### TASK 12: Controller + route

**REQUIRED SKILL:** `backend-controller-routes` and `rbac-permissions`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.controller.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.route.ts:36-93`
- Test: `apps/api/src/test/purchase/po/po.routes.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `apps/api/src/test/purchase/po/po.routes.test.ts`:

```ts
describe("PATCH /purchase/po/:slug/payment-terms/:termSlug/pay", () => {
    test("pays a term and returns the refreshed PO", async () => {
        const po = await seedOrderedPoWithTerms();
        const response = await app.request(
            `/purchase/po/${po.slug}/payment-terms/${po.payment_terms[0].slug}/pay`,
            {
                method: "PATCH",
                headers: authHeaders(ADMIN_TOKEN),
                body: JSON.stringify({ expected_version: po.version }),
            },
        );

        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body.data.payment_status).toBe("PARTIALLY_PAID");
    });

    test("403 without the pay permission", async () => {
        const po = await seedOrderedPoWithTerms();
        const response = await app.request(
            `/purchase/po/${po.slug}/payment-terms/${po.payment_terms[0].slug}/pay`,
            {
                method: "PATCH",
                headers: authHeaders(READONLY_TOKEN),
                body: JSON.stringify({ expected_version: po.version }),
            },
        );
        expect(response.status).toBe(403);
    });

    test("409 on a stale version", async () => {
        const po = await seedOrderedPoWithTerms();
        const response = await app.request(
            `/purchase/po/${po.slug}/payment-terms/${po.payment_terms[0].slug}/pay`,
            {
                method: "PATCH",
                headers: authHeaders(ADMIN_TOKEN),
                body: JSON.stringify({ expected_version: po.version - 1 }),
            },
        );
        expect(response.status).toBe(409);
    });

    test("amend accepts payment_terms without a 400", async () => {
        const po = await seedOrderedPoWithTerms();
        const response = await app.request(`/purchase/po/${po.slug}/amend`, {
            method: "PATCH",
            headers: authHeaders(ADMIN_TOKEN),
            body: JSON.stringify({
                expected_version: po.version,
                reason: "reschedule",
                payment_terms: [{ percent_of_total: 100, due_date: "2026-12-01" }],
            }),
        });
        expect(response.status).toBe(200);
    });
});
```

> `seedOrderedPoWithTerms`, `authHeaders`, `ADMIN_TOKEN`, `READONLY_TOKEN` follow the fixtures already in `po.routes.test.ts`; add `seedOrderedPoWithTerms` beside the existing seeders as a thin wrapper that creates a draft with two 50 % terms and orders it. The `READONLY_TOKEN` role fixture must have `is_system: false` or the bypass makes the 403 test pass vacuously.

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/api && NODE_ENV=test bun test --serial src/test/purchase/po/po.routes.test.ts
```

Expected: FAIL — 404 on the pay route; 400 on the amend `payment_terms` key (`.strict()` rejects it).

- [ ] **Step 3: Write minimal implementation**

**3a — controller.** Add to `po.controller.ts`, mirroring `orderHandler` exactly:

```ts
export const payHandler = async (c: Context) => {
    const { slug, term_slug } = getValidated<ParamPurchaseOrderPaymentTermDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderPaymentTermPayDTO>(c, "json");
    const data = await poService.payPurchaseOrderPaymentTerm(
        slug,
        term_slug,
        { expected_version: body.expected_version },
        c.get("userEmail"),
        c.get("actor"),
    );
    await logActivity(c, "UPDATE", "Bayar termin pembayaran Purchase Order");
    return sendSuccess(c, data, 200);
};
```

**3b — route.** Add the permission const next to the existing ones (lines 36–39):

```ts
const payPermissions = [
    PERMISSIONS.purchase.fragrancePay,
    PERMISSIONS.purchase.importPay,
    PERMISSIONS.purchase.localPay,
] as const;
```

Add the param + body schemas next to `slugSchema`:

```ts
const paymentTermParamSchema = ParamPurchaseOrderPaymentTermSchema;
const payBodySchema = RequestPurchaseOrderPaymentTermPaySchema.strict();
```

Register the route **before** the `/:slug` GET/PUT/DELETE catch-alls:

```ts
poRoute.patch(
    "/:slug/payment-terms/:term_slug/pay",
    requireAnyPerm(...payPermissions),
    zValidator("param", paymentTermParamSchema),
    zValidator("json", payBodySchema),
    payHandler,
);
```

> The path param is `:term_slug` (snake_case) so it matches `ParamPurchaseOrderPaymentTermSchema`'s `term_slug` key. The spec writes `:termSlug`; the schema key wins — Hono binds params by name.

Extend `amendSchema` (lines 62–66) — add `payment_terms` to the `.pick()`, leaving it optional:

```ts
const amendSchema = RequestPurchaseOrderSchema
    .pick({ expected_version: true, reason: true, expected_delivery_date: true, payment_terms: true })
    .required({ expected_version: true, reason: true })
    .strict();
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/api && NODE_ENV=test bun test --serial && bun run check
```

Expected: PASS, and `check` (conventions + arch) clean.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/purchase/po
git commit -m "feat(purchase): expose pay endpoint and accept payment_terms on amend"
```

---

### TASK 13: Backend security review gate

**REQUIRED SKILL:** `backend-security-review`

**Files:** all of `apps/api/src/modules/application/purchase/po/` touched in Tasks 4–12.

- [ ] **Step 1: Run the review**

Load `backend-security-review` and walk the checklist against the diff. Specifically confirm:
- Every new write path takes `expected_version`, locks `FOR UPDATE` first, and bumps `version`.
- `payPurchaseOrderPaymentTerm` calls `assertPurchaseOrderPermission(actor, category, "pay")` **before** any mutation.
- `lockPurchaseOrderPaymentTerm` uses parameterized `$queryRawUnsafe` args (`$1`, `$2`) — no string interpolation of `slug`.
- The `payment_status` list filter goes through the Zod enum, so it can't inject.
- 403 fixtures use `is_system: false`.

- [ ] **Step 2: Run the full backend gate**

```bash
cd apps/api && bun run check && NODE_ENV=test bun test --serial
```

Expected: both clean.

- [ ] **Step 3: Commit any fixes**

```bash
git add apps/api/src
git commit -m "fix(purchase): address backend security review findings"
```

If the review found nothing, skip the commit.

---

## TRACK 2 — Frontend (`apps/web`)

> **Starts immediately after Task 3 is committed — in parallel with Task 4.** Nothing here imports from `apps/api`, needs the migration, or needs `prisma generate`. Tasks 14 → 17 are sequential (permissions → service → hooks → form schema); Task 18 and Tasks 19–21 are file-disjoint and may run in parallel after Task 17.

### TASK 14: FE permissions — the `pay` action

**REQUIRED SKILL:** `rbac-permissions`, plus `frontend-type-safety`

**Files:**
- Modify: `apps/web/src/features/purchase/po/po-permissions.ts:9` and the three category blocks
- Test: `apps/web/src/test/purchase/po/rbac.test.tsx`

- [ ] **Step 1: Write the failing test**

Append to `apps/web/src/test/purchase/po/rbac.test.tsx`:

```tsx
import { poPermission } from "@/features/purchase/po/po-permissions";

describe("pay permission resolution", () => {
    test("resolves per category", () => {
        expect(poPermission("FRAGRANCE", "pay")).toBe("purchase:po:fragrance:pay");
        expect(poPermission("IMPORT", "pay")).toBe("purchase:po:import:pay");
        expect(poPermission("LOCAL", "pay")).toBe("purchase:po:local:pay");
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/web && vitest run src/test/purchase/po/rbac.test.tsx
```

Expected: FAIL — TypeScript rejects `"pay"` as a `PurchaseOrderPermissionAction`.

- [ ] **Step 3: Write minimal implementation**

Line 9 of `po-permissions.ts`:

```ts
export type PurchaseOrderPermissionAction = "read" | "write" | "delete" | "order" | "receive" | "reverse" | "pay";
```

Add one line to each of the three category blocks in `permissions`:

```ts
    FRAGRANCE: { /* ...existing... */ pay: PERMISSIONS.purchase.fragrancePay },
    IMPORT:    { /* ...existing... */ pay: PERMISSIONS.purchase.importPay },
    LOCAL:     { /* ...existing... */ pay: PERMISSIONS.purchase.localPay },
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/web && vitest run src/test/purchase/po/rbac.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/po-permissions.ts apps/web/src/test/purchase/po/rbac.test.tsx
git commit -m "feat(web): add PO pay permission action"
```

---

### TASK 15: FE service — pay call + `payment_status` query param

**REQUIRED SKILL:** `frontend-service`

**Files:**
- Modify: `apps/web/src/features/purchase/po/po.service.ts:27-42` (`toParams`) and the mutation block
- Test: `apps/web/src/test/purchase/po/po.service.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `apps/web/src/test/purchase/po/po.service.test.ts`:

```ts
import * as poService from "@/features/purchase/po/po.service";

describe("payPurchaseOrderPaymentTerm", () => {
    test("PATCHes the pay endpoint with an encoded term slug", async () => {
        const fetchMock = mockApiFetch({ ...poResponseFixture, payment_status: "PARTIALLY_PAID" });
        await poService.payPurchaseOrderPaymentTerm("po-1", "pot 1", { expected_version: 2 });

        expect(fetchMock).toHaveBeenCalledWith(
            "/purchase/po/po-1/payment-terms/pot%201/pay",
            expect.objectContaining({ method: "PATCH", json: { expected_version: 2 } }),
        );
    });

    test("parses the response through the shared schema", async () => {
        mockApiFetch({ ...poResponseFixture, payment_status: "PAID" });
        const result = await poService.payPurchaseOrderPaymentTerm("po-1", "pot-1", { expected_version: 2 });
        expect(result.payment_status).toBe("PAID");
    });
});

describe("list query params", () => {
    test("forwards payment_status", async () => {
        const fetchMock = mockApiFetch({ items: [], meta: {} });
        await poService.list({ payment_status: "UNPAID", page: 1, take: 25 });
        expect(fetchMock.mock.calls[0]?.[1]?.searchParams).toMatchObject({ payment_status: "UNPAID" });
    });
});
```

> `mockApiFetch` and `poResponseFixture` come from `apps/web/src/test/purchase/po/fixtures.ts` and the existing `po.service.test.ts` setup. Extend `poResponseFixture` there with `subtotal_amount`, `subtotal_amount_idr`, and `payment_status: "UNPAID"` so it still satisfies `ResponsePurchaseOrderSchema`.

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/web && vitest run src/test/purchase/po/po.service.test.ts
```

Expected: FAIL — `poService.payPurchaseOrderPaymentTerm` is not a function.

- [ ] **Step 3: Write minimal implementation**

Add `payment_status: parsed.payment_status,` to `toParams` (lines 27–42), and append the mutation:

```ts
export const payPurchaseOrderPaymentTerm = (
    slug: string,
    termSlug: string,
    body: RequestPurchaseOrderPaymentTermPayDTO,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(
        `${BASE}/${encodeURIComponent(slug)}/payment-terms/${encodeURIComponent(termSlug)}/pay`,
        { method: "PATCH", json: body },
    ).then((response) => ResponsePurchaseOrderSchema.parse(response));
```

Import `type RequestPurchaseOrderPaymentTermPayDTO` from `@erp/shared/purchase/po/po.schema`.

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/web && vitest run src/test/purchase/po/po.service.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/po.service.ts apps/web/src/test/purchase/po
git commit -m "feat(web): add PO pay-term service call and payment_status filter param"
```

---

### TASK 16: Query hook + table state

**REQUIRED SKILL:** `frontend-query-hooks`

**Files:**
- Modify: `apps/web/src/features/purchase/po/use.po.ts:90-237` (table state) and `:275-317` (`useActionPurchaseOrder`)
- Test: `apps/web/src/test/purchase/po/use.po.test.tsx`

- [ ] **Step 1: Write the failing test**

Append to `apps/web/src/test/purchase/po/use.po.test.tsx`:

```tsx
import { useActionPurchaseOrderPayTerm, usePurchaseOrderTableState } from "@/features/purchase/po/use.po";

describe("useActionPurchaseOrderPayTerm", () => {
    test("invalidates the detail query on success", async () => {
        const { result } = renderHook(() => useActionPurchaseOrderPayTerm(), { wrapper });
        await act(async () => {
            await result.current.payTerm.mutateAsync({
                slug: "po-1",
                termSlug: "pot-1",
                body: { expected_version: 2 },
            });
        });
        expect(invalidateSpy).toHaveBeenCalledWith(
            expect.objectContaining({ queryKey: purchasePoKeys.detail("po-1") }),
        );
    });

    test("refreshes after a 409", async () => {
        mockApiFetchRejects(new ApiClientError("conflict", 409));
        const { result } = renderHook(() => useActionPurchaseOrderPayTerm(), { wrapper });
        await act(async () => {
            await result.current.payTerm
                .mutateAsync({ slug: "po-1", termSlug: "pot-1", body: { expected_version: 1 } })
                .catch(() => undefined);
        });
        expect(fetchDetailSpy).toHaveBeenCalledWith("po-1");
    });
});

describe("table state payment status", () => {
    test("exposes paymentStatus and applies it as a filter", () => {
        const onPatch = vi.fn();
        const { result } = renderHook(() =>
            usePurchaseOrderTableState({
                mode: "draft",
                searchValues: { payment_status: "UNPAID" },
                onPatch,
            }),
        );
        expect(result.current.paymentStatus).toBe("UNPAID");

        act(() => result.current.applyFilters({ paymentStatus: "PAID" }));
        expect(onPatch).toHaveBeenCalledWith(expect.objectContaining({ payment_status: "PAID" }));
    });

    test("applyFilters clears payment_status when passed null", () => {
        const onPatch = vi.fn();
        const { result } = renderHook(() =>
            usePurchaseOrderTableState({ mode: "draft", searchValues: {}, onPatch }),
        );
        act(() => result.current.applyFilters({ paymentStatus: null }));
        expect(onPatch).toHaveBeenCalledWith(expect.objectContaining({ payment_status: undefined }));
    });
});
```

> `wrapper`, `invalidateSpy`, `fetchDetailSpy`, `mockApiFetchRejects` follow the existing setup in `use.po.test.tsx`. Reuse them.

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/web && vitest run src/test/purchase/po/use.po.test.tsx
```

Expected: FAIL — `useActionPurchaseOrderPayTerm` is not exported; `result.current.paymentStatus` is `undefined`.

- [ ] **Step 3: Write minimal implementation**

Extend `PurchaseOrderTableStateBase` (lines 90–112):

```ts
    paymentStatus: PurchaseOrderPaymentStatusDTO | undefined;
    applyFilters: (next: {
        supplierSlug?: string | null;
        poMonth?: number | null;
        poYear?: number | null;
        paymentStatus?: PurchaseOrderPaymentStatusDTO | null;
    }) => void;
```

In `commonState` (lines 180–202):

```ts
        paymentStatus: searchValues.payment_status,
        applyFilters: useCallback(
            (next) =>
                patch({
                    supplier_slug: next.supplierSlug ?? undefined,
                    po_month: next.poMonth ?? undefined,
                    po_year: next.poYear ?? undefined,
                    payment_status: next.paymentStatus ?? undefined,
                }),
            [patch],
        ),
```

> `payment_status` exists only on `QueryPurchaseOrderDTO`, not on `QueryPurchaseOrderOpenLinesDTO`. `PurchaseOrderTablePatch` is an intersection of `Partial<...>` of both, so the key type-checks; in `"open"` mode it is simply never sent because that branch builds `queryParams` explicitly. Leave the `"open"` `queryParams` literal alone.

In the `"draft"` branch (lines 222–236), `...params.searchValues` already spreads `payment_status` through — no change needed.

Add the new action hook after `useActionPurchaseOrder`:

```ts
/** Pay a single payment term. Kept separate: it takes a second path segment. */
export function useActionPurchaseOrderPayTerm() {
    const queryClient = useQueryClient();
    const invalidate = useCallback(() => invalidatePurchaseAndForecast(queryClient), [queryClient]);
    const refreshAfterConflict = useCallback(
        async (slug: string): Promise<ResponsePurchaseOrderDTO> => {
            await queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
            return queryClient.fetchQuery(poQueries.detail(slug));
        },
        [queryClient],
    );

    const payTerm = useMutation<
        ResponsePurchaseOrderDTO,
        ApiClientError,
        { slug: string; termSlug: string; body: { expected_version: number } }
    >({
        mutationFn: ({ slug, termSlug, body }) => poService.payPurchaseOrderPaymentTerm(slug, termSlug, body),
        onSuccess: (_data, { slug }) => {
            void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(slug) });
            void invalidate();
        },
        onError: (error, { slug }) => {
            if (error.status === 409) void refreshAfterConflict(slug).catch(() => undefined);
        },
    });

    return { payTerm, refreshAfterConflict };
}
```

Import `type PurchaseOrderPaymentStatusDTO` from `@erp/shared/enums`.

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/web && vitest run src/test/purchase/po/use.po.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/use.po.ts apps/web/src/test/purchase/po/use.po.test.tsx
git commit -m "feat(web): add pay-term mutation hook and payment status table state"
```

---

### TASK 17: Form schema + defaults

**REQUIRED SKILL:** `frontend-schema-dto`, plus `frontend-type-safety`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/form/po.form.schema.ts`
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts`
- Test: `apps/web/src/test/purchase/po/components/po-editor.test.tsx`

The form schema wraps the shared schema's number fields in `z.preprocess` so empty text inputs become `undefined` rather than `NaN`. Charges and terms need the same treatment.

- [ ] **Step 1: Write the failing test**

Append to `apps/web/src/test/purchase/po/components/po-editor.test.tsx`:

```tsx
import { PurchaseOrderFormSchema } from "@/features/purchase/po/components/form/po.form.schema";
import { buildDefaultValues } from "@/features/purchase/po/components/form/po-editor-defaults";

const baseForm = {
    supplier_slug: "sup-1",
    po_date: "2026-09-01",
    items: [{ rm_slug: "rm-1", ordered_qty: "10", unit_price: "1000" }],
};

describe("PurchaseOrderFormSchema charges", () => {
    test("coerces empty percent text to a validation error, not NaN", () => {
        const result = PurchaseOrderFormSchema.safeParse({
            ...baseForm,
            charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: "" }],
        });
        expect(result.success).toBe(false);
        const paths = result.success ? [] : result.error.issues.map((i) => i.path.join("."));
        expect(paths.some((p) => p.includes("percent_value"))).toBe(true);
    });

    test("parses a valid percent charge", () => {
        const result = PurchaseOrderFormSchema.safeParse({
            ...baseForm,
            charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: "11" }],
        });
        expect(result.success).toBe(true);
        if (result.success) expect(result.data.charges?.[0]?.percent_value).toBe(11);
    });

    test("rejects payment terms that do not sum to 100", () => {
        const result = PurchaseOrderFormSchema.safeParse({
            ...baseForm,
            payment_terms: [{ percent_of_total: "30", due_date: "2026-10-01" }],
        });
        expect(result.success).toBe(false);
    });
});

describe("buildDefaultValues", () => {
    test("maps an existing PO's charges and terms back into form values", () => {
        const values = buildDefaultValues({
            ...poResponseFixture,
            charges: [
                { slug: "poc-1", label: "PPN", charge_type: "PERCENT", percent_value: 11, amount: 1100, amount_idr: 1100 },
            ],
            payment_terms: [
                {
                    slug: "pot-1",
                    percent_of_total: 100,
                    due_date: "2026-10-01",
                    amount: 11100,
                    amount_idr: 11100,
                    status: "UNPAID",
                    paid_at: null,
                },
            ],
        });

        expect(values.charges?.[0]).toMatchObject({ label: "PPN", charge_type: "PERCENT", percent_value: "11" });
        expect(values.payment_terms?.[0]).toMatchObject({ percent_of_total: "100" });
    });

    test("defaults to empty arrays for a brand-new PO", () => {
        const values = buildDefaultValues();
        expect(values.charges).toEqual([]);
        expect(values.payment_terms).toEqual([]);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-editor.test.tsx
```

Expected: FAIL — `PurchaseOrderFormSchema` has no `charges` key; `buildDefaultValues()` returns no `charges`.

- [ ] **Step 3: Write minimal implementation**

In `po.form.schema.ts`, mirroring the existing item preprocessing:

```ts
const SharedChargeSchema = RequestPurchaseOrderSchema.shape.charges.unwrap().element;
const SharedPaymentTermSchema = RequestPurchaseOrderSchema.shape.payment_terms.unwrap().element;

/** Empty text inputs must fail validation, not arrive as NaN. */
const numericText = z.preprocess(
    (value) => (typeof value === "string" ? (value.trim() === "" ? undefined : Number(value)) : value),
    z.number(),
);

export const PurchaseOrderFormChargeSchema = z
    .object({
        label: z.string().trim().min(1, "Label biaya wajib diisi").max(120),
        charge_type: z.enum(["PERCENT", "FIXED"]),
        percent_value: numericText.optional(),
        fixed_amount: numericText.optional(),
    })
    .superRefine((val, ctx) => {
        // Same rule as SharedChargeSchema — re-stated because preprocessing
        // replaces the shared object, so its superRefine does not carry over.
        if (val.charge_type === "PERCENT") {
            if (val.percent_value === undefined) {
                ctx.addIssue({ code: "custom", path: ["percent_value"], message: "Persentase wajib diisi" });
            }
            return;
        }
        if (val.fixed_amount === undefined || val.fixed_amount <= 0) {
            ctx.addIssue({ code: "custom", path: ["fixed_amount"], message: "Nominal tetap wajib lebih dari 0" });
        }
    });

export const PurchaseOrderFormPaymentTermSchema = z.object({
    slug: z.string().optional(),
    percent_of_total: numericText,
    due_date: z.string().min(1, "Tanggal jatuh tempo wajib diisi"),
});
```

Extend `PurchaseOrderFormSchema`:

```ts
export const PurchaseOrderFormSchema = RequestPurchaseOrderSchema.extend({
    items: z.array(PurchaseOrderFormItemSchema).min(1).max(100),
    charges: z.array(PurchaseOrderFormChargeSchema).max(20).optional(),
    payment_terms: z.array(PurchaseOrderFormPaymentTermSchema).max(20).optional(),
})
    .superRefine(/* ...existing dedup/allocation/override/rate refines unchanged... */)
    .superRefine((val, ctx) => {
        if (val.payment_terms === undefined || val.payment_terms.length === 0) return;
        const totalBps = val.payment_terms.reduce((sum, term) => sum + Math.round(term.percent_of_total * 100), 0);
        if (totalBps !== 10_000) {
            ctx.addIssue({
                code: "custom",
                path: ["payment_terms"],
                message: "Total persentase termin pembayaran harus tepat 100%",
            });
        }
    });
```

> `SharedChargeSchema` / `SharedPaymentTermSchema` are declared for parity with the existing `SharedPurchaseOrderItemSchema` pattern and to keep the field names anchored to the contract. If your linter flags them as unused, delete them — the form schemas above are self-contained.

In `po-editor-defaults.ts`, extend `buildDefaultValues`:

```ts
export const buildDefaultValues = (initial?: ResponsePurchaseOrderDTO): PurchaseOrderFormValues => {
    if (initial === undefined) {
        return {
            supplier_slug: "",
            po_date: new Date().toISOString(),
            notes: null,
            items: [defaultLine()],
            charges: [],
            payment_terms: [],
        };
    }

    return {
        // ...existing mapped fields unchanged...
        charges: (initial.charges ?? []).map((charge) => ({
            label: charge.label,
            charge_type: charge.charge_type,
            percent_value: charge.percent_value === null ? "" : String(charge.percent_value),
            fixed_amount: charge.percent_value === null ? String(charge.amount) : "",
        })),
        payment_terms: (initial.payment_terms ?? []).map((term) => ({
            slug: term.slug,
            percent_of_total: String(term.percent_of_total),
            due_date: new Date(term.due_date).toISOString().slice(0, 10),
        })),
    };
};

export const defaultCharge = () => ({
    label: "",
    charge_type: "PERCENT" as const,
    percent_value: "",
    fixed_amount: "",
});

export const defaultPaymentTerm = () => ({ percent_of_total: "", due_date: "" });
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-editor.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components/form apps/web/src/test/purchase/po/components/po-editor.test.tsx
git commit -m "feat(web): extend PO form schema with charges and payment terms"
```

---

### TASK 18: Charges editor component

**REQUIRED SKILL:** `frontend-ui-design`

> Parallel with Tasks 19–21 — file-disjoint.

**Files:**
- Create: `apps/web/src/features/purchase/po/components/form/po-charges-editor.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx` (create)

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx`:

```tsx
import { describe, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm, FormProvider } from "react-hook-form";
import { POChargesEditor } from "@/features/purchase/po/components/form/po-charges-editor";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

function Harness({ defaults }: { defaults?: Partial<PurchaseOrderFormValues> }) {
    const form = useForm<PurchaseOrderFormValues>({
        defaultValues: { charges: [], ...defaults } as PurchaseOrderFormValues,
    });
    return (
        <FormProvider {...form}>
            <POChargesEditor subtotal={10000} currency="IDR" />
        </FormProvider>
    );
}

describe("POChargesEditor", () => {
    test("starts with no charge rows", () => {
        render(<Harness />);
        expect(screen.queryAllByRole("row", { name: /biaya/i })).toHaveLength(0);
    });

    test("adds a charge row", async () => {
        const user = userEvent.setup();
        render(<Harness />);
        await user.click(screen.getByRole("button", { name: /tambah biaya/i }));
        expect(screen.getByPlaceholderText(/label biaya/i)).toBeInTheDocument();
    });

    test("shows the resolved amount for a percent charge", async () => {
        render(
            <Harness
                defaults={{
                    charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: "11", fixed_amount: "" }],
                }}
            />,
        );
        expect(await screen.findByText(/1\.100/)).toBeInTheDocument();
    });

    test("shows the fixed amount as-is for a fixed charge", () => {
        render(
            <Harness
                defaults={{
                    charges: [{ label: "Ongkir", charge_type: "FIXED", percent_value: "", fixed_amount: "250" }],
                }}
            />,
        );
        expect(screen.getByText(/250/)).toBeInTheDocument();
    });

    test("removes a charge row", async () => {
        const user = userEvent.setup();
        render(
            <Harness
                defaults={{
                    charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: "11", fixed_amount: "" }],
                }}
            />,
        );
        await user.click(screen.getByRole("button", { name: /hapus biaya/i }));
        expect(screen.queryByPlaceholderText(/label biaya/i)).not.toBeInTheDocument();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-charges-editor.test.tsx
```

Expected: FAIL — cannot resolve `po-charges-editor`.

- [ ] **Step 3: Write minimal implementation**

Create `apps/web/src/features/purchase/po/components/form/po-charges-editor.tsx`:

```tsx
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCurrencyAmount } from "@/shared/format";
import { defaultCharge } from "./po-editor-defaults";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const toNumber = (value: string | undefined): number => {
    const parsed = Number(value ?? "");
    return Number.isFinite(parsed) ? parsed : 0;
};

/** Header-level additional charges. Always positive — this module has no discounts. */
export function POChargesEditor({ subtotal, currency }: { subtotal: number; currency: string }) {
    const { control, register, formState } = useFormContext<PurchaseOrderFormValues>();
    const { fields, append, remove } = useFieldArray({ control, name: "charges" });
    const charges = useWatch({ control, name: "charges" }) ?? [];

    return (
        <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">
                    Biaya Tambahan
                </h3>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 font-bold"
                    onClick={() => append(defaultCharge())}
                >
                    <Plus className="h-4 w-4 mr-1.5" /> Tambah Biaya
                </Button>
            </div>

            {fields.map((field, index) => {
                const row = charges[index];
                const isPercent = row?.charge_type !== "FIXED";
                const amount = isPercent
                    ? (subtotal * toNumber(row?.percent_value)) / 100
                    : toNumber(row?.fixed_amount);

                return (
                    <div key={field.id} className="grid grid-cols-[1fr_140px_140px_auto] items-start gap-2">
                        <Input
                            placeholder="Label biaya (mis. PPN)"
                            className="h-9 text-xs font-bold"
                            {...register(`charges.${index}.label` as const)}
                        />
                        <Select
                            defaultValue={row?.charge_type ?? "PERCENT"}
                            onValueChange={(value) =>
                                control.setValue?.(`charges.${index}.charge_type`, value as "PERCENT" | "FIXED")
                            }
                        >
                            <SelectTrigger className="h-9 text-xs font-bold" aria-label="Tipe biaya">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="PERCENT">Persentase</SelectItem>
                                <SelectItem value="FIXED">Nominal</SelectItem>
                            </SelectContent>
                        </Select>
                        {isPercent ? (
                            <Input
                                inputMode="decimal"
                                placeholder="%"
                                className="h-9 text-xs font-bold text-right"
                                {...register(`charges.${index}.percent_value` as const)}
                            />
                        ) : (
                            <Input
                                inputMode="decimal"
                                placeholder="Nominal"
                                className="h-9 text-xs font-bold text-right"
                                {...register(`charges.${index}.fixed_amount` as const)}
                            />
                        )}
                        <div className="flex items-center gap-2">
                            <span className="min-w-24 text-right text-xs font-black tabular-nums">
                                {formatCurrencyAmount(amount, currency)}
                            </span>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Hapus biaya"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                onClick={() => remove(index)}
                            >
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        </div>
                    </div>
                );
            })}

            {formState.errors.charges?.root !== undefined && (
                <p className="text-[11px] font-bold text-destructive">
                    {formState.errors.charges.root.message}
                </p>
            )}
        </section>
    );
}
```

Mount it in `po-editor.tsx`, immediately after the "Baris PO" field array and before the total display, and recompute the displayed grand total:

```tsx
const watchedCharges = useWatch({ control: form.control, name: "charges" }) ?? [];
const chargeTotal = watchedCharges.reduce((sum, charge) => {
    const value =
        charge.charge_type === "FIXED"
            ? Number(charge.fixed_amount ?? 0)
            : (calculatedGrandTotal * Number(charge.percent_value ?? 0)) / 100;
    return sum + (Number.isFinite(value) ? value : 0);
}, 0);
const grandTotal = calculatedGrandTotal + chargeTotal;
```

> `calculatedGrandTotal` (the existing items-only sum) becomes the **subtotal**; `grandTotal` is what the "Total PO" line shows. Pass `subtotal={calculatedGrandTotal}` to `POChargesEditor`.

`onSubmit` needs no change beyond letting `charges` / `payment_terms` flow through the existing `payload = { ...values, ... }` spread.

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-charges-editor.test.tsx src/test/purchase/po/components/po-editor.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components/form apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx
git commit -m "feat(web): add PO additional charges editor"
```

---

### TASK 19: Payment terms editor component

**REQUIRED SKILL:** `frontend-ui-design`

> Parallel with Task 18.

**Files:**
- Create: `apps/web/src/features/purchase/po/components/form/po-payment-terms-editor.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/po-editor.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx` (create)

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx`:

```tsx
import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm, FormProvider } from "react-hook-form";
import { POPaymentTermsEditor } from "@/features/purchase/po/components/form/po-payment-terms-editor";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

function Harness({ terms = [] }: { terms?: PurchaseOrderFormValues["payment_terms"] }) {
    const form = useForm<PurchaseOrderFormValues>({
        defaultValues: { payment_terms: terms } as PurchaseOrderFormValues,
    });
    return (
        <FormProvider {...form}>
            <POPaymentTermsEditor grandTotal={10000} currency="IDR" />
        </FormProvider>
    );
}

describe("POPaymentTermsEditor", () => {
    test("adds a term row", async () => {
        const user = userEvent.setup();
        render(<Harness />);
        await user.click(screen.getByRole("button", { name: /tambah termin/i }));
        expect(screen.getByLabelText(/jatuh tempo/i)).toBeInTheDocument();
    });

    test("shows the resolved amount per term", () => {
        render(<Harness terms={[{ percent_of_total: "30", due_date: "2026-10-01" }]} />);
        expect(screen.getByText(/3\.000/)).toBeInTheDocument();
    });

    test("warns when percentages do not sum to 100", () => {
        render(<Harness terms={[{ percent_of_total: "30", due_date: "2026-10-01" }]} />);
        expect(screen.getByText(/harus tepat 100/i)).toBeInTheDocument();
    });

    test("shows no warning at exactly 100", () => {
        render(
            <Harness
                terms={[
                    { percent_of_total: "30", due_date: "2026-10-01" },
                    { percent_of_total: "70", due_date: "2026-11-01" },
                ]}
            />,
        );
        expect(screen.queryByText(/harus tepat 100/i)).not.toBeInTheDocument();
    });

    test("removes a term row", async () => {
        const user = userEvent.setup();
        render(<Harness terms={[{ percent_of_total: "100", due_date: "2026-10-01" }]} />);
        await user.click(screen.getByRole("button", { name: /hapus termin/i }));
        expect(screen.queryByLabelText(/jatuh tempo/i)).not.toBeInTheDocument();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-payment-terms.test.tsx
```

Expected: FAIL — cannot resolve `po-payment-terms-editor`.

- [ ] **Step 3: Write minimal implementation**

Create `apps/web/src/features/purchase/po/components/form/po-payment-terms-editor.tsx`:

```tsx
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrencyAmount } from "@/shared/format";
import { defaultPaymentTerm } from "./po-editor-defaults";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const toNumber = (value: string | undefined): number => {
    const parsed = Number(value ?? "");
    return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * Payment terms are percentages of the grand total. The last term absorbs the
 * rounding residual server-side, so the preview here is indicative only.
 */
export function POPaymentTermsEditor({ grandTotal, currency }: { grandTotal: number; currency: string }) {
    const { control, register } = useFormContext<PurchaseOrderFormValues>();
    const { fields, append, remove } = useFieldArray({ control, name: "payment_terms" });
    const terms = useWatch({ control, name: "payment_terms" }) ?? [];

    // Compare in basis points so 33.33 + 33.33 + 33.34 reads as exactly 100.
    const totalBps = terms.reduce((sum, term) => sum + Math.round(toNumber(term.percent_of_total) * 100), 0);
    const isBalanced = terms.length === 0 || totalBps === 10_000;

    return (
        <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">
                    Termin Pembayaran
                </h3>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 font-bold"
                    onClick={() => append(defaultPaymentTerm())}
                >
                    <Plus className="h-4 w-4 mr-1.5" /> Tambah Termin
                </Button>
            </div>

            {fields.map((field, index) => {
                const percent = toNumber(terms[index]?.percent_of_total);
                return (
                    <div key={field.id} className="grid grid-cols-[120px_1fr_auto] items-center gap-2">
                        <Input
                            inputMode="decimal"
                            placeholder="%"
                            aria-label={`Persentase termin ${index + 1}`}
                            className="h-9 text-xs font-bold text-right"
                            {...register(`payment_terms.${index}.percent_of_total` as const)}
                        />
                        <Input
                            type="date"
                            aria-label={`Jatuh tempo termin ${index + 1}`}
                            className="h-9 text-xs font-bold"
                            {...register(`payment_terms.${index}.due_date` as const)}
                        />
                        <div className="flex items-center gap-2">
                            <span className="min-w-24 text-right text-xs font-black tabular-nums">
                                {formatCurrencyAmount((grandTotal * percent) / 100, currency)}
                            </span>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Hapus termin"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                onClick={() => remove(index)}
                            >
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        </div>
                    </div>
                );
            })}

            {!isBalanced && (
                <p className="text-[11px] font-bold text-destructive">
                    Total persentase termin pembayaran harus tepat 100% (saat ini {(totalBps / 100).toFixed(2)}%)
                </p>
            )}
        </section>
    );
}
```

Mount it in `po-editor.tsx` directly below `<POChargesEditor />`, passing `grandTotal={grandTotal}` (the charges-inclusive total computed in Task 18).

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-payment-terms.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components/form apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx
git commit -m "feat(web): add PO payment terms editor"
```

---

### TASK 20: Lines-table footer breakdown + payment status badge

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-lines-table.tsx`
- Create: `apps/web/src/features/purchase/po/components/po-payment-status-badge.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-detail.test.tsx`

- [ ] **Step 1: Write the failing test**

Append to `apps/web/src/test/purchase/po/components/po-detail.test.tsx`:

```tsx
import { PurchaseOrderPaymentStatusBadge } from "@/features/purchase/po/components/po-payment-status-badge";

describe("PurchaseOrderPaymentStatusBadge", () => {
    test("labels each state in Indonesian", () => {
        const { rerender } = render(<PurchaseOrderPaymentStatusBadge status="UNPAID" />);
        expect(screen.getByText(/belum dibayar/i)).toBeInTheDocument();

        rerender(<PurchaseOrderPaymentStatusBadge status="PARTIALLY_PAID" />);
        expect(screen.getByText(/sebagian/i)).toBeInTheDocument();

        rerender(<PurchaseOrderPaymentStatusBadge status="PAID" />);
        expect(screen.getByText(/lunas/i)).toBeInTheDocument();
    });
});

describe("PO lines table footer", () => {
    test("shows subtotal, each charge, and the grand total", () => {
        render(
            <POLinesTable
                lines={[]}
                currency="IDR"
                totals={{
                    ordered_qty: 0,
                    received_qty: 0,
                    missing_qty: 0,
                    cancelled_qty: 0,
                    open_qty: 0,
                    subtotal_amount: 10000,
                    subtotal_amount_idr: 10000,
                    total_amount: 11100,
                    total_amount_idr: 11100,
                }}
                charges={[
                    { slug: "poc-1", label: "PPN", charge_type: "PERCENT", percent_value: 11, amount: 1100, amount_idr: 1100 },
                ]}
            />,
        );

        expect(screen.getByText(/subtotal/i)).toBeInTheDocument();
        expect(screen.getByText("PPN (11%)")).toBeInTheDocument();
        expect(screen.getByText(/total po/i)).toBeInTheDocument();
    });

    test("renders no charge rows when there are none", () => {
        render(
            <POLinesTable
                lines={[]}
                currency="IDR"
                totals={{
                    ordered_qty: 0,
                    received_qty: 0,
                    missing_qty: 0,
                    cancelled_qty: 0,
                    open_qty: 0,
                    subtotal_amount: 10000,
                    subtotal_amount_idr: 10000,
                    total_amount: 10000,
                    total_amount_idr: 10000,
                }}
                charges={[]}
            />,
        );
        expect(screen.queryByText("PPN (11%)")).not.toBeInTheDocument();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-detail.test.tsx
```

Expected: FAIL — cannot resolve `po-payment-status-badge`; `POLinesTable` has no `charges` prop.

- [ ] **Step 3: Write minimal implementation**

Create `apps/web/src/features/purchase/po/components/po-payment-status-badge.tsx`, mirroring `po-status-badge.tsx`:

```tsx
import { cn } from "@/lib/utils";
import type { PurchaseOrderPaymentStatusDTO } from "@erp/shared/enums";

const PAYMENT_STATUS_STYLES: Record<string, string> = {
    UNPAID: "bg-muted text-muted-foreground border-border",
    PARTIALLY_PAID: "bg-warning/10 text-warning border-warning/30",
    PAID: "bg-success/10 text-success border-success/30",
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
    UNPAID: "Belum Dibayar",
    PARTIALLY_PAID: "Dibayar Sebagian",
    PAID: "Lunas",
};

export function PurchaseOrderPaymentStatusBadge({ status }: { status: PurchaseOrderPaymentStatusDTO }) {
    return (
        <span
            className={cn(
                "inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap",
                PAYMENT_STATUS_STYLES[status] ?? "bg-muted text-muted-foreground border-border",
            )}
        >
            {PAYMENT_STATUS_LABELS[status] ?? status}
        </span>
    );
}
```

In `po-lines-table.tsx`, add a `charges` prop and replace the single "Total" `<tfoot>` row with three tiers. The table has 11 columns; the label spans the first 8 and the amount sits in the price column, matching the existing row's layout:

```tsx
            <tfoot>
                <tr className="border-t bg-muted/30">
                    <td colSpan={8} className="px-3 py-2 text-right text-[11px] font-black uppercase tracking-widest">
                        Subtotal
                    </td>
                    <td className="px-3 py-2 text-right text-xs font-black tabular-nums">
                        {formatCurrencyAmount(totals.subtotal_amount, currency)}
                    </td>
                    <td className="px-3 py-2 text-right text-xs font-bold tabular-nums text-muted-foreground">
                        {currency !== "IDR" ? formatIdr(totals.subtotal_amount_idr) : null}
                    </td>
                    <td />
                </tr>

                {charges.map((charge) => (
                    <tr key={charge.slug} className="bg-muted/10">
                        <td colSpan={8} className="px-3 py-1.5 text-right text-[11px] font-bold text-muted-foreground">
                            {charge.charge_type === "PERCENT" && charge.percent_value !== null
                                ? `${charge.label} (${charge.percent_value}%)`
                                : charge.label}
                        </td>
                        <td className="px-3 py-1.5 text-right text-xs font-bold tabular-nums">
                            {formatCurrencyAmount(charge.amount, currency)}
                        </td>
                        <td className="px-3 py-1.5 text-right text-xs font-bold tabular-nums text-muted-foreground">
                            {currency !== "IDR" ? formatIdr(charge.amount_idr) : null}
                        </td>
                        <td />
                    </tr>
                ))}

                <tr className="border-t-2 bg-muted/50">
                    <td colSpan={8} className="px-3 py-2 text-right text-[11px] font-black uppercase tracking-widest">
                        Total PO
                    </td>
                    <td className="px-3 py-2 text-right text-sm font-black tabular-nums">
                        {formatCurrencyAmount(totals.total_amount, currency)}
                    </td>
                    <td className="px-3 py-2 text-right text-xs font-bold tabular-nums text-muted-foreground">
                        {currency !== "IDR" ? formatIdr(totals.total_amount_idr) : null}
                    </td>
                    <td />
                </tr>
            </tfoot>
```

Widen the `totals` prop type with `subtotal_amount: number; subtotal_amount_idr: number;` and add `charges: PurchaseOrderChargeResponseDTO[]` (default `[]`).

> The per-qty footer cells the old single row rendered are dropped: with three tiers, repeating qty totals on each is noise. If those numbers are needed, keep them on the Subtotal row only by replacing its `colSpan={8}` with the original per-column cells.

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-detail.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components apps/web/src/test/purchase/po/components/po-detail.test.tsx
git commit -m "feat(web): show PO charge breakdown and payment status badge"
```

---

### TASK 21: Detail page — payment terms card + Bayar action

**REQUIRED SKILL:** `frontend-ui-design` and `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/po-payment-terms-card.tsx`
- Modify: `apps/web/src/features/purchase/po/components/po-detail.tsx:43-47` (permission flags), CardHeader, and the Baris PO card
- Test: `apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx`

- [ ] **Step 1: Write the failing test**

Append to `apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx`:

```tsx
import { POPaymentTermsCard } from "@/features/purchase/po/components/po-payment-terms-card";

const terms = [
    { slug: "pot-1", percent_of_total: 50, due_date: "2026-10-01", amount: 5000, amount_idr: 5000, status: "PAID" as const, paid_at: "2026-09-15" },
    { slug: "pot-2", percent_of_total: 50, due_date: "2026-11-01", amount: 5000, amount_idr: 5000, status: "UNPAID" as const, paid_at: null },
];

describe("POPaymentTermsCard", () => {
    test("lists every term with its due date and amount", () => {
        render(<POPaymentTermsCard terms={terms} currency="IDR" canPay onPay={vi.fn()} isPaying={false} />);
        expect(screen.getAllByText(/5\.000/)).toHaveLength(2);
        expect(screen.getByText(/01 Okt 2026/i)).toBeInTheDocument();
    });

    test("shows a Bayar button only on unpaid terms", () => {
        render(<POPaymentTermsCard terms={terms} currency="IDR" canPay onPay={vi.fn()} isPaying={false} />);
        expect(screen.getAllByRole("button", { name: /bayar/i })).toHaveLength(1);
    });

    test("hides every Bayar button without the pay permission", () => {
        render(<POPaymentTermsCard terms={terms} currency="IDR" canPay={false} onPay={vi.fn()} isPaying={false} />);
        expect(screen.queryByRole("button", { name: /bayar/i })).not.toBeInTheDocument();
    });

    test("calls onPay with the term slug", async () => {
        const user = userEvent.setup();
        const onPay = vi.fn();
        render(<POPaymentTermsCard terms={terms} currency="IDR" canPay onPay={onPay} isPaying={false} />);
        await user.click(screen.getByRole("button", { name: /bayar/i }));
        expect(onPay).toHaveBeenCalledWith("pot-2");
    });

    test("disables the button while a payment is in flight", () => {
        render(<POPaymentTermsCard terms={terms} currency="IDR" canPay onPay={vi.fn()} isPaying />);
        expect(screen.getByRole("button", { name: /bayar/i })).toBeDisabled();
    });

    test("renders an empty state when the PO has no terms", () => {
        render(<POPaymentTermsCard terms={[]} currency="IDR" canPay onPay={vi.fn()} isPaying={false} />);
        expect(screen.getByText(/belum ada termin/i)).toBeInTheDocument();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-payment-terms.test.tsx
```

Expected: FAIL — cannot resolve `po-payment-terms-card`.

- [ ] **Step 3: Write minimal implementation**

Create `apps/web/src/features/purchase/po/components/po-payment-terms-card.tsx`:

```tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatCurrencyAmount, formatDateShort } from "@/shared/format";
import { cn } from "@/lib/utils";
import type { PurchaseOrderPaymentTermResponseDTO } from "@erp/shared/purchase/po/po.schema";

export function POPaymentTermsCard({
    terms,
    currency,
    canPay,
    onPay,
    isPaying,
}: {
    terms: PurchaseOrderPaymentTermResponseDTO[];
    currency: string;
    canPay: boolean;
    onPay: (termSlug: string) => void;
    isPaying: boolean;
}) {
    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-sm font-black uppercase tracking-widest">
                    Termin Pembayaran
                </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
                {terms.length === 0 ? (
                    <p className="text-xs font-bold text-muted-foreground">Belum ada termin pembayaran.</p>
                ) : (
                    terms.map((term, index) => (
                        <div
                            key={term.slug}
                            className={cn(
                                "flex items-center justify-between gap-3 rounded-md border px-3 py-2",
                                term.status === "PAID" ? "border-success/30 bg-success/5" : "border-border",
                            )}
                        >
                            <div className="flex flex-col">
                                <span className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">
                                    Termin {index + 1} — {term.percent_of_total}%
                                </span>
                                <span className="text-xs font-bold">
                                    Jatuh tempo {formatDateShort(term.due_date)}
                                </span>
                            </div>
                            <div className="flex items-center gap-3">
                                <span className="text-sm font-black tabular-nums">
                                    {formatCurrencyAmount(term.amount, currency)}
                                </span>
                                {term.status === "PAID" ? (
                                    <span className="text-[10px] font-black uppercase tracking-widest text-success">
                                        Lunas
                                    </span>
                                ) : canPay ? (
                                    <Button
                                        size="sm"
                                        className="h-8 font-bold"
                                        disabled={isPaying}
                                        onClick={() => onPay(term.slug)}
                                    >
                                        Bayar
                                    </Button>
                                ) : null}
                            </div>
                        </div>
                    ))
                )}
            </CardContent>
        </Card>
    );
}
```

In `po-detail.tsx`:

```tsx
const canPay = has(poPermission(po.category, "pay"));
const { payTerm } = useActionPurchaseOrderPayTerm();
```

Render the payment-status badge beside the existing status badge in the CardHeader:

```tsx
<PurchaseOrderStatusBadge status={po.status} />
<PurchaseOrderPaymentStatusBadge status={po.payment_status} />
```

and mount the card below the "Baris PO" card:

```tsx
<POPaymentTermsCard
    terms={po.payment_terms ?? []}
    currency={po.currency}
    canPay={canPay}
    isPaying={payTerm.isPending}
    onPay={(termSlug) =>
        payTerm.mutate({ slug: po.slug, termSlug, body: { expected_version: po.version } })
    }
/>
```

Also pass the new props to the lines table:

```tsx
totals={{ /* ...existing qty fields... */,
    subtotal_amount: po.subtotal_amount,
    subtotal_amount_idr: po.subtotal_amount_idr,
    total_amount: po.total_amount,
    total_amount_idr: po.total_amount_idr,
}}
charges={po.charges ?? []}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/web && vitest run src/test/purchase/po/components
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components apps/web/src/test/purchase/po/components
git commit -m "feat(web): show PO payment terms with a per-term pay action"
```

---

### TASK 22: Filter dialog — `payment_status`

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-filter-dialog.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-filters.test.tsx`

- [ ] **Step 1: Write the failing test**

Append to `apps/web/src/test/purchase/po/components/po-filters.test.tsx`:

```tsx
describe("payment status filter", () => {
    test("applies the selected payment status", async () => {
        const user = userEvent.setup();
        const applyFilters = vi.fn();
        render(<POFilterDialog table={{ ...tableStub, applyFilters }} />);

        await user.click(screen.getByRole("button", { name: /filter/i }));
        await user.click(screen.getByLabelText(/status pembayaran/i));
        await user.click(screen.getByRole("option", { name: /lunas/i }));
        await user.click(screen.getByRole("button", { name: /terapkan/i }));

        expect(applyFilters).toHaveBeenCalledWith(expect.objectContaining({ paymentStatus: "PAID" }));
    });

    test("counts payment status as an active filter", () => {
        render(<POFilterDialog table={{ ...tableStub, paymentStatus: "UNPAID" }} />);
        expect(screen.getByText("1")).toBeInTheDocument();
    });

    test("reset clears the payment status", async () => {
        const user = userEvent.setup();
        const applyFilters = vi.fn();
        render(<POFilterDialog table={{ ...tableStub, paymentStatus: "UNPAID", applyFilters }} />);

        await user.click(screen.getByRole("button", { name: /filter/i }));
        await user.click(screen.getByRole("button", { name: /reset semua/i }));

        expect(applyFilters).toHaveBeenCalledWith(expect.objectContaining({ paymentStatus: null }));
    });
});
```

> `tableStub` is the existing `PurchaseOrderTableState` stub in this file; add `paymentStatus: undefined` to it so it still satisfies the widened type.

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-filters.test.tsx
```

Expected: FAIL — no `status pembayaran` control.

- [ ] **Step 3: Write minimal implementation**

Extend `FilterDraft` (lines 20–24):

```ts
interface FilterDraft {
    supplierSlug: string | undefined;
    poMonth: number | undefined;
    poYear: number | undefined;
    paymentStatus: PurchaseOrderPaymentStatusDTO | undefined;
}
```

Extend `initial()`, `handleApply`, `handleResetAll`, and `activeCount`:

```ts
    const initial = (): FilterDraft => ({
        supplierSlug: table.supplierSlug,
        poMonth: table.poMonth,
        poYear: table.poYear,
        paymentStatus: table.paymentStatus,
    });

    const handleApply = () => {
        table.applyFilters({
            supplierSlug: draft.supplierSlug ?? null,
            poMonth: draft.poMonth ?? null,
            poYear: draft.poYear ?? null,
            paymentStatus: draft.paymentStatus ?? null,
        });
        setOpen(false);
    };

    const handleResetAll = () => {
        setDraft({ supplierSlug: undefined, poMonth: undefined, poYear: undefined, paymentStatus: undefined });
        table.applyFilters({ supplierSlug: null, poMonth: null, poYear: null, paymentStatus: null });
        setOpen(false);
    };

    const activeCount = [
        table.supplierSlug,
        table.poMonth,
        table.poYear,
        table.paymentStatus,
    ].filter((v) => v !== undefined && v !== null).length;
```

Add the control inside the filter body, after the supplier block (lines 113–131):

```tsx
                    <div className="flex flex-col gap-1.5">
                        <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Status Pembayaran
                        </label>
                        <SelectFilter
                            placeholder="Semua status"
                            className="h-9 text-xs font-bold w-full"
                            value={draft.paymentStatus ?? null}
                            onChange={(val) =>
                                setDraft({
                                    ...draft,
                                    paymentStatus: val ? (String(val) as PurchaseOrderPaymentStatusDTO) : undefined,
                                })
                            }
                            onReset={() => setDraft({ ...draft, paymentStatus: undefined })}
                            options={[
                                { value: "UNPAID", label: "Belum Dibayar" },
                                { value: "PARTIALLY_PAID", label: "Dibayar Sebagian" },
                                { value: "PAID", label: "Lunas" },
                            ]}
                        />
                    </div>
```

Update the dialog subtitle from `"Saring berdasarkan supplier"` to `"Saring berdasarkan supplier dan status pembayaran"`.

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-filters.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components/po-filter-dialog.tsx apps/web/src/test/purchase/po/components/po-filters.test.tsx
git commit -m "feat(web): filter PO list by payment status"
```

---

### TASK 23: Amend dialog — reschedule unpaid terms

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-actions.test.tsx`

- [ ] **Step 1: Write the failing test**

Append to `apps/web/src/test/purchase/po/components/po-actions.test.tsx`:

```tsx
describe("amend dialog payment terms", () => {
    const po = {
        ...poResponseFixture,
        payment_terms: [
            { slug: "pot-1", percent_of_total: 50, due_date: "2026-10-01", amount: 5000, amount_idr: 5000, status: "PAID" as const, paid_at: "2026-09-15" },
            { slug: "pot-2", percent_of_total: 50, due_date: "2026-11-01", amount: 5000, amount_idr: 5000, status: "UNPAID" as const, paid_at: null },
        ],
    };

    test("renders paid terms as read-only", () => {
        render(<AmendDialog po={po} open onOpenChange={vi.fn()} />);
        expect(screen.getByLabelText(/jatuh tempo termin 1/i)).toBeDisabled();
        expect(screen.getByLabelText(/jatuh tempo termin 2/i)).toBeEnabled();
    });

    test("submits every term, paid ones carrying their slug", async () => {
        const user = userEvent.setup();
        const amendMock = mockAmendMutation();
        render(<AmendDialog po={po} open onOpenChange={vi.fn()} />);

        await user.type(screen.getByLabelText(/alasan/i), "reschedule");
        await user.click(screen.getByRole("button", { name: /simpan/i }));

        expect(amendMock).toHaveBeenCalledWith(
            expect.objectContaining({
                body: expect.objectContaining({
                    payment_terms: [
                        expect.objectContaining({ slug: "pot-1", percent_of_total: 50 }),
                        expect.objectContaining({ percent_of_total: 50 }),
                    ],
                }),
            }),
        );
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-actions.test.tsx
```

Expected: FAIL — the amend dialog renders no term inputs.

- [ ] **Step 3: Write minimal implementation**

In `amend-dialog.tsx`, hold the terms in local state seeded from the PO, disable PAID rows, and send the whole array:

```tsx
type AmendTermDraft = {
    slug: string;
    percent_of_total: number;
    due_date: string;
    locked: boolean;
};

const [terms, setTerms] = useState<AmendTermDraft[]>(() =>
    (po.payment_terms ?? []).map((term) => ({
        slug: term.slug,
        percent_of_total: term.percent_of_total,
        due_date: new Date(term.due_date).toISOString().slice(0, 10),
        locked: term.status === "PAID",
    })),
);
```

Render one row per term:

```tsx
{terms.map((term, index) => (
    <div key={term.slug} className="grid grid-cols-[100px_1fr] items-center gap-2">
        <span className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">
            {term.percent_of_total}%
        </span>
        <Input
            type="date"
            aria-label={`Jatuh tempo termin ${index + 1}`}
            disabled={term.locked}
            value={term.due_date}
            onChange={(event) =>
                setTerms((prev) =>
                    prev.map((row, i) => (i === index ? { ...row, due_date: event.target.value } : row)),
                )
            }
            className="h-9 text-xs font-bold"
        />
    </div>
))}
```

and include them in the submit payload. PAID terms keep their `slug` so the backend can match them; unpaid terms are sent without one so they get fresh slugs:

```tsx
    amend.mutate({
        slug: po.slug,
        body: {
            expected_version: po.version,
            reason,
            ...(terms.length === 0
                ? {}
                : {
                      payment_terms: terms.map((term) => ({
                          ...(term.locked ? { slug: term.slug } : {}),
                          percent_of_total: term.percent_of_total,
                          due_date: term.due_date,
                      })),
                  }),
        },
    });
```

> Percentages are not editable in the amend dialog — the spec allows rescheduling unpaid terms, and changing a percentage would move a PAID term's amount and hit `PAID_PAYMENT_TERM_LOCKED`. Only `due_date` is editable, and only on unpaid rows.

- [ ] **Step 4: Run test to verify it passes**

```bash
cd apps/web && vitest run src/test/purchase/po/components/po-actions.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components/actions/amend-dialog.tsx apps/web/src/test/purchase/po/components/po-actions.test.tsx
git commit -m "feat(web): reschedule unpaid PO payment terms from the amend dialog"
```

---

### TASK 24: Frontend security review gate + full FE gate

**REQUIRED SKILL:** `frontend-security-review`

**Files:** all of `apps/web/src/features/purchase/po/` touched in Tasks 14–23.

- [ ] **Step 1: Run the review**

Load `frontend-security-review` and check:
- The "Bayar" button is gated on `has(poPermission(po.category, "pay"))` — and the FE gate is UX only, the BE 403 is the real control.
- No route or component derives permission from the PO's own payload rather than the user's permission set.
- Every response is parsed through `ResponsePurchaseOrderSchema` before reaching the UI.
- `encodeURIComponent` wraps both `slug` and `termSlug` in the pay URL.

- [ ] **Step 2: Run the full frontend gate**

```bash
cd apps/web && bun run check && vitest run
```

Expected: both clean.

- [ ] **Step 3: Commit any fixes**

```bash
git add apps/web/src
git commit -m "fix(web): address frontend security review findings"
```

Skip if the review found nothing.

---

## Final Phase — whole-branch review

> Runs after **both** tracks are complete.

### TASK 25: Whole-branch code review

**REQUIRED SKILL:** `backend-code-review` and `frontend-code-review` (or `requesting-code-review` for a single whole-branch pass)

- [ ] **Step 1: Run the monorepo gate**

```bash
bun run gate
```

Expected: turbo runs `gate` across `packages/shared`, `apps/api`, `apps/web` — all clean.

- [ ] **Step 2: Review the branch diff**

```bash
git diff dev...HEAD --stat
```

Load `backend-code-review` for the `apps/api` + `packages/shared` diff and `frontend-code-review` for the `apps/web` diff.

- [ ] **Step 3: Commit any fixes, then finish the branch**

```bash
git add -A && git status
git commit -m "fix(purchase): address code review findings"
```

Then use `superpowers:finishing-a-development-branch` to open the PR to `dev`.

---

## Self-Review

Run against the spec (`docs/superpowers/specs/2026-09-03-po-taxes-payment-terms-design.md`) after the plan is written.

### 1. Spec coverage

| Spec section | Covered by |
|---|---|
| §2.1–2.2 Charge & term semantics | Tasks 2, 5, 6 |
| §2.3 `PurchaseOrderCharge` model | Task 4 |
| §2.4 `PurchaseOrderPaymentTerm` model | Task 4 |
| §2.5 Rounding residual | Task 6 (terms only — see Constraint 12) |
| §2.6 Invariants | Task 2 (Zod), Task 4 (`@@unique`), Task 10 (PAID lock) |
| §3.1 Draft create/replace | Task 8 |
| §3.2 Order freeze | Task 10 step 3a |
| §3.3 Amend payment terms | Task 10 step 3b |
| §3.4 Pay endpoint | Tasks 11, 12 |
| §3.5 Per-category pay permission | Tasks 3, 7, 12, 14 |
| §4.1 Input schemas | Task 2 |
| §4.2 Response schemas | Task 3 |
| §4.3 Query filter | Tasks 2, 9, 15, 16, 22 |
| §5 Frontend surfaces | Tasks 17–23 |
| §6 Error contract | Tasks 10, 11, 12 (400/403/404/409) |
| §7 Testing | Every task's Steps 1–4, plus Tasks 13, 24, 25 |
| §8 Non-goals | Nothing in the plan adds per-line charges, partial payment, item editing in amend, due-date notifications, or renames `total_amount` |
| §9 Fork point | Global Constraint 1 + the Track headers |
| §10/§11 SOP Compliance | Global Constraints 2–13; every task cites its REQUIRED SKILL |

No spec section is unaddressed.

### 2. Placeholder scan

No "TBD", "TODO", "implement later", "similar to Task N", or bare "add error handling" appears. Every code step carries the actual code. Three places deliberately reference existing code rather than repeating it — the unchanged bodies of `assertPurchaseDecimalBounds`'s rate check (Task 5), `mapPurchaseOrderTimeline`'s `REMAINDER_CANCELLED` branch (Task 9), and `PurchaseOrderFormSchema`'s existing superRefines (Task 17) — each marked `...unchanged...` at a precise, cited line range. These are edit anchors, not omissions.

### 3. Type consistency

- `calculatePurchaseOrderTotals` returns `{ subtotalAmount, subtotalAmountIdr, totalAmount, totalAmountIdr, resolvedCharges }` in Task 5 and is consumed with exactly those names in Tasks 8 and 10.
- `ResolvedCharge` (`{ label, chargeType, percentValue, amount, amountIdr, sortOrder }`) and `ResolvedPaymentTerm` (`{ percentOfTotal, dueDate, amount, amountIdr, sortOrder }`) are defined in Tasks 5/6 and used verbatim in Task 8's `createChargesAndPaymentTerms` and Task 10's amend writer.
- `payPurchaseOrderPaymentTerm(slug, termSlug, body, actorEmail, actor)` has the same 5-arg signature in Tasks 10 (test), 11 (impl), and 12 (controller).
- The route param is `:term_slug` everywhere (Task 12), matching `ParamPurchaseOrderPaymentTermSchema`'s `term_slug` key from Task 2 — **not** the spec's `:termSlug`.
- FE `payTerm.mutate({ slug, termSlug, body })` is identical in Tasks 16 (hook) and 21 (detail page).
- `PurchaseOrderPaymentStatusDTO` is the type used for `payment_status` in Tasks 9, 16, 20, 22.
- `defaultCharge()` / `defaultPaymentTerm()` are defined in Task 17 and imported in Tasks 18 and 19.

### Two ordering notes carried into the tasks

1. **Task 10 depends on Task 11.** Task 10's third test calls `payPurchaseOrderPaymentTerm`. Implement Task 11's Step 3 before running Task 10's Step 4. Flagged in Task 10's Step 2.
2. **`PurchaseOrderPaymentTermInputSchema` gains an optional `slug`** in Task 10, not Task 2 — it exists only for the amend path's PAID-term matching. Flagged in Task 10's Step 1 note.
