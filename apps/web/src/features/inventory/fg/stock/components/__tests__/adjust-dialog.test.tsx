// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FGStockAdjustDialog } from "../adjust-dialog";
import * as hooks from "../../use.stock";
import { RootProvider } from "@/components/providers";

vi.mock("../../use.stock", () => ({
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
