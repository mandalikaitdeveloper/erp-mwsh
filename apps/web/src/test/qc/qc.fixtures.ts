import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
// Wire fixtures for the QC service tests. Each fixture passes the shared Response schema;
// dates stay ISO strings, as apiFetch returns them, so a test can prove that the service parsed them.

export const KEY_1 = "11111111-1111-4111-8111-111111111111";
export const KEY_2 = "22222222-2222-4222-8222-222222222222";
export const USER_ID = "33333333-3333-4333-8333-333333333333";

const warehouse = (slug: string, name: string) => ({ slug, name });

export const wireIncoming = {
    slug: "inc-1",
    incoming_number: "QCI-2026-0001",
    version: 3,
    status: "QUANTITY_CHECK",
    po: { slug: "po-1", po_number: "PO-2026-0001", category: "LOCAL", status: "PARTIALLY_RECEIVED", version: 5 },
    supplier: { slug: "sup-1", code: "SUP01", name: "PT Pemasok" },
    delivery_note_number: "SJ-001",
    delivery_note_date: "2026-10-16",
    received_on: "2026-10-17",
    qc_warehouse: warehouse("wh-qc", "Gudang QC"),
    destination_warehouse: warehouse("wh-rm", "Gudang RM"),
    receipt: { slug: "rcp-1", receipt_number: "RCP-2026-0001" },
    notes: null,
    cancel_reason: null,
    cancelled_by: null,
    cancelled_at: null,
    created_by: "qc@example.com",
    created_at: "2026-10-16T10:00:00.000Z",
    updated_at: "2026-10-17T10:00:00.000Z",
    summary: {
        delivery_note_qty: 100,
        received_qty: 100,
        accepted_qty: 100,
        count_adjustment_qty: 0,
        good_qty: 0,
        hold_qty: 100,
        reject_qty: 0,
        allocated_good_qty: 0,
        permanent_issue_qty: 0,
        outstanding_loan_qty: 0,
       
        supplier_open_qty: 0,
        lot_count: 1,
        counted_lot_count: 0,
    },
    // T32 (BR40): the detail and every mutation answer carry penyerahan[]; a list row drops it at the parse.
    penyerahan: [],
    replayed: false,
};

// The item fields of a QC row (BR29, AC35): item, line unit, item unit, and the frozen line factor. Same unit name for the
// line and the item gives one unit id and ratio 1/1, so no "= n <item unit>" shows (N3, L121).
type WireItemOptions = { sku?: string; name?: string; type?: "RM" | "FG"; unit?: string; itemUnit?: string; ratio?: { n: string; d: string } };
export const wireItemFields = ({ sku = "SHR-10", name = "Shrink 10", type = "RM", unit = "KG", itemUnit = unit, ratio }: WireItemOptions = {}) => ({
    item: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", sku, name, type },
    unit: { id: unit === itemUnit ? 1 : 2, name: unit },
    item_unit: { id: 1, name: itemUnit },
    item_unit_ratio: ratio ?? { n: "1", d: "1" },
});

// A lot of an incoming item at the QC Warehouse (AC13): 3 ROLL of 500 PCS each, counted, all in HOLD unless changed.
export const wireIncomingLot = (overrides: Record<string, unknown> = {}, fields: WireItemOptions = { unit: "ROLL", itemUnit: "PCS", ratio: { n: "500", d: "1" } }) => ({
    slug: "lot-1", lot_code: "LOT-0001", version: 2, supplier_batch: null, receipt_item_slug: "rcp-item-1",
    received_qty: 3, accepted_qty: 3, counted_at: "2026-12-16T03:00:00.000Z",
    good_qty: 0, hold_qty: 3, reject_qty: 0, allocated_good_qty: 0, free_good_qty: 0, permanent_issue_qty: 0, outstanding_loan_qty: 0,
    counts: [], decisions: [], corrections: [], surplus_remainder_qty: 0,
    ...plainLot,
    ...wireItemFields(fields),
    item_unit_qty: 1500,
    ...overrides,
});

