// @vitest-environment jsdom
import { expectField, openActivity } from "./po-history-assertions";
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PoDetailHeader } from "@/features/purchase/po/components/po-detail-header";
import { PurchaseOrderTimeline } from "@/features/purchase/po/components/po-timeline";
import { buildPurchaseOrder } from "../fixtures";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));

// An AMENDED entry that moved the PO date from November to October and renumbered the PO (AC25).
function amendedEntry(poDateAfter: Date): NonNullable<ResponsePurchaseOrderDTO["timeline"]>[number] {
    return {
        type: "AMENDED",
        reason: "PO Open Oktober",
        actor: "Staff A",
        created_at: new Date("2026-11-25T04:00:00.000Z"),
        before: { version: 3, expected_delivery_date: null, po_date: new Date("2026-11-03T00:00:00.000Z"), po_number: "PO-202611-0007" },
        after: { version: 4, expected_delivery_date: null, po_date: poDateAfter, po_number: "PO-202610-0013" },
    };
}

// BR11, BR12: the header names the retired numbers; the history names the old and new date and number.
describe("PO number history (BR11, BR12)", () => {
    test("the header shows the retired number under the PO number", () => {
        const po = { ...buildPurchaseOrder(), retired_po_numbers: ["PO-202611-0007"] };
        render(<PoDetailHeader po={po} listRoute="/purchase/po" />);

        expect(screen.getByText("Nomor lama: PO-202611-0007")).toBeDefined();
    });

    test("the header shows no retired line when the PO has no retired number", () => {
        render(<PoDetailHeader po={{ ...buildPurchaseOrder(), retired_po_numbers: [] }} listRoute="/purchase/po" />);

        expect(screen.queryByText(/Nomor lama/)).toBeNull();
    });

    test("the PO Diubah entry shows the PO date and PO number change with the reason (AC25)", () => {
        render(<PurchaseOrderTimeline timeline={[amendedEntry(new Date("2026-10-31T00:00:00.000Z"))]} />);
        openActivity("PO Diubah");

        expect(screen.getByText("PO Diubah")).toBeDefined();
        expectField("Tanggal PO", "03 Nov 2026", "31 Okt 2026");
        expectField("Nomor PO", "PO-202611-0007", "PO-202610-0013");
        // The entry shows who made the change and when (created_at), with the reason.
        expect(screen.getByText("Staff A")).toBeDefined();
        expect(screen.getByText("PO Open Oktober")).toBeDefined();
        expect(screen.getByText("25 Nov 2026, 11.00 WIB")).toBeDefined();
    });

    test("the PO Diubah entry shows no date row when the PO date did not change", () => {
        render(<PurchaseOrderTimeline timeline={[amendedEntry(new Date("2026-11-03T00:00:00.000Z"))]} />);
        openActivity("PO Diubah");

        expect(screen.queryByRole("rowheader", { name: "Tanggal PO" })).toBeNull();
        expectField("Nomor PO", "PO-202611-0007", "PO-202610-0013");
    });
});
