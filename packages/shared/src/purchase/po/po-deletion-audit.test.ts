import { describe, expect, test } from "bun:test";
import { QueryPurchaseOrderDeletionAuditSchema, ResponsePurchaseOrderDeletionAuditSchema } from "./po-deletion-audit.schema.js";

describe("deleted draft audit contract", () => {
    test("normalizes pagination and rejects invalid bounds", () => {
        expect(QueryPurchaseOrderDeletionAuditSchema.parse({ page: "2", take: "10" }).page).toBe(2);
        expect(QueryPurchaseOrderDeletionAuditSchema.parse({ take: "500" }).take).toBe(500);
        for (const take of [0, 501, "abc", true]) expect(QueryPurchaseOrderDeletionAuditSchema.safeParse({ take }).success).toBe(false);
        expect(QueryPurchaseOrderDeletionAuditSchema.safeParse({ category: "OTHER" }).success).toBe(false);
    });
    test("normalizes dates and validates snapshot JSON", () => {
        const row = { id: "09f48792-6948-4b57-bfab-5b8fa029ee2c", po_slug: "draft", po_number: null, po_version: 1, actor_email: "user@test.local", reason: null, created_at: "2026-09-29T00:00:00.000Z", category: "LOCAL", supplier_name: null, snapshot: { items: [] } };
        expect(ResponsePurchaseOrderDeletionAuditSchema.parse(row).created_at).toBeInstanceOf(Date);
        expect(ResponsePurchaseOrderDeletionAuditSchema.safeParse({ ...row, created_at: "invalid" }).success).toBe(false);
        expect(ResponsePurchaseOrderDeletionAuditSchema.safeParse({ ...row, snapshot: { secret: undefined } }).success).toBe(false);
    });
});
