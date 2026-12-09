// Fixtures of the S7g outlet sales import. Each body is parsed by its shared schema in the tests, so a wire change fails here.
export const IMPORT_ID = "c5b5e331-dce0-43cf-94cc-2eb376fa4d90";
export const OTHER_IMPORT_ID = "0b1d3f7e-5a84-4c3e-9d2a-7f6c8e1b2a34";
export const KEY = "123e4567-e89b-42d3-a456-426614174000";
export const ITEM_ID = "00000000-0000-4000-8000-000000000001";
export const outlet = { slug: "otl-tp", code: "OTL-TP", name: "Outlet Tunjungan Plaza" };

export const previewBody = {
    import_id: IMPORT_ID,
    sales_date: "2026-12-05",
    counts: { valid: 1, skipped: 0, error: 0 },
    outlets: [{ ...outlet, sales_qty: 3, customer_return_qty: 0 }],
    rows: [{ row_number: 2, outlet_code: "OTL-TP", sku: "GOR-30", qty: 3, kind: "SALE", good_qty: 10, result: "VALID", message: null }],
};
export const enqueueBody = { import_id: IMPORT_ID, state: "QUEUED" };
export const statusBody = (state: "QUEUED" | "RUNNING" | "DONE" | "FAILED") => ({
    state,
    failed_reason: state === "FAILED" ? "STOCK_INSUFFICIENT" : null,
    failed_rows: [],
    slug: state === "DONE" ? "ipo-202612-00001" : null,
});
export const listRow = {
    slug: "ipo-202612-00001",
    document_number: "IPO-202612-00001",
    sales_date: "2026-12-05",
    status: "POSTED",
    outlet_count: 1,
    line_count: 1,
    sales_qty: 3,
    customer_return_qty: 0,
    created_by: "admin@test.local",
    posted_at: "2026-12-07T03:00:00.000Z",
};
export const listBody = { items: [listRow], total: 1, page: 1, take: 25 };
export const detailBody = {
    ...listRow,
    version: 1,
    original_filename: "penjualan.csv",
    cancelled_by: null,
    cancelled_at: null,
    cancel_reason: null,
    outlets: [{ ...outlet, sales_qty: 3, customer_return_qty: 0 }],
};
export const cancelledBody = {
    ...detailBody,
    status: "CANCELLED",
    version: 2,
    cancelled_by: "admin@test.local",
    cancelled_at: "2026-12-08T03:00:00.000Z",
    cancel_reason: "Salah file",
};
export const linesBody = {
    items: [{ outlet, item: { id: ITEM_ID, sku: "GOR-30", name: "Gor 30" }, qty: 3, kind: "SALE" }],
    total: 1,
    page: 1,
    take: 25,
};
