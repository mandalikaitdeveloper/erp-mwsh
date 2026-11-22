/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";

const { previewMock, saveCountsMock } = vi.hoisted(() => ({
    previewMock: vi.fn(),
    saveCountsMock: vi.fn(),
}));

vi.mock("@/features/warehouse/stock-opname/use.stock-opname", () => ({
    useActionStockOpname: () => ({
        previewCounts: { mutateAsync: previewMock, isPending: false },
        saveCounts: { mutateAsync: saveCountsMock, isPending: false },
    }),
}));

import { StockOpnameUploadDialog } from "@/features/warehouse/stock-opname/components/detail/upload-dialog";

beforeEach(() => {
    previewMock.mockReset();
    saveCountsMock.mockReset();
});

afterEach(() => {
    cleanup();
});

describe("StockOpnameUploadDialog", () => {
    it("previews CSV valid and rejected rows, then applies valid rows with Terapkan (AC15, AC16)", async () => {
        const itemId = "11111111-1111-4111-8111-111111111111";
        previewMock.mockResolvedValueOnce({
            valid: [{ item_id: itemId, entity_type: "FG", code: "F1", counted_qty: 12 }],
            valid_count: 1,
            rejected: [{ line: 3, code: "F9", reason: "Kode tidak ditemukan pada opname ini" }],
        });
        saveCountsMock.mockResolvedValueOnce({ slug: "so-202611-00001" });

        const onOpenChange = vi.fn();
        const onApplied = vi.fn();
        const store = createStore();
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        render(
            <JotaiProvider store={store}>
                <QueryClientProvider client={qc}>
                    <StockOpnameUploadDialog
                        slug="so-202611-00001"
                        open
                        onOpenChange={onOpenChange}
                        onApplied={onApplied}
                    />
                </QueryClientProvider>
            </JotaiProvider>,
        );

        const file = new File(["code,name,entity_type,counted_qty\nF1,Prod 1,FG,12\nF9,Unknown,FG,5\n"], "so.csv", {
            type: "text/csv",
        });
        const input = screen.getByLabelText("Pilih file CSV");
        fireEvent.change(input, { target: { files: [file] } });

        await waitFor(() => {
            expect(screen.getByText(/1 baris valid/i)).toBeDefined();
            expect(screen.getByText(/1 baris ditolak/i)).toBeDefined();
            expect(screen.getByText("F9")).toBeDefined();
            expect(screen.getByText("Kode tidak ditemukan pada opname ini")).toBeDefined();
        });

        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

        await waitFor(() => {
            expect(saveCountsMock).toHaveBeenCalledWith({
                slug: "so-202611-00001",
                body: { items: [{ item_id: itemId, entity_type: "FG", counted_qty: 12 }] },
            });
            expect(onApplied).toHaveBeenCalledTimes(1);
            expect(onOpenChange).toHaveBeenCalledWith(false);
        });
    });
});
