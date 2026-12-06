import {
    ResponseItemStockOutletReturnDocumentSchema,
    ResponseItemStockOutletReturnListSchema,
    type ResponseItemStockOutletReturnDocumentDTO,
    type ResponseItemStockOutletReturnListDTO,
} from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";

/** A receipt as the server sends it, parsed by the shared schema (L275). The default is AC132: GOR-30 2 and GOR-50 1 from OUT-BDG at gfg-sby. */
export function outletReturnDocument(overrides: Record<string, unknown> = {}): ResponseItemStockOutletReturnDocumentDTO {
    return ResponseItemStockOutletReturnDocumentSchema.parse({
        slug: "rtn-1", document_number: "RTN-202612-00001", status: "POSTED", version: 1,
        location: { slug: "gfg-sby", name: "Gudang FG Surabaya" }, outlet: { slug: "out-bdg", code: "OUT-BDG", name: "Outlet Bandung" },
        line_count: 2, total_qty: 3, occurred_on: "2026-12-01", reason: "Barang kembali dari outlet", notes: null, created_by: "Operator",
        posted_at: "2026-12-02T02:00:00Z", reversed_at: null, reversed_by: null, reversal_reason: null,
        lines: [
            { item: { id: "item-1", sku: "GOR-30", name: "GORGEOUS 30ML" }, qty: 2, return_before: 0, return_after: 2 },
            { item: { id: "item-2", sku: "GOR-50", name: "GORGEOUS 50ML" }, qty: 1, return_before: 0, return_after: 1 },
        ],
        attachments: [],
        ...overrides,
    });
}

export function outletReturnList(items: Array<Record<string, unknown>>): ResponseItemStockOutletReturnListDTO {
    return ResponseItemStockOutletReturnListSchema.parse({ items, total: items.length, page: 1, take: 25 });
}

/** The list row of a document: the document minus the fields that only the document page has. */
export function outletReturnRow(overrides: Record<string, unknown> = {}) {
    const { posted_at: _postedAt, reversed_at: _at, reversed_by: _by, reversal_reason: _reason, lines: _lines, attachments: _files, ...row } = outletReturnDocument(overrides);
    return row;
}
