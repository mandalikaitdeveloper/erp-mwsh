// Fixtures of the outlet item stock reads. Each body is parsed by its shared schema in the test, so a wire change fails here.
export const ITEM_ID = "00000000-0000-4000-8000-000000000001";
export const KEY = "123e4567-e89b-42d3-a456-426614174000";
export const outlet = { slug: "otl-tp", code: "OTL-TP", name: "Outlet Tunjungan Plaza" };
export const listRow = {
    outlet,
    item: { id: ITEM_ID, sku: "GOR-30", name: "Gor 30" },
    good_qty: 3,
    return_qty: 2,
    return_reserved_qty: 1,
    return_available_qty: 1,
    total_qty: 5,
};
export const listBody = { items: [listRow], total: 1, page: 1, take: 25 };
export const tableReport = { title: "Stok Item Outlet", columns: [{ key: "sku", label: "SKU" }], rows: [{ sku: "GOR-30" }], total: 1 };
export const cardBody = {
    item: { id: ITEM_ID, sku: "GOR-30", name: "Gor 30" },
    locations: [{ slug: outlet.slug, name: outlet.name }],
    location: { slug: outlet.slug, name: outlet.name },
    stock_condition: "GOOD",
    period_month: "2026-12",
    period_month_to: "2026-12",
    summary: { opening_qty: 1, in_qty: 2, out_qty: 0, closing_qty: 3 },
    items: [{ id: 7, created_at: "2026-12-01T03:15:00.000Z", movement_type: "IN", reason: "Hitung ulang", actor: "outlet@test.local", in_qty: 2, out_qty: 0, balance_qty: 3 }],
    total: 1,
    page: 1,
    take: 25,
};
export const adjustBody = {
    movement: { id: 9, item_id: ITEM_ID, outlet_slug: outlet.slug, created_at: "2026-12-02T01:00:00.000Z", movement_type: "IN", qty: 2, qty_before: 1, qty_after: 3 },
    replayed: false,
};
export const conditionDocument = {
    slug: "irj-1",
    document_number: "IRJ-1",
    status: "POSTED",
    operation: "RECLASSIFY",
    version: 1,
    item: { id: ITEM_ID, sku: "GOR-30", name: "Gor 30" },
    outlet,
    occurred_on: "2026-12-01",
    qty: 1,
    reason: "Retur pelanggan",
    notes: null,
    created_by: "outlet@test.local",
    from_condition: "GOOD",
    to_condition: "RETURN",
    posted_at: "2026-12-02T01:00:00.000Z",
    balances: [{ condition: "GOOD", before: 3, after: 2 }, { condition: "RETURN", before: 0, after: 1 }],
    reversal_of: null,
    reversed_by: null,
};
export const conditionBody = { document: conditionDocument, replayed: false };
