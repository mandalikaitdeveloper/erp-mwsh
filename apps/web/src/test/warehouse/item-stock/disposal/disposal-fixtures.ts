import {
    ResponseItemStockDisposalDocumentSchema,
    ResponseItemStockDisposalListSchema,
    type ResponseItemStockDisposalDocumentDTO,
    type ResponseItemStockDisposalListDTO,
} from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";

/** A disposal as the server sends it, parsed by the shared schema (L275). The default is AC134: GOR-30 of 4 with REJECT 5 at gfg-sby. */
export function disposalDocument(overrides: Record<string, unknown> = {}): ResponseItemStockDisposalDocumentDTO {
    return ResponseItemStockDisposalDocumentSchema.parse({
        slug: "dsp-1", document_number: "PMS-202612-00001", status: "WAITING_APPROVAL", version: 3,
        location: { slug: "gfg-sby", name: "Gudang FG Surabaya" },
        line_count: 1, total_qty: 4, occurred_on: "2026-12-01", reason: "Rusak", notes: null, created_by: "Operator", approved_by: null,
        approved_at: null, cancelled_by: null, cancelled_at: null, cancel_reason: null,
        lines: [{ item: { id: "item-1", sku: "GOR-30", name: "GORGEOUS 30ML" }, qty: 4, reserved_qty: 4, reject_qty: 5, reject_reserved_qty: 4 }],
        attachments: [],
        ...overrides,
    });
}

export const disposalAttachment = { slug: "att-1", title: "Foto bukti", original_name: "bukti.pdf", mime_type: "application/pdf", size_bytes: 2048 };

export function disposalList(items: Array<Record<string, unknown>>): ResponseItemStockDisposalListDTO {
    return ResponseItemStockDisposalListSchema.parse({ items, total: items.length, page: 1, take: 25 });
}

/** The list row of a document: the document minus the fields that only the document page has. */
export function disposalRow(overrides: Record<string, unknown> = {}) {
    const { approved_at: _a, cancelled_by: _b, cancelled_at: _c, cancel_reason: _d, lines: _lines, attachments: _files, ...row } = disposalDocument(overrides);
    return row;
}
