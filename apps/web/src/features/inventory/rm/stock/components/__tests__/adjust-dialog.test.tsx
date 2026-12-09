// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { RMStockAdjustDialog } from "../adjust-dialog";
import * as hooks from "@/features/inventory/rm/stock/use.stock";
import { RootProvider } from "@/components/providers";
import { last7MonthOptions } from "@/shared/period-month-options";

globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
} as any;
window.HTMLElement.prototype.scrollIntoView ??= () => {};

vi.mock("@/features/inventory/rm/stock/use.stock", () => ({
    useFormRMStockAdjust: vi.fn(),
    useRMStockLocationOptions: vi.fn(() => ({ options: [], isLoading: false })),
    useRMStockPickerOptions: vi.fn(() => ({ options: [], isLoading: false })),
}));

describe("RMStockAdjustDialog", () => {
    test("renders adjust dialog with RM info", () => {
        const mutateAsync = vi.fn().mockResolvedValue({});
        (hooks.useFormRMStockAdjust as any).mockReturnValue({
            mutateAsync, isPending: false,
        } as any);

        render(<RootProvider><RMStockAdjustDialog open={true} onOpenChange={vi.fn()} rmSlug="test-rm" rmBarcode="TEST-RM" /></RootProvider>);

        expect(screen.getByText("Adjust Stok RM")).toBeTruthy();
        // Identity chip is a read-only <span>, not a form input — getByText, not getByDisplayValue.
        expect(screen.getByText("TEST-RM")).toBeTruthy();
    });
});

describe("RMStockAdjustDialog backdated warning (F18)", () => {
    test("shows the propagation warning only after a past month is selected", async () => {
        (hooks.useFormRMStockAdjust as any).mockReturnValue({
            mutateAsync: vi.fn(), isPending: false,
        } as any);
        const warning = "Koreksi bulan lalu ikut memperbarui saldo GOOD bulan-bulan sesudahnya.";

        render(<RootProvider><RMStockAdjustDialog open={true} onOpenChange={vi.fn()} rmSlug="test-rm" rmBarcode="TEST-RM" /></RootProvider>);

        expect(screen.queryByText(warning)).toBeNull();
        fireEvent.click(screen.getByRole("combobox", { name: "Bulan" }));
        fireEvent.click(await screen.findByRole("option", { name: last7MonthOptions()[1]!.label }));

        expect(await screen.findByText(warning)).toBeTruthy();
        expect(screen.queryByText(/tidak otomatis memperbarui/)).toBeNull();
    });
});
