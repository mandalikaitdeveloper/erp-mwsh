/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseItemStockOutletCardSchema } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { OutletCardScreen } from "@/features/warehouse/item-stock/outlet/components/outlet-card-screen";
import { validateOutletCardSearch } from "@/features/warehouse/item-stock/outlet/outlet-state";
import { ITEM_ID, cardBody, outlet } from "@/test/warehouse/item-stock/outlet/outlet-fixtures";

// The Kartu Stok of an outlet reads through the feature hook; the columns are the real ones.
const hooks = vi.hoisted(() => ({ card: vi.fn(), options: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/outlet/use.outlet", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useOutletItemStockCard: hooks.card,
    useOutletItemStockOptions: hooks.options,
}));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("./link-mock")).MockLink }));

const movement = { id: 7, created_at: "2026-12-07T03:00:00.000Z", movement_type: "OUT", reason: "Penjualan outlet", actor: "admin@test.local", in_qty: 0, out_qty: 3, balance_qty: 7 };
const salesImport = { slug: "ipo-202612-00001", document_number: "IPO-202612-00001", sales_date: "2026-12-05" };
const ready = (items: object[]) => ({ data: ResponseItemStockOutletCardSchema.parse({ ...cardBody, items, total: items.length }), isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn() });
const renderScreen = () => render(<OutletCardScreen itemId={ITEM_ID} search={validateOutletCardSearch({ outlet: "otl-tp" })} onSearchChange={vi.fn()} />);

beforeEach(() => {
    hooks.options.mockReturnValue({ data: [outlet], isLoading: false, isError: false });
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Kartu Stok of an outlet, reference of a sales import (BR96)", () => {
    it("shows the sales date and links the import number to the import page (AC176)", () => {
        hooks.card.mockReturnValue(ready([{ ...movement, sales_import: salesImport }]));
        renderScreen();
        const row = screen.getByRole("row", { name: /Penjualan outlet/ });
        const link = within(row).getByRole("link", { name: "IPO-202612-00001" });
        expect(link.getAttribute("href")).toBe("/outlet/item-stock/sales-import/ipo-202612-00001");
        expect(within(row).getByText("Tanggal Penjualan 05 Des 2026")).toBeTruthy();
    });

    it("shows a dash for a movement of another source and for an answer without the field", () => {
        hooks.card.mockReturnValue(ready([{ ...movement, id: 8, reason: "Hitung ulang", sales_import: null }, { ...movement, id: 9, reason: "Adjust" }]));
        renderScreen();
        for (const name of [/Hitung ulang/, /Adjust/]) {
            const row = screen.getByRole("row", { name });
            expect(within(row).queryByRole("link")).toBeNull();
            expect(within(row).getByTestId("card-reference").textContent).toBe("—");
        }
    });

    it("has the column header Referensi", () => {
        hooks.card.mockReturnValue(ready([{ ...movement, sales_import: salesImport }]));
        renderScreen();
        expect(screen.getByRole("columnheader", { name: "Referensi" })).toBeTruthy();
    });
});
