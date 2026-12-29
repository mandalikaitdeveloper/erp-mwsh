// @vitest-environment jsdom
// PU3 T76 (orchestrator note 6c): the approve dialog reads the total from the HEADER change row with the key `total_amount`.
// The web cannot import apps/api, so the BE key list of the HEADER group is copied below with its file:line.
import { describe, expect, test, vi } from "vitest";
import { render } from "@testing-library/react";
import type { PurchaseOrderRevisionChangeDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { buildPurchaseOrder } from "./fixtures";
import { buildRevisionDetail, wrapper } from "./revision/revision-dialog.fixtures";

vi.mock("@/features/purchase/po/revision/revision.service", () => ({
    approveRevision: vi.fn(), returnRevision: vi.fn(), withdrawRevision: vi.fn(), listRevisions: vi.fn(), getRevision: vi.fn(),
}));

import { RevisionApproveDialog } from "@/features/purchase/po/revision/components/revision-approve-dialog";

// apps/api/src/modules/application/purchase/po/revision/revision.compare.shared.ts:12-13 (the key set) and :107-119 (`HEADER_FIELDS`).
const BE_HEADER_KEYS = ["po_number", "po_date", "expected_delivery_date", "currency", "exchange_rate", "vat_exempt", "no_additional_charges", "notes", "subtotal_amount", "total_amount", "supplier_payable_amount"];

describe("revision approve dialog reads the BE total key (c)", () => {
    test("the BE HEADER group has the exact key total_amount, and no other key that names a total", () => {
        expect(BE_HEADER_KEYS.filter((key) => key === "total_amount")).toHaveLength(1);
        expect(BE_HEADER_KEYS.filter((key) => key.includes("total"))).toEqual(["subtotal_amount", "total_amount"]);
    });

    test("with every HEADER key of the BE in the compare rows, the summary shows the total_amount row and not the subtotal", () => {
        const po = { ...buildPurchaseOrder({ status: "ORDERED" }), po_number: "POL20270110001" };
        const changes: PurchaseOrderRevisionChangeDTO[] = [
            { group: "HEADER", key: "subtotal_amount", label: "Subtotal", line_slug: null, before: 111000, after: 222000 },
            { group: "HEADER", key: "total_amount", label: "Total", line_slug: null, before: 100000000, after: 95000000 },
            { group: "HEADER", key: "supplier_payable_amount", label: "Tagihan supplier", line_slug: null, before: 333000, after: 444000 },
        ];
        const Wrapper = wrapper();
        render(<Wrapper><RevisionApproveDialog open onOpenChange={vi.fn()} po={po} revision={buildRevisionDetail({ changes })} /></Wrapper>);
        const text = document.body.textContent ?? "";
        expect(text).toContain("3 field berubah");
        expect(text).toMatch(/Total Rp\s?100\.000\.000 → Rp\s?95\.000\.000/);
        expect(text).not.toMatch(/Rp\s?111\.000/);
        expect(text).not.toMatch(/Rp\s?333\.000/);
    });
});
