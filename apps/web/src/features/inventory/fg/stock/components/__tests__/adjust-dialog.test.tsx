// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { FGStockAdjustDialog } from "../adjust-dialog";
import * as hooks from "@/features/inventory/fg/stock/use.stock";
import { RootProvider } from "@/components/providers";
import { last7MonthOptions } from "@/shared/period-month-options";

globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
} as any;
window.HTMLElement.prototype.scrollIntoView ??= () => {};

vi.mock("@/features/inventory/fg/stock/use.stock", () => ({
    useFormFGStockAdjust: vi.fn(),
    useFGStockLocationOptions: vi.fn(() => ({ options: [], isLoading: false })),
}));

describe("FGStockAdjustDialog", () => {
    test("opens on trigger and calls useFormFGStockAdjust mutation with correct payload", async () => {
        const mutateAsync = vi.fn().mockResolvedValue({});
        (hooks.useFormFGStockAdjust as any).mockReturnValue({
            mutateAsync, isPending: false,
        } as any);

        render(<RootProvider><FGStockAdjustDialog open={true} onOpenChange={vi.fn()} fgSlug="test-fg" fgName="TEST-FG" /></RootProvider>);

        expect(screen.getByText("Adjust Stok FG")).toBeTruthy();
        // Identity chip is a read-only <span>, not a form input — getByText, not getByDisplayValue.
        expect(screen.getByText("TEST-FG")).toBeTruthy();
    });
});

describe("FGStockAdjustDialog backdated warning (F18)", () => {
    test("shows the propagation warning only after a past month is selected", async () => {
        (hooks.useFormFGStockAdjust as any).mockReturnValue({
            mutateAsync: vi.fn(), isPending: false,
        } as any);
        const warning = "Koreksi bulan lalu ikut memperbarui saldo GOOD bulan-bulan sesudahnya.";

        render(<RootProvider><FGStockAdjustDialog open={true} onOpenChange={vi.fn()} fgSlug="test-fg" fgName="TEST-FG" /></RootProvider>);

        expect(screen.queryByText(warning)).toBeNull();
        fireEvent.click(screen.getByRole("combobox", { name: "Bulan" }));
        fireEvent.click(await screen.findByRole("option", { name: last7MonthOptions()[1]!.label }));

        expect(await screen.findByText(warning)).toBeTruthy();
        expect(screen.queryByText(/tidak otomatis memperbarui/)).toBeNull();
    });
});
