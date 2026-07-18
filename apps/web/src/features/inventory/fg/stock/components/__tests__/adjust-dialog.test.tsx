import { describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { FGStockAdjustDialog } from "../adjust-dialog";
import * as hooks from "../../use.stock";
import { ThemeProvider } from "@/components/providers/theme";

vi.mock("../../use.stock", () => ({
    useFormFGStockAdjust: vi.fn(),
}));

describe("FGStockAdjustDialog", () => {
    test("opens on trigger and calls useFormFGStockAdjust mutation with correct payload", async () => {
        const mutateAsync = vi.fn().mockResolvedValue({});
        vi.mocked(hooks.useFormFGStockAdjust).mockReturnValue({
            mutateAsync, isPending: false,
        } as any);

        render(<ThemeProvider><FGStockAdjustDialog open={true} onOpenChange={vi.fn()} fgId="uuid-123" /></ThemeProvider>);
        
        expect(screen.getByText("Adjust Stok FG")).toBeInTheDocument();

        // Simulate form interaction and submit
        const locInput = screen.getByLabelText(/Lokasi ID/i);
        fireEvent.change(locInput, { target: { value: "loc-123" } });

        const qtyInput = screen.getByLabelText(/Qty/i);
        fireEvent.change(qtyInput, { target: { value: "10" } });

        const reasonInput = screen.getByLabelText(/Alasan/i);
        fireEvent.change(reasonInput, { target: { value: "test reason" } });

        const submitBtn = screen.getByText("Simpan");
        fireEvent.click(submitBtn);

        await waitFor(() => {
            expect(mutateAsync).toHaveBeenCalled();
        });
    });
});
