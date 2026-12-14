type BulkApproveResponse = import("@erp/shared/purchase/po/candidates/candidates.schema").ResponsePurchaseRmCandidateBulkApproveDTO;

/** One bulk approve result row: APPROVED with its Work Order, or FAILED with a code and message. */
export const bulkApproveResult = (id: number, ok: boolean): BulkApproveResponse["results"][number] => ok
    ? { work_order_id: id, status: "APPROVED", code: null, message: null, work_order: { id, version: 2, status: "APPROVED", quantity: 100, approved_by: "a@b.c", approved_at: null } }
    : { work_order_id: id, status: "FAILED", code: "STALE_RM_WORK_ORDER", message: "Work Order berubah. Muat ulang sebelum approve", work_order: null };

type PickerCategoryFake = {
    slug: string;
    name: string;
    treatment: import("@erp/shared").PurchaseChargeTreatmentDTO;
    billed_by: import("@erp/shared").PurchaseChargeBilledByDTO;
};

/**
 * FQ03 (CODE fe r2 F4): the `useChargeCategorySelector` result a component test mocks, instead of the service
 * below the hook. Merges `extraOptions` like the real hook, so a PO's own retired category still resolves.
 */
export const chargeCategorySelectorFake = (categories: readonly PickerCategoryFake[]) =>
    ({ extraOptions = [] }: { extraOptions?: readonly PickerCategoryFake[] } = {}) => {
        const known = new Set(categories.map((item) => item.slug));
        const items = [...categories, ...extraOptions.filter((extra) => !known.has(extra.slug))];
        return {
            options: items.map((item) => ({ value: item.slug, label: item.name, description: `${item.treatment} · ${item.billed_by}` })),
            bySlug: new Map(items.map((item) => [item.slug, item])),
            isLoading: false,
            error: null,
        };
    };

/**
 * T18 (wo-single-approval, plan N7): the PO-level fields every PO response carries since the contract made them
 * required. Spread this into a typed `ResponsePurchaseOrderDTO` fixture; detail-only fields are null, as on a list row.
 */
export const WO_SINGLE_APPROVAL_FIELDS = {
    no_additional_charges: false, vat_exempt: false, published_without_approval: false,
    completeness_missing: null, item_extras: null, amend_choice_changes: null,
} as const;

/**
 * FQ03 (CODE branch w8 F1): empty results of the data hooks the PO editor calls, for a component test that mocks the
 * feature hook modules. The editor needs no supplier, warehouse, rate, or RM list to render a draft it receives as a prop.
 */
export const emptyEditorDataHooks = {
    supplierOptions: () => ({ options: [], isLoading: false, isError: false, refetch: () => undefined }),
    warehouseQuery: () => ({ data: [], isLoading: false, isError: false, refetch: () => undefined }),
    exchangeRates: () => ({ rates: { id: "r", base: "IDR", rates: {}, fetched_at: new Date(), stale: false }, isLoading: false, isFetching: false, error: null }),
    // `usePurchaseOrderItemOptions` of the line editor: no item options (the editor reads the items of the PO supplier, not `/inventory/rm`).
    itemOptions: () => ({ options: [], isSuccess: true, isLoading: false, isFetching: false, isError: false, error: null, refetch: () => undefined }),
};

export const bulkApproveResponse = (results: BulkApproveResponse["results"]): BulkApproveResponse => ({
    approved_count: results.filter((row) => row.status === "APPROVED").length,
    failed_count: results.filter((row) => row.status === "FAILED").length,
    results,
});

export const fullDraftPoFixture = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-new",
    po_number: null,
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL",
    source: "MANUAL",
    status: "DRAFT",
    currency: "IDR",
    exchange_rate: 1,
    exchange_rate_date: null,
    exchange_rate_history_id: null,
    rate_locked: false,
    version: 1,
    po_date: "2026-08-14T00:00:00.000Z",
    expected_delivery_date: null,
    notes: null,
    total_amount: 50000,
    total_amount_idr: 50000, supplier_payable_amount: 50000, supplier_payable_amount_idr: 50000,
    subtotal_amount: 50000,
    subtotal_amount_idr: 50000,
    payment_status: "UNPAID",
    ordered_by: null,
    ordered_at: null,
    cancelled_by: null,
    cancelled_at: null,
    created_by: "a@test.local",
    updated_by: "a@test.local",
    created_at: "2026-08-14T00:00:00.000Z",
    updated_at: "2026-08-14T00:00:00.000Z",
    item_count: 0,
    ordered_qty: 0,
    net_received_qty: 0,
    missing_qty: 0,
    cancelled_qty: 0,
    open_qty: 0,
    items: [],
    receipts: [],
    timeline: [],
};

import { ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponsePurchaseApprovalCorrectionDTO, ResponsePurchaseApprovalDTO } from "@erp/shared/purchase/approval/approval.schema";

type ItemSeed = { rmSlug: string; code?: string; name?: string; qty: number; price: number };
type ApprovalSeed = { submission_no: number; decision: ResponsePurchaseApprovalDTO["decision"]; reason?: string | null; corrections: ResponsePurchaseApprovalCorrectionDTO[] };

// T34 (BR18, N8): a PO line carries the required item fields and no `rm`. The seed key names the line and the SKU.
const seedItemId = (key: string): string =>
    `00000000-0000-4000-8000-${Array.from(key).map((ch) => ch.charCodeAt(0).toString(16).padStart(2, "0")).join("").padEnd(12, "0").slice(0, 12)}`;

export const buildItem = ({ rmSlug, code = rmSlug.toUpperCase(), name = rmSlug, qty, price }: ItemSeed) => ({
    slug: `poi-${rmSlug}`, item: { id: seedItemId(rmSlug), sku: code, name, type: "RM" as const },
    unit: { id: 13, name: "kg" }, item_unit: { id: 13, name: "kg" }, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: qty, unit_locked: false,
    ordered_qty: qty, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: qty, manual_qty: qty, manual_reason: null,
    unit_price: price, unit_price_idr: price, line_total: qty * price, line_total_idr: qty * price,
    expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
});

/** Item ids of the S4-1 editor tests: real UUID text, as the wire schema requires (L275). */
export const ITEM_SHR10 = "00000000-0000-4000-8000-0000000000a1";
export const ITEM_KA06 = "00000000-0000-4000-8000-0000000000a2";
export const UNIT_PCS = 11;
export const UNIT_ROLL = 12;
export const UNIT_KG = 13;

type ItemLineSeed = {
    slug?: string; itemId?: string; sku?: string; name?: string; type?: "FG" | "RM";
    unitId?: number; unitName?: string; itemUnitId?: number; itemUnitName?: string; ratio?: { n: string; d: string };
    qty: number; price: number; unitLocked?: boolean;
};

/** S4-1 PO line (BR18): the item fields only, no `rm`. Default: SHR-10 in ROLL (= 500 PCS). */
export const buildItemLine = ({
    slug = "poi-shr10", itemId = ITEM_SHR10, sku = "SHR-10", name = "Sachet Shrink 10", type = "FG",
    unitId = UNIT_ROLL, unitName = "ROLL", itemUnitId = UNIT_PCS, itemUnitName = "PCS", ratio = { n: "500", d: "1" }, qty, price, unitLocked = false,
}: ItemLineSeed) => ({
    slug, item: { id: itemId, sku, name, type }, unit: { id: unitId, name: unitName }, item_unit: { id: itemUnitId, name: itemUnitName },
    item_unit_ratio: ratio, item_unit_qty: qty * Number(ratio.n) / Number(ratio.d), unit_locked: unitLocked,
    ordered_qty: qty, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: qty, manual_qty: qty, manual_reason: null,
    unit_price: price, unit_price_idr: price, line_total: qty * price, line_total_idr: qty * price,
    expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
});

/** The item fields (BR18) that replace `rm` on a hand-written PO line: SHR-10 in ROLL (= 500 PCS), no shipment yet. */
export const SHR10_ROLL_LINE_FIELDS = {
    item: { id: ITEM_SHR10, sku: "SHR-10", name: "Sachet Shrink 10", type: "FG" as const },
    unit: { id: UNIT_ROLL, name: "ROLL" },
    item_unit: { id: UNIT_PCS, name: "PCS" },
    item_unit_ratio: { n: "500", d: "1" },
    item_unit_qty: 5000,
    unit_locked: false,
};

