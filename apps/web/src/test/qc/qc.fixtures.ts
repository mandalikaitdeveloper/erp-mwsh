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
    sj_number: "SJ-001",
    sj_date: "2026-10-16",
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
        sj_qty: 100,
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
    counts: [], decisions: [], corrections: [],
    ...wireItemFields(fields),
    item_unit_qty: 1500,
    ...overrides,
});

// An incoming item row with the item fields and no RM or FG identity (BR29).
export const wireIncomingItem = (overrides: Record<string, unknown> = {}, fields: WireItemOptions = { unit: "ROLL", itemUnit: "PCS", ratio: { n: "500", d: "1" } }) => ({
    slug: "item-1", po_item_slug: "po-item-1",
    sj_qty: 3, allocated_qty: 3, received_qty: 3, accepted_qty: 3, difference_qty: 0,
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
    sj_number: "SJ-001",
    ...wireItemFields({ sku: "ALK-01", name: "Alkohol", unit: "KG" }),
    item_unit_qty: 1,
    qc_warehouse: warehouse("wh-qc", "Gudang QC"),
    destination_warehouse: warehouse("wh-rm", "Gudang RM"),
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
            released_qty: 0,
            releases: [],
        },
    ],
    replayed: false,
};

export const wireAttachment = {
    slug: "att-1",
    owner_type: "INCOMING",
    document_type: "SURAT_JALAN",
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