// An incoming item row with the item fields and no RM or FG identity (BR29).
export const wireIncomingItem = (overrides: Record<string, unknown> = {}, fields: WireItemOptions = { unit: "ROLL", itemUnit: "PCS", ratio: { n: "500", d: "1" } }) => ({
    slug: "item-1", po_item_slug: "po-item-1",
    delivery_note_qty: 3, allocated_qty: 3, received_qty: 3, accepted_qty: 3, difference_qty: 0,
    lots: [wireIncomingLot({}, fields)],
    ...wireItemFields(fields),
    item_unit_qty: 1500,
    ...overrides,
});

const lotReference = {
    slug: "lot-1",
    lot_code: "LOT-0001",
    supplier_batch: null,
    version: 2,
    incoming_slug: "inc-1",
    incoming_number: "QCI-2026-0001",
    po_slug: "po-1",
    po_number: "PO-2026-0001",
    delivery_note_number: "SJ-001",
    ...wireItemFields({ sku: "ALK-01", name: "Alkohol", unit: "KG" }),
    item_unit_qty: 1,
    qc_warehouse: warehouse("wh-qc", "Gudang QC"),
    destination_warehouse: warehouse("wh-rm", "Gudang RM"),
};

type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];
/** The quality fields of a lot that waits for its decision in Gudang QC. Spread them first. */
export const plainLot: Pick<Lot, "quality_status" | "stock_place" | "available_qty" | "handed_over_qty" | "total_box_count"> = { quality_status: null, stock_place: "QC_WAREHOUSE", available_qty: 0, handed_over_qty: 0, total_box_count: null };

type Decision = Lot["decisions"][number];
/** The quality fields of a decision without cacat, HOLD, or samples. Spread them first. */
export const plainDecision: Pick<Decision, "result" | "defects" | "sample_defect_qty" | "recommendation" | "deviation_reason" | "sample_decision_slug" | "ba_number" | "held_qty" | "ba_files" | "samples"> = {
    result: "DECIDED", defects: [], sample_defect_qty: null, recommendation: null, deviation_reason: null, sample_decision_slug: null,
    ba_number: null, held_qty: null, ba_files: [], samples: [],
};

export const wireIssue = {
    slug: "iss-1",
    issue_number: "QCG-2026-0001",
    type: "LOAN",
    purpose: "SAMPLING",
    purpose_detail: null,
    status: "POSTED",
    version: 1,
    qc_warehouse: warehouse("wh-qc", "Gudang QC"),
    occurred_on: "2026-10-17",
    recipient_name: "Lab Eksternal",
    custodian_location: "Lab A",
    due_date: "2026-10-30",
    reason: null,
    notes: null,
    reversed_by: null,
    reversed_at: null,
    reverse_reason: null,
    created_by: "qc@example.com",
    created_at: "2026-10-17T10:00:00.000Z",
    updated_at: "2026-10-17T10:00:00.000Z",
    summary: { issued_qty: 5, returned_qty: 0, settled_qty: 0, outstanding_qty: 5, item_count: 1 },
    items: [
        {
            slug: "iss-item-1",
            lot: lotReference,
            source_condition: "GOOD",
            issued_qty: 5,
            returned_qty: 0,
            settled_qty: 0,
            outstanding_qty: 5,
            // T32 (BR29): issued_qty in the item unit (KG to KG, ratio 1/1).
            item_unit_qty: 5,
            returns: [],
            settlements: [],
        },
    ],
    replayed: false,
};

export const wireAttachment = {
    slug: "att-1",
    owner_type: "INCOMING",
    document_type: "DELIVERY_NOTE",
    title: "Foto SJ",
    original_name: "sj.jpg",
    mime_type: "image/jpeg",
    size_bytes: 2048,
    uploaded_by: "qc@example.com",
    created_at: "2026-10-17T10:00:00.000Z",
    deleted_at: null,
    owner_version: 4,
};

export const wireAttachmentDownload = {
    url: "https://files.example.com/att-1?sig=abc",
    expires_at: "2026-10-17T11:00:00.000Z",
};

