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
        handed_over_qty: 0,
        supplier_open_qty: 0,
        lot_count: 1,
        counted_lot_count: 0,
    },
    replayed: false,
};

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
    rm: { slug: "rm-1", code: "RM01", name: "Alkohol", uom: "KG" },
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
            returns: [],
            settlements: [],
        },
    ],
    replayed: false,
};

export const wireHandover = {
    slug: "hdo-1",
    handover_number: "QCH-2026-0001",
    status: "PENDING_QC_APPROVAL",
    version: 4,
    revision: 2,
    source_warehouse: warehouse("wh-qc", "Gudang QC"),
    destination_warehouse: warehouse("wh-rm", "Gudang RM"),
    occurred_on: "2026-10-18",
    notes: null,
    created_by: "qc@example.com",
    created_at: "2026-10-18T10:00:00.000Z",
    updated_at: "2026-10-18T11:00:00.000Z",
    cancel_reason: null,
    cancelled_by: null,
    cancelled_at: null,
    surrendered_by: null,
    received_by: null,
    received_at: null,
    receive_posting_group_id: null,
    reversed_by: null,
    reversed_at: null,
    reverse_reason: null,
    reverse_posting_group_id: null,
    pending_stage: "QC",
    summary: { item_count: 1, total_qty: 40 },
    items: [{ slug: "hdo-item-1", lot: lotReference, qty: 40 }],
    replayed: false,
};

const signature = (position: string) => ({ position, name: null, email: null, signed_at: null });

export const wireHandoverPrintData = {
    handover: wireHandover,
    suppliers: [{ slug: "sup-1", code: "SUP01", name: "PT Pemasok" }],
    references: [
        {
            po_slug: "po-1",
            po_number: "PO-2026-0001",
            incoming_slug: "inc-1",
            incoming_number: "QCI-2026-0001",
            sj_number: "SJ-001",
            sj_date: "2026-10-16",
        },
    ],
    signatures: ["CREATED_BY", "QC_APPROVER", "RM_APPROVER", "SURRENDERED_BY", "RECEIVED_BY"].map(signature),
    watermark: "NOT_APPROVED",
    generated_at: "2026-10-18T12:00:00.000Z",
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
