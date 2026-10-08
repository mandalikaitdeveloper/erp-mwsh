import { describe, expect, test } from "bun:test";
import { RequestPurchaseOrderReportSchema, ResponsePurchaseOrderReportSchema, RequestPurchaseOrderApprovalReportSchema, ResponsePurchaseOrderApprovalReportSchema } from "../purchase/po/po.schema.js";
import { RequestPurchaseOrderDeletionAuditReportSchema, ResponsePurchaseOrderDeletionAuditReportSchema } from "../purchase/po/po-deletion-audit.schema.js";
import { RequestPurchaseRmCandidateReportSchema, ResponsePurchaseRmCandidateReportSchema } from "../purchase/po/candidates/candidates.schema.js";
import { RequestPurchaseOrderDiscrepancyReportSchema, ResponsePurchaseOrderDiscrepancyReportSchema } from "../purchase/discrepancy/discrepancy.schema.js";
const guid = "123e4567-e89b-42d3-a456-426614174000";
describe("purchasing report contracts", () => {
    for (const [name, request, response, id, key] of [
        ["PO", RequestPurchaseOrderReportSchema, ResponsePurchaseOrderReportSchema, "po-a", "po_number"],
        ["approval", RequestPurchaseOrderApprovalReportSchema, ResponsePurchaseOrderApprovalReportSchema, "po-a", "requester"],
        ["deleted", RequestPurchaseOrderDeletionAuditReportSchema, ResponsePurchaseOrderDeletionAuditReportSchema, guid, "reason"],
        ["candidate", RequestPurchaseRmCandidateReportSchema, ResponsePurchaseRmCandidateReportSchema, "rm-a", "approved_qty"],
        ["discrepancy", RequestPurchaseOrderDiscrepancyReportSchema, ResponsePurchaseOrderDiscrepancyReportSchema, "po-item-a", "missing_qty"],
    ] as const) {
        test(`${name} validates scoped identity, selection and public projection`, () => {
            expect(request.safeParse({ scope: "ALL" }).success).toBe(true);
            expect(request.safeParse({ scope: "SELECTED", selected_ids: [id], columns: [key] }).success).toBe(true);
            for (const payload of [{ scope: "SELECTED", selected_ids: [] }, { scope: "SELECTED", selected_ids: [id, id] }, { scope: "ALL", query: { take: 25 } }, { scope: "ALL", query: { selectedSlugs: [id] } }, { scope: "ALL", columns: ["snapshot"] }]) expect(request.safeParse(payload).success).toBe(false);
            const table = { title: name, columns: [{ key, label: key }], rows: [{ [key]: "Value" }], total: 1 };
            expect(response.safeParse(table).success).toBe(true);
            expect(response.safeParse({ ...table, total: 2 }).success).toBe(false);
            expect(response.safeParse({ ...table, rows: [{ [key]: "Value", snapshot: "raw" }] }).success).toBe(false);
            expect(response.safeParse({ ...table, columns: [{ key: "snapshot", label: "Snapshot" }], rows: [{ snapshot: "raw" }] }).success).toBe(false);
        });
    }
    test("PO report retains draft/lifecycle, capabilities filters and sort without pagination", () => {
        for (const scope of ["draft", "lifecycle"]) expect(RequestPurchaseOrderReportSchema.safeParse({ scope: "ALL", query: { scope, category: "FRAGRANCE", supplier_slug: "s", rm_slug: "r", po_month: 10, po_year: 2026, sort_by: "total_amount", sort_order: "asc", status: "DRAFT" } }).success).toBe(true);
        expect(RequestPurchaseOrderApprovalReportSchema.safeParse({ scope: "ALL", query: { category: "LOCAL", sort_by: "submitted_at", sort_order: "desc" } }).success).toBe(true);
    });
    test("JSON periods remain strict for PO candidates and discrepancies", () => {
        for (const value of ["10", 0, 13]) {
            expect(RequestPurchaseOrderReportSchema.safeParse({ scope: "ALL", query: { po_month: value } }).success).toBe(false);
            expect(RequestPurchaseRmCandidateReportSchema.safeParse({ scope: "ALL", query: { month: value } }).success).toBe(false);
            expect(RequestPurchaseOrderDiscrepancyReportSchema.safeParse({ scope: "ALL", query: { po_month: value } }).success).toBe(false);
        }
        expect(RequestPurchaseRmCandidateReportSchema.safeParse({ scope: "ALL", query: { month: 10, year: 2026 } }).success).toBe(true);
        expect(RequestPurchaseOrderDeletionAuditReportSchema.safeParse({ scope: "SELECTED", selected_ids: ["po-slug"] }).success).toBe(false);
        expect(RequestPurchaseOrderDiscrepancyReportSchema.safeParse({ scope: "ALL", query: { supplier_slug: "supplier", po_month: 10, po_year: 2026, sort_by: "receipt_date" } }).success).toBe(true);
    });
});
