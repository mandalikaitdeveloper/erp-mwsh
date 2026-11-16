/** @vitest-environment jsdom */
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

vi.mock("@/features/purchase/po/use.po", () => ({
    usePurchaseOrderProdevSources: () => new Map(),
}));

import { PurchaseOrderLinesTable } from "@/features/purchase/po/components/po-lines-table";

type Item = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];
const line = (slug: string, name: string, kind: "ROLE" | "GENERAL", open: number): Item => ({
    slug,
    rm: { slug: `item-${slug}`, code: slug.toUpperCase(), name, uom: "pcs", item_kind: kind, fg_role: false },
    ordered_qty: 10, net_received_qty: 10 - open, missing_qty: 0, cancelled_qty: 0, open_qty: open, manual_qty: 0, manual_reason: null,
    unit_price: 1, unit_price_idr: 1, line_total: 10, line_total_idr: 10,
    expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
} as unknown as Item); // reason: fixture keeps only the fields the table reads

const totals = {
    ordered_qty: 30, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 19,
    total_amount: 30, total_amount_idr: 30, subtotal_amount: 30, subtotal_amount_idr: 30,
    supplier_payable_amount: 30, supplier_payable_amount_idr: 30,
};
const items = [line("g1", "Kertas A4", "GENERAL", 10), line("r1", "Alkohol", "ROLE", 5), line("g2", "Tinta", "GENERAL", 0)];

const rowOf = (name: string): HTMLElement => {
    const row = screen.getByText(name).closest("tr");
    if (!row) throw new Error(`row of ${name} not found`);
    return row;
};

describe("PurchaseOrderLinesTable general lines (IM25)", () => {
    test("marks general lines Tanpa QC and role lines not", () => {
        render(<PurchaseOrderLinesTable items={items} currency="IDR" totals={totals} />);

        expect(within(rowOf("Kertas A4")).getByText("Tanpa QC")).toBeTruthy();
        expect(within(rowOf("Tinta")).getByText("Tanpa QC")).toBeTruthy();
        expect(within(rowOf("Alkohol")).queryByText("Tanpa QC")).toBeNull();
    });

    test("shows Terima only on a general line with open quantity, and only when the caller allows it", () => {
        const onReceiveGeneral = vi.fn();
        const { rerender } = render(<PurchaseOrderLinesTable items={items} currency="IDR" totals={totals} onReceiveGeneral={onReceiveGeneral} />);

        fireEvent.click(screen.getByRole("button", { name: "Terima Kertas A4" }));
        expect(onReceiveGeneral).toHaveBeenCalledWith(items[0]);
        expect(screen.queryByRole("button", { name: "Terima Alkohol" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Terima Tinta" })).toBeNull();

        rerender(<PurchaseOrderLinesTable items={items} currency="IDR" totals={totals} />);
        expect(screen.queryByRole("button", { name: "Terima Kertas A4" })).toBeNull();
    });
});
