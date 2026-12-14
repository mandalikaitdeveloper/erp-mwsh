import { describe, expect, it } from "vitest";
import type { ResponsePurchaseApprovalCorrectionDTO } from "@erp/shared/purchase/approval/approval.schema";
import {
    applyCorrectionPatch,
    buildCorrectionRequest,
    correctedAnchors,
    formatCorrectionValue,
    getActiveCorrections,
    getPreviousOutcomes,
    liveCorrectionState,
    mergedRowsSnapshot,
    scopesOfSlice,
    type CorrectionFormSlice,
} from "@/features/purchase/po/po-corrections";
import { buildPurchaseOrder, rmLineSeed } from "./fixtures";

const created = new Date("2026-10-02T00:00:00.000Z");
const correction = (overrides: Partial<ResponsePurchaseApprovalCorrectionDTO>): ResponsePurchaseApprovalCorrectionDTO => ({
    id: "c1", scope: "PO_ITEM", field: "ordered_qty", anchor_po_item_slug: "poi-rm-a", anchor_sort_order: null, anchor_label: "RM-A · Ethanol",
    previous_value: 100, suggested_value: 80, reason: null, status: "OPEN", outcome: null, outcome_value: null, is_legacy: false,
    addressed_at: null, created_at: created, ...overrides,
});
const itemQty = correction({});
const itemPrice = correction({ id: "c2", field: "unit_price", previous_value: 2.5, suggested_value: 2.3 });
const termDue = correction({ id: "t", scope: "PAYMENT_TERM", field: "due_date", anchor_rm_slug: null, anchor_sort_order: 0, previous_value: "2026-11-01", suggested_value: "2026-12-01" });
const chargeFixed = correction({ id: "ch", scope: "CHARGE", field: "fixed_amount", anchor_rm_slug: null, anchor_sort_order: 0, previous_value: 120, suggested_value: 90 });

const savedPo = () => buildPurchaseOrder({
    currency: "USD",
    itemLines: [rmLineSeed("rm-a", 100, 2.5)],
    payment_terms: [{ percent_of_total: 100, due_date: "2026-11-01T00:00:00.000Z" }],
});
const itemSlice = (overrides: Record<string, string> = {}): CorrectionFormSlice => ({
    items: [{ item_slug: "poi-rm-a", ordered_qty: "100", unit_price: "2.5", override_reason: "", ...overrides }],
});

