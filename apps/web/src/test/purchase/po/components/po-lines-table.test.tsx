// @vitest-environment jsdom
// T21 part A (AC19 screen part, BR18): the PO detail lines table shows the item fields, never `rm`.
import { describe, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PurchaseOrderLinesTable } from "@/features/purchase/po/components/po-lines-table";
import { buildPurchaseOrder, rmLineSeed } from "../fixtures";

vi.mock("@/features/purchase/po/po.service", () => ({ prodevSources: vi.fn().mockResolvedValue({ items: [] }) }));

const TOTALS = {
    ordered_qty: 3, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 3, total_amount: 0, total_amount_idr: 0,
    subtotal_amount: 0, subtotal_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
};

const renderTable = (po: ReturnType<typeof buildPurchaseOrder>, corrected?: { lineSlugs: string[]; chargeIndexes: number[] }) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PurchaseOrderLinesTable items={po.items} currency={po.currency} totals={TOTALS} corrected={corrected} />
    </QueryClientProvider>,
);

describe("PurchaseOrderLinesTable on item lines", () => {
    // AC19: 3 ROLL of SHR-10 (1 ROLL = 500 PCS) shows SKU, name with chip, line unit, and "= 1.500 PCS".
    test("AC19: the first column is SKU, then Nama with the type chip, then Satuan", () => {
        renderTable(buildPurchaseOrder({ status: "ORDERED", itemLines: [{ qty: 3, price: 1000 }] }));
        const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
        expect(headers.slice(0, 3)).toEqual(["SKU", "Nama", "Satuan"]);
        expect(headers).not.toContain("Bahan Baku");
        const row = screen.getByText("SHR-10").closest("tr")!;
        const cells = within(row).getAllByRole("cell");
        expect(cells[0]!.textContent).toBe("SHR-10");
        expect(cells[1]!.textContent).toContain("Sachet Shrink 10");
        expect(within(cells[1]!).getByText("FG")).toBeTruthy();
    });

    test("AC19: Satuan shows the line unit and the quantity in the item unit", () => {
        renderTable(buildPurchaseOrder({ status: "ORDERED", itemLines: [{ qty: 3, price: 1000 }] }));
        const row = screen.getByText("SHR-10").closest("tr")!;
        expect(within(row).getByText("ROLL")).toBeTruthy();
        expect(within(row).getByText("= 1.500 PCS")).toBeTruthy();
    });

    test("AC19: a line in its item unit shows no equivalent, and an RM item shows the chip RM", () => {
        renderTable(buildPurchaseOrder({ status: "ORDERED", itemLines: [rmLineSeed("rm-a", 10, 1000)] }));
        const row = screen.getByText("RM-A").closest("tr")!;
        expect(within(row).getByText("KG")).toBeTruthy();
        expect(within(row).getByText("RM")).toBeTruthy();
        expect(within(row).queryByText(/^= /)).toBeNull();
    });

    test("BR21: a corrected line is marked by its line slug", () => {
        renderTable(buildPurchaseOrder({ status: "DRAFT", itemLines: [{ slug: "poi-a", qty: 3, price: 1000 }, { slug: "poi-b", sku: "SHR-11", qty: 1, price: 1000 }] }),
            { lineSlugs: ["poi-b"], chargeIndexes: [] });
        expect(within(screen.getByText("SHR-11").closest("tr")!).getByText("Dikoreksi")).toBeTruthy();
        expect(within(screen.getByText("SHR-10").closest("tr")!).queryByText("Dikoreksi")).toBeNull();
    });
});
