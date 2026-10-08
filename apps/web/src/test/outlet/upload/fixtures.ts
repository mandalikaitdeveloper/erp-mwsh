import {
    ResponseOutletUploadPreviewSchema,
    ResponseOutletUploadSchema,
    ResponseOutletUploadDetailSchema,
} from "@erp/shared/outlet/upload/upload.schema";

export const preview = ResponseOutletUploadPreviewSchema.parse({
    upload_id: "b6c7e081-22e1-4dc0-98a6-6b8c312ba5cc",
    kind: "SALES", month: 4, year: 2026,
    expires_at: "2099-04-01T00:30:00.000Z", original_filename: "sales.json",
    replaces_existing: true, current_revision: "a".repeat(64),
    summary: { total_rows: 3, valid_rows: 2, invalid_rows: 1, stored_rows: 1,
        outlet_count: 1, product_count: 1, total_quantity: 5 },
});
export const detail = ResponseOutletUploadDetailSchema.parse({
    preview,
    invalid: { items: [{ row_number: 3, product_code: "SKU", reasons: ["Quantity tidak boleh negatif"] }],
        total: 1, page: 1, take: 25, query: { page: 1, take: 25 } },
});
export const saved = ResponseOutletUploadSchema.parse({
    upload_id: preview.upload_id, kind: "SALES", month: 4, year: 2026,
    stored_rows: 1, invalid_rows: 1, replaced: true, revision: "b".repeat(64),
    saved_at: "2026-10-08T06:05:00.000Z",
});