describe("po-corrections", () => {
    it("returns corrections of the latest CORRECTION_REQUESTED approval only while DRAFT", () => {
        const po = buildPurchaseOrder({ approvals: [
            { submission_no: 1, decision: "CORRECTION_REQUESTED", corrections: [itemQty] },
            { submission_no: 2, decision: "CORRECTION_REQUESTED", reason: "lagi", corrections: [itemPrice] },
        ] });
        expect(getActiveCorrections(po)?.corrections.map((c) => c.id)).toEqual(["c2"]);
        expect(getActiveCorrections(po)?.submissionNo).toBe(2);
        expect(getActiveCorrections({ ...po, status: "PENDING_APPROVAL" })).toBeNull();
    });

    it("previous outcomes come from the latest correction round that has frozen outcomes", () => {
        const frozen = correction({ status: "ADDRESSED", outcome: "UNCHANGED", outcome_value: 100 });
        const po = buildPurchaseOrder({ status: "PENDING_APPROVAL", approvals: [
            { submission_no: 1, decision: "CORRECTION_REQUESTED", corrections: [frozen] },
            { submission_no: 2, decision: "PENDING", corrections: [] },
        ] });
        expect(getPreviousOutcomes(po)?.corrections).toEqual([frozen]);
    });

    it("previous outcomes never reach back past a newer reason-only round", () => {
        const frozen = correction({ status: "ADDRESSED", outcome: "UNCHANGED", outcome_value: 100 });
        const po = buildPurchaseOrder({ status: "PENDING_APPROVAL", approvals: [
            { submission_no: 1, decision: "CORRECTION_REQUESTED", corrections: [frozen] },
            { submission_no: 2, decision: "CORRECTION_REQUESTED", reason: "hanya alasan", corrections: [] },
            { submission_no: 3, decision: "PENDING", corrections: [] },
        ] });
        expect(getPreviousOutcomes(po)).toBeNull();
    });

    it("live state follows the merged slice", () => {
        expect(liveCorrectionState(itemQty, mergedRowsSnapshot(savedPo(), itemSlice()))).toBe("UNCHANGED");
        expect(liveCorrectionState(itemQty, mergedRowsSnapshot(savedPo(), itemSlice({ ordered_qty: "80" })))).toBe("APPLIED");
        expect(liveCorrectionState(itemQty, mergedRowsSnapshot(savedPo(), { items: [] }))).toBe("REMOVED");
        expect(liveCorrectionState(correction({ is_legacy: true, field: null }), mergedRowsSnapshot(savedPo(), itemSlice()))).toBeNull();
    });

    it("a terms-only slice (subform drawer) still evaluates item corrections from the saved PO", () => {
        const termsOnly: CorrectionFormSlice = { payment_terms: [{ percent_of_total: "100", due_date: "2026-12-01" }] };
        expect(scopesOfSlice(termsOnly)).toEqual(["PAYMENT_TERM"]);
        expect(liveCorrectionState(itemQty, mergedRowsSnapshot(savedPo(), termsOnly))).toBe("UNCHANGED");
        expect(liveCorrectionState(termDue, mergedRowsSnapshot(savedPo(), termsOnly))).toBe("APPLIED");
        expect(applyCorrectionPatch(itemQty, termsOnly, 2)).toEqual([]);
        expect(applyCorrectionPatch(termDue, termsOnly, 2)).toEqual([{ path: "payment_terms.0.due_date", value: "2026-12-01" }]);
    });

    it("apply unit_price fills override reason only when empty", () => {
        expect(applyCorrectionPatch(itemPrice, itemSlice(), 2)).toEqual([
            { path: "items.0.unit_price", value: "2.3" },
            { path: "items.0.override_reason", value: "Sesuai koreksi approval #2" },
        ]);
        expect(applyCorrectionPatch(itemPrice, itemSlice({ override_reason: "nego" }), 2)).toEqual([{ path: "items.0.unit_price", value: "2.3" }]);
    });

    it("apply is empty when the anchor index is gone or the charge type does not fit", () => {
        expect(applyCorrectionPatch({ ...termDue, anchor_sort_order: 4 }, { payment_terms: [] }, 1)).toEqual([]);
        expect(applyCorrectionPatch(chargeFixed, { charges: [{ charge_type: "PERCENT", percent_value: "2", fixed_amount: "" }] }, 1)).toEqual([]);
        expect(applyCorrectionPatch(chargeFixed, { charges: [{ charge_type: "FIXED", percent_value: "", fixed_amount: "120" }] }, 1)).toEqual([{ path: "charges.0.fixed_amount", value: "90" }]);
    });
});

