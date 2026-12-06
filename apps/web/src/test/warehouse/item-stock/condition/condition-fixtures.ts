import { ResponseItemStockConditionDocumentSchema, type ResponseItemStockConditionDocumentDTO } from "@erp/shared/warehouse/item-stock/condition/condition.schema";

/** A condition document as the server sends it, parsed by the shared schema (L275). The default is a posted GOOD → RETURN move of 3. */
export function conditionDocument(overrides: Record<string, unknown> = {}): ResponseItemStockConditionDocumentDTO {
    return ResponseItemStockConditionDocumentSchema.parse({
        slug: "irr-1", document_number: "IRR-202612-00001", status: "POSTED", operation: "RECLASSIFY", version: 1,
        item: { id: "item-1", sku: "FG-1", name: "Item" }, location: { slug: "gudang", name: "Gudang" },
        occurred_on: "2026-12-01", posted_at: "2026-12-02T02:00:00Z", qty: 3, reason: "Rusak", notes: null, created_by: "Operator",
        from_condition: "GOOD", to_condition: "RETURN",
        balances: [{ condition: "GOOD", before: 10, after: 7 }, { condition: "RETURN", before: 0, after: 3 }],
        reversal_of: null, reversed_by: null, attachments: [],
        ...overrides,
    });
}
