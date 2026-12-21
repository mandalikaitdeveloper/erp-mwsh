import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { plainDecision, plainLot, wireIncoming, wireItemFields } from "../qc.fixtures";

// The lot of lot-inspection AC42: 1.000 Pcs, 80 unit, Ac 7 / Re 8. Every case changes only what it needs.
export const PLAN_KEY = "a".repeat(64);
const AT = "2026-12-16T03:00:00.000Z";

export const planFields = {
    state: "APPLICABLE", standard: { slug: "std-1", version_number: 1, document_code: "STD", revision: "01", name: "Umum AQL 4,0" },
    level: "II", lot_min: 501, lot_max: 1200, lot_qty: 1000, is_provisional: false, cell_sample_size: 80, cell_ac: 7, sample_size: 80, ac: 7, re: 8, full_inspection: null,
};
export const livePlan = { ...planFields, plan_key: PLAN_KEY };
export const noPlan = { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "KG", plan_key: PLAN_KEY };

type Wire = Record<string, unknown>;
export const wireDecision = (slug: string, fields: Wire = {}): Wire => ({
    slug, good_qty: 0, reject_qty: 0, reason: null, notes: null, occurred_on: "2026-12-16", created_by: "qc@example.com", created_at: AT, reversed: false,
    ...plainDecision, ...fields,
});
/** A count of 998 of 1.000: one box of 25 holds 23. */
export const wireCount = (slug: string, fields: Wire = {}): Wire => ({
    slug, matches_delivery_note: false, expected_qty: 1000, previous_qty: 1000, actual_qty: 998, delta_qty: -2, reason: null, occurred_on: "2026-12-16", created_by: "qc@example.com",
    created_at: AT, reversed: false, opened_box_count: 8, minimum_opened_box_count: 8, opened_box_reason: null, over_receipt_reason: null, note: "1 box @ 25 berisi 23",
    box_lines: [{
        position: 1, box_content_qty: 25, box_count: 40, remainder_qty: null, normal_box_count: 39, average_weight_qty: null, is_average_below: false,
        findings: [{ position: 1, box_count: 1, content_qty: 23, tolerance_qty: null, is_remainder_box: false, counted_content_qty: 23, effect_qty: -2, is_strong_shortage: false }],
    }],
    outcome: "RELEASED", ba_number: null, ba_files: [], ...fields,
});
export const wireDefect = (position: number, defect_qty: number, reason: string, source: "SAMPLE" | "SORTING" = "SAMPLE"): Wire => ({
    position, source, defect_qty, reason, photos: [{ slug: `photo-${position}`, position: 1, original_name: `foto-${position}.jpg` }],
});
export const wireBaFile = (slug = "ba-1"): Wire => ({
    slug, owner_type: "DECISION", document_type: "BERITA_ACARA", title: "BA", original_name: `${slug}.pdf`, mime_type: "application/pdf",
    size_bytes: 1024, owner_version: 3, uploaded_by: "qc@example.com", created_at: AT, deleted_at: null,
});
/** The HOLD of AC45: 9 cacat sampel of 80, the whole lot held. */
export const wireHold = (files: Wire[] = []): Wire => wireDecision("qcd-hold", {
    result: "HOLD", sample_defect_qty: 9, recommendation: "HOLD", defects: [wireDefect(1, 9, "Tutup bocor")], sampling_plan: planFields,
    ba_number: "BAH-202612-00001", held_qty: 1000, ba_files: files,
});
/** A lot with its own supplier batch, which the final decision and "Tolak seluruh lot" need (final-decision BR43). A gate case sets `supplier_batch: null`. */
export const wireLot = (slug: string, fields: Wire = {}): Wire => ({
    slug, lot_code: slug.toUpperCase(), version: 2, supplier_batch: `B-${slug.toUpperCase()}`, receipt_item_slug: `receipt-${slug}`, received_qty: 1000, accepted_qty: 1000,
    counted_at: AT, good_qty: 0, hold_qty: 1000, reject_qty: 0, allocated_good_qty: 0, free_good_qty: 0, permanent_issue_qty: 0, outstanding_loan_qty: 0, surplus_remainder_qty: 0,
    counts: [], decisions: [], corrections: [], sampling_plan: livePlan, ...plainLot, ...fields,
});

export const incomingWith = (lots: Wire[], { uom = "Pcs", ...fields }: Wire & { uom?: string } = {}): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
    ...wireIncoming, status: "QUALITY_CHECK",
    items: [{
        slug: "item-1", po_item_slug: "poi-1", ...wireItemFields({ sku: "RM01", name: "Box Parfum 50 ml", unit: uom }), item_unit_qty: 1000, delivery_note_qty: 1000, allocated_qty: 1000,
        received_qty: 1000, accepted_qty: 1000, difference_qty: 0, lots,
    }],
    timeline: [], attachments: [], ...fields,
});
export const lotOf = (fields: Wire = {}) => incomingWith([wireLot("lot-0012", fields)]).items![0]!.lots[0]!;