describe("buildCorrectionRequest", () => {
    const po = buildPurchaseOrder({
        currency: "USD",
        itemLines: [rmLineSeed("rm-a", 100, 2.5)],
        payment_terms: [{ percent_of_total: 100, due_date: "2026-11-01T00:00:00.000Z" }],
        charges: [{ label: "Ongkir", charge_type: "FIXED", percent_value: null, amount: 120 }],
    });
    const key = { qty: "PO_ITEM:poi-rm-a:ordered_qty", price: "PO_ITEM:poi-rm-a:unit_price", due: "PAYMENT_TERM:0:due_date", charge: "CHARGE:0:fixed_amount" };

    it("builds anchored rows from filled drafts and carries the row note", () => {
        const result = buildCorrectionRequest(po, { [key.qty]: { value: "80", reason: "" }, [key.price]: { value: "", reason: "nego" }, [key.due]: { value: "2026-12-01", reason: "" }, [key.charge]: { value: "90", reason: "" } }, " Nego ulang ", 3);
        expect(result.errors).toEqual({});
        expect(result.body).toEqual({
            expected_version: 3, reason: "Nego ulang",
            corrections: [
                { scope: "PO_ITEM", po_item_slug: "poi-rm-a", field: "ordered_qty", suggested_value: 80, reason: "nego" },
                { scope: "PAYMENT_TERM", sort_order: 0, field: "due_date", suggested_value: "2026-12-01", reason: null },
                { scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: 90, reason: null },
            ],
        });
    });

    it("reason-only request has no corrections key", () => {
        expect(buildCorrectionRequest(po, {}, "Cek", 3).body).toEqual({ expected_version: 3, reason: "Cek" });
    });

    it("flags suggestions equal to the current value and invalid precision on their field", () => {
        const result = buildCorrectionRequest(po, { [key.qty]: { value: "100", reason: "" }, [key.price]: { value: "2.34567", reason: "" } }, "x", 3);
        expect(result.body).toBeUndefined();
        expect(result.errors[key.qty]).toBe("Usulan sama dengan nilai saat ini");
        expect(result.errors[key.price]).toMatch(/desimal/);
    });

    it("accepts a 4-decimal price suggestion", () => {
        const result = buildCorrectionRequest(po, { [key.price]: { value: "2.3456", reason: "" } }, "x", 3);
        expect(result.errors[key.price]).toBeUndefined();
        expect(result.body?.corrections?.[0]).toMatchObject({ field: "unit_price", suggested_value: 2.3456 });
    });

    it("requires the general reason", () => {
        const result = buildCorrectionRequest(po, {}, "   ", 3);
        expect(result.body).toBeUndefined();
        expect(result.reasonError).toBe("Catatan umum wajib diisi");
    });
});

describe("correctedAnchors", () => {
    it("lists anchors of active structured corrections only", () => {
        const po = buildPurchaseOrder({ approvals: [{ submission_no: 1, decision: "CORRECTION_REQUESTED", corrections: [itemQty, termDue, chargeFixed, correction({ id: "l", is_legacy: true, field: null, anchor_rm_slug: null })] }] });
        expect(correctedAnchors(po)).toEqual({ lineSlugs: ["poi-rm-a"], termIndexes: [0], chargeIndexes: [0] });
        expect(correctedAnchors({ ...po, status: "ORDERED" })).toEqual({ lineSlugs: [], termIndexes: [], chargeIndexes: [] });
    });
});

describe("buildCorrectionRequest limits", () => {
    const poWith = (count: number) => buildPurchaseOrder({ itemLines: Array.from({ length: count }, (_, i) => ({ slug: `poi-${i}`, qty: 10, price: 1000 })) });
    const draftsFor = (count: number) => Object.fromEntries(Array.from({ length: count }).flatMap((_, i) => [
        [`PO_ITEM:poi-${i}:ordered_qty`, { value: "11", reason: "" }],
        [`PO_ITEM:poi-${i}:unit_price`, { value: "999", reason: "" }],
    ]));

    it("accepts exactly 100 suggestions", () => {
        const result = buildCorrectionRequest(poWith(50), draftsFor(50), "Cek", 2);
        expect(result.formError).toBeUndefined();
        expect(result.body?.corrections).toHaveLength(100);
    });

    it("rejects more than 100 suggestions with a visible message", () => {
        const result = buildCorrectionRequest(poWith(51), draftsFor(51), "Cek", 2);
        expect(result.body).toBeUndefined();
        expect(result.formError).toBe("Maksimal 100 usulan per pengajuan (saat ini 102)");
    });
});

describe("formatCorrectionValue", () => {
    it("shows unit prices with up to 4 decimals and charge amounts as money", () => {
        expect(formatCorrectionValue("unit_price", 0.0035, "USD")).toBe("$0,0035");
        expect(formatCorrectionValue("fixed_amount", 12.5, "USD")).toBe("$12,50");
    });
});

