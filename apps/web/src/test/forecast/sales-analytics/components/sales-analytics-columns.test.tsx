/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { DataTable } from "@/components/ui/table/data";
import { TooltipProvider } from "@/components/ui/tooltip";
import { salesAnalyticsColumns } from "@/features/forecast/sales-analytics/components/columns";
import type { ResponseSalesAnalyticsDTO } from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { PERIODS, salesRow, SUMMARY } from "./sales-analytics.fixtures";

function renderTable(rows: ResponseSalesAnalyticsDTO[], onSort = vi.fn()) {
    const columns = salesAnalyticsColumns({ tab: "all", periods: PERIODS, summary: SUMMARY.summary, sortBy: "total_quantity", sortOrder: "desc", onSort });
    render(
        <TooltipProvider>
            <DataTable
                tableId="test-sales-analytics"
                persistState={false}
                columns={columns}
                data={rows}
                page={1}
                pageSize={25}
                total={rows.length}
                onPageChange={vi.fn()}
                onPageSizeChange={vi.fn()}
                showFooter
                renderToolbar={(columnSettings) => columnSettings}
                getRowId={(row: ResponseSalesAnalyticsDTO) => row.item_id}
            />
        </TooltipProvider>,
    );
    return { onSort };
}

describe("sales analytics columns", () => {
    it("shows SKU before Nama in the Produk header, and the SKU, name, category and size in the cell (AC14)", () => {
        renderTable([salesRow()]);

        const headerButtons = screen.getAllByRole("button").map((button) => button.textContent?.trim());
        expect(headerButtons.indexOf("SKU")).toBeGreaterThanOrEqual(0);
        expect(headerButtons.indexOf("SKU")).toBeLessThan(headerButtons.indexOf("Nama"));
        expect(screen.queryByRole("button", { name: "Kode" })).toBeNull();
        const row = screen.getByText("FG-001").closest("tr");
        if (!row) throw new Error("The row is missing");
        expect(within(row).getByText("Aurora")).toBeTruthy();
        expect(within(row).getByText("Eau de Parfum · 100 ML")).toBeTruthy();
    });

    it("shows a dash with the basis-0 hint for a null MoM (AC9)", () => {
        renderTable([salesRow()]);

        const row = screen.getByText("FG-001").closest("tr");
        if (!row) throw new Error("The row is missing");
        expect(within(row).getByText("MoM — (basis 0)")).toBeTruthy();
        expect(within(row).queryByText("+0,0%")).toBeNull();
    });

    it("writes the percentage with a sign and the trend color (AC10)", () => {
        renderTable([
            salesRow({
                months: [
                    { year: 2026, month: 4, quantity: 100, percentage: 50, trend: "UP" },
                    { year: 2026, month: 5, quantity: 50, percentage: -50, trend: "DOWN" },
                ],
            }),
        ]);

        const row = screen.getByText("FG-001").closest("tr");
        if (!row) throw new Error("The row is missing");
        const up = within(row).getByText("+50,0%").closest("[data-trend]");
        const down = within(row).getByText("-50,0%").closest("[data-trend]");
        expect(up?.getAttribute("data-trend")).toBe("UP");
        expect(up?.className).toContain("text-success");
        expect(down?.getAttribute("data-trend")).toBe("DOWN");
        expect(down?.className).toContain("text-destructive");
    });

    it("names the trend in words, so color is not the only signal", () => {
        renderTable([salesRow()]);

        const row = screen.getByText("FG-001").closest("tr");
        if (!row) throw new Error("The row is missing");
        expect(within(row).getByText(/Naik/)).toBeTruthy();
    });

    it("shows one column per period with the short month label", () => {
        renderTable([salesRow()]);

        expect(screen.getAllByText("Apr 26").length).toBeGreaterThan(0);
        expect(screen.getAllByText("Mei 26").length).toBeGreaterThan(0);
    });

    it("leaves a null category out and shows a dash for a null size", () => {
        renderTable([salesRow({ category_name: null, size: null, unit_name: "ML" })]);

        expect(screen.getByText("—")).toBeTruthy();
        expect(screen.queryByText(/Eau de Parfum/)).toBeNull();
    });

    it("shows the size alone when the unit is null", () => {
        renderTable([salesRow({ size: 30, unit_name: null })]);

        expect(screen.getByText("Eau de Parfum · 30")).toBeTruthy();
    });

    it("fills the footer from the summary, not from the page rows (AC15)", () => {
        renderTable([salesRow({ months: [{ year: 2026, month: 4, quantity: 1, percentage: null, trend: "UP" }, { year: 2026, month: 5, quantity: 2, percentage: 100, trend: "UP" }], total_quantity: 3 })]);

        const footer = document.querySelector("tfoot");
        if (!footer) throw new Error("The footer is missing");
        expect(within(footer as HTMLElement).getByText("TOTAL ALL FG")).toBeTruthy();
        expect(within(footer as HTMLElement).getByText("12.000")).toBeTruthy();
        expect(within(footer as HTMLElement).getByText("12.400")).toBeTruthy();
        expect(within(footer as HTMLElement).getByText("24.400")).toBeTruthy();
    });

    it("keeps the product column visible: the column settings cannot hide it (DS-G02)", () => {
        renderTable([salesRow()]);

        fireEvent.click(screen.getByRole("button", { name: /Kolom/ }));

        const dialog = screen.getByLabelText("Pengaturan kolom");
        expect(within(dialog).getByRole("checkbox", { name: "Produk" }).hasAttribute("disabled")).toBe(true);
        expect(within(dialog).getByRole("checkbox", { name: "Apr 26" }).hasAttribute("disabled")).toBe(false);
    });

    it("sorts by the clicked header key (AC13)", () => {
        const { onSort } = renderTable([salesRow()]);

        fireEvent.click(screen.getByRole("button", { name: "Nama" }));
        fireEvent.click(screen.getByRole("button", { name: "SKU" }));
        fireEvent.click(screen.getByRole("button", { name: "Total Qty" }));

        expect(onSort.mock.calls).toEqual([["name"], ["sku"], ["total_quantity"]]);
    });
});
