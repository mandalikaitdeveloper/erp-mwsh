// Wire fixtures of /qc/penyerahan. Each one passes the shared Response schema; dates stay ISO strings, as apiFetch returns
// them, so a test can prove that the service parsed them. The lines carry the item identity only (BR29).

export const KEY_1 = "11111111-1111-4111-8111-111111111111";
export const KEY_2 = "22222222-2222-4222-8222-222222222222";

const item = { id: "7b0e1d2c-3f4a-4b5c-8d6e-9f0a1b2c3d4e", sku: "SHR-10", name: "Shrink 10", type: "RM" };

export const wirePenyerahanRow = {
    slug: "pyr-a",
    penyerahan_number: "QCP-202612-0001",
    status: "POSTED",
    incoming: { slug: "incoming-a", incoming_number: "QCI-202612-0001" },
    po: { slug: "po-a", po_number: "PO-202612-0001" },
    destination_kind: "RM",
    destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
    line_count: 1,
    created_at: "2026-12-15T02:00:00.000Z",
    submitted_at: "2026-12-15T03:00:00.000Z",
};

export const wirePenyerahan = {
    ...wirePenyerahanRow,
    version: 2,
    qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" },
    submitted_by: "qc@test.local",
    reversed_by: null,
    reversed_at: null,
    reverse_reason: null,
    lines: [
        {
            slug: "pyr-line-a",
            lot: { slug: "lot-a", lot_code: "LOT-202612-0001", supplier_batch: null },
            item,
            unit: { id: 12, name: "ROLL" },
            item_unit_ratio: { n: "500", d: "1" },
            item_unit: { id: 3, name: "PCS" },
            remaining_good_qty: 0,
            qty: 3,
            item_unit_qty: 1500,
        },
    ],
};

export const wirePenyerahanPrint = {
    penyerahan_number: "QCP-202612-0001",
    status: "POSTED",
    submitted_at: "2026-12-15T03:00:00.000Z",
    submitted_by: "qc@test.local",
    qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" },
    destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
    incoming: { incoming_number: "QCI-202612-0001" },
    po: { po_number: "PO-202612-0001" },
    supplier: { name: "PT Pemasok" },
    lines: [
        { lot_code: "LOT-202612-0001", item, qty: 3, unit: { id: 12, name: "ROLL" }, item_unit_qty: 1500, item_unit: { id: 3, name: "PCS" } },
    ],
};

export const wirePenyerahanPage = (query: Record<string, unknown>) => ({
    items: [wirePenyerahanRow],
    total: 1,
    page: 1,
    take: 50,
    query: { page: 1, take: 50, ...query },
});
