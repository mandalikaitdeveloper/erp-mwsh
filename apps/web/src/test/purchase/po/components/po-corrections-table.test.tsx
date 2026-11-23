// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ResponsePurchaseApprovalCorrectionDTO } from "@erp/shared/purchase/approval/approval.schema";
import { PurchaseOrderCorrectionsTable } from "@/features/purchase/po/components/po-corrections-table";
import { buildPurchaseOrder } from "../fixtures";

const correction = (overrides: Partial<ResponsePurchaseApprovalCorrectionDTO>): ResponsePurchaseApprovalCorrectionDTO => ({
    id: "c1", scope: "PO_ITEM", field: "ordered_qty", anchor_rm_slug: "rm-a", anchor_sort_order: null, anchor_label: "RM-A · RM A",
    previous_value: 10, suggested_value: 12, reason: null, status: "OPEN", outcome: null, outcome_value: null, is_legacy: false,
    addressed_at: null, created_at: new Date("2026-10-02T00:00:00.000Z"), ...overrides,
});

describe("PurchaseOrderCorrectionsTable", () => {
    test("uses Catatan for a submission with no per-row suggestions", () => {
        const po = buildPurchaseOrder({
            approvals: [{ submission_no: 1, decision: "CORRECTION_REQUESTED", reason: "Cek", corrections: [] }],
        });
        render(<PurchaseOrderCorrectionsTable po={po} />);
        expect(screen.getByText("Tidak ada usulan per baris, hanya catatan umum.")).toBeDefined();
    });

    test("shows the state of each suggestion against the saved PO", () => {
        const po = buildPurchaseOrder({
            items: [{ rmSlug: "rm-a", code: "RM-A", name: "RM A", qty: 12, price: 1000 }],
            payment_terms: [{ percent_of_total: 100, due_date: "2026-11-01T00:00:00.000Z" }],
            approvals: [{ submission_no: 1, decision: "CORRECTION_REQUESTED", reason: "Cek", corrections: [
                correction({}),
                correction({ id: "c2", scope: "PAYMENT_TERM", field: "percent_of_total", anchor_rm_slug: null, anchor_sort_order: 0, anchor_label: "Termin #1", previous_value: 100, suggested_value: 50 }),
            ] }],
        });
        render(<PurchaseOrderCorrectionsTable po={po} />);
        expect(screen.getByText("Diterapkan")).toBeDefined();
        expect(screen.getByText("Belum diterapkan")).toBeDefined();
        expect(screen.getByText("1 perlu ditindaklanjuti")).toBeDefined();
    });
});