const RM_LINE_ITEM_IDS = { "rm-a": "00000000-0000-4000-8000-0000000000b1", "rm-b": "00000000-0000-4000-8000-0000000000b2" } as const;

/** A stored line of RM-A or RM-B in KG (item unit KG), slug `poi-<rm>`: the S4-1 form of `buildItem({ rmSlug })`. */
export const rmLineSeed = (rm: keyof typeof RM_LINE_ITEM_IDS, qty: number, price: number): ItemLineSeed => ({
    slug: `poi-${rm}`, itemId: RM_LINE_ITEM_IDS[rm], sku: rm.toUpperCase(), name: rm.toUpperCase().replace("-", " "), type: "RM",
    unitId: UNIT_KG, unitName: "KG", itemUnitId: UNIT_KG, itemUnitName: "KG", ratio: { n: "1", d: "1" }, qty, price,
});

/** One item option of RM-A or RM-B as `GET /purchase/po/item-options` sends it: item unit KG only, a master price when given. */
export const rmItemOption = (rm: keyof typeof RM_LINE_ITEM_IDS, over: { master_price?: number; master_currency?: "IDR" | "USD" } = {}) => ({
    item_id: RM_LINE_ITEM_IDS[rm], sku: rm.toUpperCase(), name: rm.toUpperCase().replace("-", " "), item_type: "RM" as const,
    unit: { id: UNIT_KG, name: "KG" }, units: [{ unit_id: UNIT_KG, name: "KG", ratio: { n: "1", d: "1" } }],
    master_price: over.master_price ?? null, master_currency: over.master_currency ?? null,
});

export const buildApproval = ({ submission_no, decision, reason = null, corrections }: ApprovalSeed) => ({
    id: `approval-${submission_no}`, submission_no, po_version: submission_no + 1, submitted_by: "submitter@test.local",
    submitted_at: "2026-10-01T00:00:00.000Z", decision, decided_by: decision === "PENDING" ? null : "approver@test.local",
    decided_at: decision === "PENDING" ? null : "2026-10-02T00:00:00.000Z", reason, created_at: "2026-10-01T00:00:00.000Z", corrections,
});

/** Strictly-parsed PO detail; overrides use wire shapes (ISO strings are fine). */
export const buildPurchaseOrder = (overrides: {
    status?: ResponsePurchaseOrderDTO["status"];
    currency?: ResponsePurchaseOrderDTO["currency"];
    items?: ItemSeed[];
    /** S4-1 item lines (BR18); they follow `items`. */
    itemLines?: ItemLineSeed[];
    payment_terms?: Array<{ percent_of_total: number; due_date: string }>;
    charges?: Array<{ label: string; charge_type: "PERCENT" | "FIXED"; percent_value: number | null; amount: number;
        category?: { slug: string; name: string }; treatment?: "LANDED_COST" | "INPUT_VAT" | "PREPAID_TAX" | "PERIOD_EXPENSE" | "DISCOUNT"; billed_by?: "SUPPLIER" | "THIRD_PARTY" }>;
    supplier_payable_amount?: number;
    /** po-discount BR7: the PO-level discount sum; send it only for a PO that has a DISCOUNT row. */
    charge_discount?: { amount: number; amount_idr: number };
    charge_breakdown?: ResponsePurchaseOrderDTO["charge_breakdown"];
    approvals?: ApprovalSeed[];
} = {}): ResponsePurchaseOrderDTO => ResponsePurchaseOrderSchema.parse({
    ...fullDraftPoFixture,
    status: overrides.status ?? "DRAFT",
    currency: overrides.currency ?? "IDR",
    items: [...(overrides.items ?? []).map(buildItem), ...(overrides.itemLines ?? []).map(buildItemLine)],
    payment_terms: (overrides.payment_terms ?? []).map((term, index) => ({
        slug: `pot-${index}`, percent_of_total: term.percent_of_total, due_date: term.due_date, amount: 0, amount_idr: 0, status: "UNPAID", paid_at: null,
    })),
    charges: (overrides.charges ?? []).map((charge, index) => ({
        slug: `poc-${index}`, amount_idr: charge.amount,
        category: { slug: "legacy-other", name: "Biaya lain (legacy)" }, treatment: "LANDED_COST", billed_by: "SUPPLIER", ...charge,
    })),
    ...(overrides.supplier_payable_amount === undefined ? {} : { supplier_payable_amount: overrides.supplier_payable_amount, supplier_payable_amount_idr: overrides.supplier_payable_amount }),
    ...(overrides.charge_discount === undefined ? {} : { charge_discount: overrides.charge_discount }),
    ...(overrides.charge_breakdown === undefined ? {} : { charge_breakdown: overrides.charge_breakdown }),
    approvals: (overrides.approvals ?? []).map(buildApproval),
});

