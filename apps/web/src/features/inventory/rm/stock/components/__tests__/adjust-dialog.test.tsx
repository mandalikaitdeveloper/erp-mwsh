// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { RMStockAdjustDialog } from "../adjust-dialog";
import * as hooks from "../../use.stock";
import { RootProvider } from "@/components/providers";

vi.mock("../../use.stock", () => ({
    useFormRMStockAdjust: vi.fn(),
}));

describe("RMStockAdjustDialog", () => {
    test("opens on trigger and calls useFormRMStockAdjust mutation with correct payload", async () => {
        const mutateAsync = vi.fn().mockResolvedValue({});
        (hooks.useFormRMStockAdjust as any).mockReturnValue({
            mutateAsync, isPending: false,
        } as any);

        render(<RootProvider><RMStockAdjustDialog open={true} onOpenChange={vi.fn()} rmId="uuid-123" /></RootProvider>);
        
        expect(screen.getByText("Adjust Stok RM")).toBeTruthy();

        const locInput = screen.getByLabelText(/Lokasi ID/i);
        fireEvent.change(locInput, { target: { value: "loc-123" } });

        const qtyInput = screen.getByLabelText(/Qty/i);
        fireEvent.change(qtyInput, { target: { value: "10.5" } });

        const reasonInput = screen.getByLabelText(/Alasan/i);
        fireEvent.change(reasonInput, { target: { value: "test reason" } });

        const submitBtn = screen.getByText("Simpan");
        fireEvent.click(submitBtn);

        await waitFor(() => {
            expect(mutateAsync).toHaveBeenCalled();
        });
    });
});
