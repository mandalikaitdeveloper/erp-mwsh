/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/features/warehouse/stock-opname/use.stock-opname", () => ({
    useStockOpnameItemOptions: () => ({ data: [], isLoading: false }),
    useActionAddStockOpnameItem: () => ({ status: "idle", isSaving: false }),
}));
import { AddItemDialog } from "@/features/warehouse/stock-opname/components/detail/add-item-dialog";
describe("add item", () => {
    it("does not expose system quantity during blind count", () => {
        render(<AddItemDialog slug="so" open onOpenChange={() => {}} />);
        expect(screen.getByText("Tambah barang")).toBeTruthy();
        expect(screen.queryByText(/Sistem:/)).toBeNull();
    });
});
