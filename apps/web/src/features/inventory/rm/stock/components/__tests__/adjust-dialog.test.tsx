// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { RMStockAdjustDialog } from "../adjust-dialog";
import * as hooks from "../../use.stock";
import { RootProvider } from "@/components/providers";

vi.mock("../../use.stock", () => ({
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
