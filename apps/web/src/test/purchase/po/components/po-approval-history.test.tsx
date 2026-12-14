// @vitest-environment jsdom
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PurchaseOrderApprovalHistory } from "@/features/purchase/po/components/po-approval-history";
import { buildPurchaseOrder } from "../fixtures";

// QA 2026-12-14: the history printed the enum (CORRECTION_REQUESTED, APPROVED); it says the words of the screen now.
const approval = (decision: "PENDING" | "APPROVED" | "CORRECTION_REQUESTED", no: number) => ({
    id: `ap-${no}`, submission_no: no, po_version: 3, submitted_by: "buyer@test.local", submitted_at: new Date("2026-12-14T11:43:16.000Z"), decision,
    decided_by: decision === "PENDING" ? null : "approver@test.local", decided_at: decision === "PENDING" ? null : new Date("2026-12-14T11:44:30.000Z"), reason: null, created_at: new Date("2026-12-14T11:43:16.000Z"), corrections: [],
});

describe("PurchaseOrderApprovalHistory decision labels", () => {
    test("writes each decision in Indonesian and never the enum", () => {
        const po = { ...buildPurchaseOrder({ status: "ORDERED" }), approvals: [approval("CORRECTION_REQUESTED", 1), approval("APPROVED", 2), approval("PENDING", 3)] };
        const { container } = render(<PurchaseOrderApprovalHistory po={po} />);
        expect(screen.getByText("Koreksi diminta")).toBeTruthy();
        expect(screen.getByText("Disetujui")).toBeTruthy();
        expect(screen.getByText("Menunggu keputusan")).toBeTruthy();
        expect(container.textContent).not.toMatch(/CORRECTION_REQUESTED|APPROVED|PENDING/);
    });
});