export type LedgerTermSeed = { amount: number; planned_amount?: number; paid_amount?: number; due_date?: string };
export type LedgerPaymentSeed = {
    slug?: string; amount: number; paid_on: string; status?: "ACTIVE" | "CANCELLED"; source?: "MANUAL" | "LEGACY"; term_index?: number | null;
    note?: string | null; created_by?: string; created_at?: string; cancel_note?: string | null; cancelled_by?: string | null; cancelled_at?: string | null;
};

/** Strictly-parsed PO detail with the payment ledger fields of termin tracking S1 filled (the API fills them in T9). */
export const buildLedgerPurchaseOrder = (seed: {
    status?: ResponsePurchaseOrderDTO["status"];
    currency?: ResponsePurchaseOrderDTO["currency"];
    exchange_rate?: number;
    category?: ResponsePurchaseOrderDTO["category"];
    version?: number;
    terms: LedgerTermSeed[];
    payments?: LedgerPaymentSeed[];
}): ResponsePurchaseOrderDTO => {
    const currency = seed.currency ?? "IDR";
    const rate = seed.exchange_rate ?? 1;
    const total = seed.terms.reduce((sum, term) => sum + term.amount, 0);
    const payments = (seed.payments ?? []).map((payment, index) => ({
        slug: payment.slug ?? `pay-${index + 1}`,
        amount: payment.amount, amount_idr: Math.round(payment.amount * rate), paid_on: payment.paid_on,
        note: payment.note ?? null, status: payment.status ?? "ACTIVE", source: payment.source ?? "MANUAL", term_index: payment.term_index ?? null,
        created_by: payment.created_by ?? "pay@test.local", created_at: payment.created_at ?? `${payment.paid_on}T03:00:00.000Z`,
        cancel_note: payment.cancel_note ?? null, cancelled_by: payment.cancelled_by ?? null, cancelled_at: payment.cancelled_at ?? null,
    }));
    const paid = payments.filter((payment) => payment.status === "ACTIVE").reduce((sum, payment) => sum + payment.amount, 0);
    return ResponsePurchaseOrderSchema.parse({
        ...fullDraftPoFixture,
        status: seed.status ?? "ORDERED",
        category: seed.category ?? "LOCAL",
        currency, exchange_rate: rate, version: seed.version ?? 3,
        total_amount: total, supplier_payable_amount: total,
        payment_terms: seed.terms.map((term, index) => ({
            slug: `pot-${index + 1}`, percent_of_total: Math.round((term.amount / total) * 10000) / 100,
            due_date: term.due_date ?? `2027-0${index + 3}-01T00:00:00.000Z`,
            amount: term.amount, amount_idr: Math.round(term.amount * rate),
            status: (term.paid_amount ?? 0) >= term.amount && term.amount > 0 ? "PAID" : "UNPAID", paid_at: null,
            planned_amount: term.planned_amount ?? term.amount, planned_amount_idr: Math.round((term.planned_amount ?? term.amount) * rate),
            paid_amount: term.paid_amount ?? 0, paid_amount_idr: Math.round((term.paid_amount ?? 0) * rate),
        })),
        payments,
        payment_summary: { total_amount: total, paid_amount: paid, remaining_amount: total - paid },
    });
};
