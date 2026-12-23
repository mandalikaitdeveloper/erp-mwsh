import { describe, expect, test } from "bun:test";
import { parseStoredIncoming } from "../../../modules/application/qc/incoming/internal/incoming-stored-result.shared.js";

// S11 over BR15: a first result stored before the delivery note names holds the old keys. A replay returns that first result, parsed
// with the new names and every value kept. The literals below are the stored shape of the S4-2b release (characterization, L422).
const DAY = "2026-12-01";
const AT = "2026-12-01T03:00:00.000Z";

const storedOldIncoming = () => ({
    slug: "qci-1",
    incoming_number: "QCI-000001",
    version: 3,
    status: "QUANTITY_CHECK",
    po: { slug: "po-1", po_number: "PO-000001", category: "LOCAL", status: "PARTIALLY_RECEIVED", version: 2 },
    supplier: { slug: "sup-1", code: "SUP1", name: "Supplier" },
    sj_number: "SJ-1",
    sj_date: DAY,
    received_on: DAY,
    qc_warehouse: { slug: "wh-qc", name: "Gudang QC" },
    destination_warehouse: null,
    shipment: null,
    coverage_rule: "COUNT",
    receipt: { slug: "rcv-1", receipt_number: "RCV-000001" },
    notes: null,
    cancel_reason: null,
    cancelled_by: null,
    cancelled_at: null,
    created_by: "qc@example.test",
    created_at: AT,
    updated_at: AT,
    summary: {
        sj_qty: 10, received_qty: 10, accepted_qty: 10, count_adjustment_qty: 0, good_qty: 0, hold_qty: 10, reject_qty: 0,
        allocated_good_qty: 0, permanent_issue_qty: 0, outstanding_loan_qty: 0, supplier_open_qty: 0, lot_count: 1, counted_lot_count: 1,
    },
    items: [{
        slug: "qcii-1",
        po_item_slug: "poi-1",
        item: { id: "8f0a3a40-0000-4000-8000-000000000001", sku: "RM-1", name: "Item 1", type: "RM" },
        unit: { id: 1, name: "KG" },
        item_unit_ratio: { n: "1", d: "1" },
        item_unit: { id: 1, name: "KG" },
        item_unit_qty: 10,
        sj_qty: 10,
        allocated_qty: 10,
        received_qty: 10,
        accepted_qty: 10,
        difference_qty: 0,
        lots: [{
            slug: "lot-1", lot_code: "LOT-1", version: 1, supplier_batch: null, receipt_item_slug: "rci-1",
            received_qty: 10, accepted_qty: 10, counted_at: AT, good_qty: 0, hold_qty: 10, reject_qty: 0, allocated_good_qty: 0,
            free_good_qty: 0, permanent_issue_qty: 0, outstanding_loan_qty: 0,
            counts: [{
                slug: "cnt-1", matches_sj: true, expected_qty: 10, previous_qty: 10, actual_qty: 10, delta_qty: 0, reason: null,
                occurred_on: DAY, created_by: "qc@example.test", created_at: AT, reversed: false,
            }],
            decisions: [],
            corrections: [],
        }],
    }],
    attachments: [{
        slug: "att-1", owner_type: "INCOMING", document_type: "SURAT_JALAN", title: "Foto SJ", original_name: "sj.png",
        mime_type: "image/png", size_bytes: 1200, uploaded_by: "qc@example.test", created_at: AT, deleted_at: null,
    }],
});

describe("parseStoredIncoming: a stored first result with the names before BR15", () => {
    test("reads sj_number, sj_date, sj_qty, matches_sj, and SURAT_JALAN as the delivery note names", () => {
        const parsed = parseStoredIncoming(storedOldIncoming());

        expect(parsed.delivery_note_number).toBe("SJ-1");
        expect(parsed.delivery_note_date).toBe(DAY);
        expect(parsed.summary.delivery_note_qty).toBe(10);
        expect(parsed.items?.[0]?.delivery_note_qty).toBe(10);
        expect(parsed.items?.[0]?.lots[0]?.counts[0]?.matches_delivery_note).toBe(true);
        expect(parsed.attachments?.[0]?.document_type).toBe("DELIVERY_NOTE");
        expect(JSON.stringify(parsed)).not.toMatch(/sj_number|sj_date|sj_qty|matches_sj|SURAT_JALAN/);
    });

    test("a stored result that already has the new names keeps them, and the new key wins over an old key", () => {
        const stored = { ...storedOldIncoming(), delivery_note_number: "DN-NEW" };

        expect(parseStoredIncoming(stored).delivery_note_number).toBe("DN-NEW");
        expect(parseStoredIncoming(JSON.parse(JSON.stringify(parseStoredIncoming(storedOldIncoming())))).delivery_note_number).toBe("SJ-1");
    });

    // AC11 (back-merge plan 2026-12-23, BR3): production stored the answers of #1079 with the key sj_number_internal.
    test("AC11: a receive answer stored under main with sj_number_internal replays with the delivery note names", () => {
        const stored = { ...storedOldIncoming(), sj_number: "SJ-2612-IMP-005", sj_number_internal: true };
        const parsed = parseStoredIncoming(stored);

        expect(parsed.delivery_note_number).toBe("SJ-2612-IMP-005");
        expect(parsed.delivery_note_number_internal).toBe(true);
        expect(JSON.stringify(parsed)).not.toMatch(/sj_number/);
    });
});