export const wirePage = <T>(item: T, query: Record<string, unknown>) => ({
    items: [item],
    total: 1,
    page: 1,
    take: 25,
    query: { page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", ...query },
});

// "Ubah Terima Fisik" (final-decision BR41–BR47, AC51–AC57): a received Incoming of BOX PARFUM with its Surat Jalan.
const rmDestination = { slug: "wh-rm", name: "Gudang RM", kind: "RM" };

/** One received lot that is open (an undecided quantity), in Gudang QC with its destination: 40 boxes of 25 Pcs. Overrides come last. */
export const wireBatchLot = (slug: string, lotCode: string, overrides: Record<string, unknown> = {}) => ({
    slug, lot_code: lotCode, version: 1, supplier_batch: null, receipt_item_slug: `rci-${slug}`,
    received_qty: 1000, accepted_qty: 1000, counted_at: null, good_qty: 0, hold_qty: 1000, reject_qty: 0,
    allocated_good_qty: 0, free_good_qty: 0, permanent_issue_qty: 0, outstanding_loan_qty: 0,
    counts: [], decisions: [], corrections: [], destination_warehouse: rmDestination, surplus_remainder_qty: 0,
    quality_status: null, stock_place: "QC_WAREHOUSE", available_qty: 0, handed_over_qty: 0, total_box_count: null,
    packing_lines: [{ box_count: 40, box_content_qty: 25 }], batch_changes: [],
    ...overrides,
});

/** A lot with a saved final decision, at its destination: closed (BR44). */
export const wireDecidedLot = (slug: string, lotCode: string, overrides: Record<string, unknown> = {}) => wireBatchLot(slug, lotCode, {
    counted_at: "2026-12-18T03:00:00.000Z", hold_qty: 0, good_qty: 1000, quality_status: "RELEASE", stock_place: "DESTINATION", ...overrides,
});

const batchAttachment = (slug: string, documentType: "PACKING_LIST" | "DELIVERY_NOTE", name: string) => ({
    ...wireAttachment, slug, document_type: documentType, title: name, original_name: name, mime_type: "application/pdf",
});

/** The Incoming with BOX PARFUM in the given lots, and BOTOL KACA that did not come. */
export const wireBatchIncoming = (lots: readonly Record<string, unknown>[] = [wireBatchLot("lot-a", "LOT-202612-00019")]) => ({
    ...wireIncoming,
    status: "QUANTITY_CHECK",
    delivery_note_number: "SJ-0912",
    delivery_note_date: "2026-12-18",
    shipment: { slug: "ship-1", reference: "BL-001", po_slug: "po-1", eta_date: null, overdue_days: null },
    items: [
        {
            slug: "item-box", po_item_slug: "po-item-box", ...wireItemFields({ sku: "BOX01", name: "BOX PARFUM", unit: "Pcs" }), item_unit_qty: 1000,
            delivery_note_qty: 1000, allocated_qty: 1000, received_qty: 1000, accepted_qty: 1000, difference_qty: 0,
            destination_warehouse: rmDestination, lots,
        },
        {
            slug: "item-glass", po_item_slug: "po-item-glass", ...wireItemFields({ sku: "GLS01", name: "BOTOL KACA", unit: "Pcs" }), item_unit_qty: 0,
            delivery_note_qty: 500, allocated_qty: 500, received_qty: 0, accepted_qty: 0, difference_qty: -500, destination_warehouse: rmDestination, lots: [],
        },
    ],
    timeline: [],
    attachments: [batchAttachment("att-pl", "PACKING_LIST", "packing-list.pdf"), batchAttachment("att-sj", "DELIVERY_NOTE", "surat-jalan.pdf")],
});

// Terima Fisik with a batch per box line (final-decision BR54–BR59, change 2026-12-21).
/** The same arrival before the receipt: BOX PARFUM 1.000 Pcs and BOTOL KACA 500 Pcs, the Packing List and the Surat Jalan stored. */
export const wireReceiveBatchIncoming = (overrides: Record<string, unknown> = {}) => {
    const [box, glass] = wireBatchIncoming([]).items;
    return {
        ...wireBatchIncoming([]),
        status: "AWAITING_RECEIPT",
        received_on: null,
        receipt: null,
        items: [{ ...box, received_qty: 0, accepted_qty: 0, difference_qty: -1000 }, glass],
        ...overrides,
    };
};

/** The answer of `GET /qc/incoming/:slug/internal-batch-suggestion` (api.md → Suggestion read). */
export const wireInternalBatchSuggestion = (number: string | null, stored = false) => ({ number, stored });
