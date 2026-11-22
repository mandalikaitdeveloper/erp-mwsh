/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";

const { updateMock } = vi.hoisted(() => ({
    updateMock: vi.fn(),
}));

vi.mock("@/features/warehouse/stock-opname/use.stock-opname", () => ({
    useFormStockOpnameTolerance: () => ({
        update: { mutateAsync: updateMock, isPending: false },
    }),
}));

import { StockOpnameToleranceDialog } from "@/features/warehouse/stock-opname/components/tolerance-dialog";

function renderDialog() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onOpenChange = vi.fn();
    const result = render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={qc}>
                <StockOpnameToleranceDialog
                    open
                    onOpenChange={onOpenChange}
                    warehouseSlug="gfg-sby"
                    warehouseName="Gudang FG SBY"
                    currentTolerancePct={2}
                />
            </QueryClientProvider>
        </JotaiProvider>,
    );
    return { ...result, store, onOpenChange };
}

beforeEach(() => {
    updateMock.mockReset();
});

afterEach(() => {
    cleanup();
});

describe("StockOpnameToleranceDialog error paths (FF06, FQ02)", () => {
    it("maps 422 validation error onto opname_tolerance_pct field and keeps dialog open", async () => {
        updateMock.mockRejectedValueOnce(
            new ApiClientError(422, "Validasi gagal", {
                details: [{ path: "opname_tolerance_pct", message: "Toleransi maksimal 100" }],
            }),
        );

        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(screen.getByText("Toleransi maksimal 100")).toBeDefined();
        });
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    it("shows server error message in alert for non-422 ApiClientError and keeps dialog open", async () => {
        updateMock.mockRejectedValueOnce(
            new ApiClientError(400, "Stock opname hanya untuk gudang STANDARD yang aktif"),
        );

        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(screen.getByRole("alert").textContent).toBe(
                "Stock opname hanya untuk gudang STANDARD yang aktif",
            );
        });
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    it("emits fallback errorAtom toast for non-ApiClientError failures", async () => {
        updateMock.mockRejectedValueOnce(new Error("Network down"));

        const { store, onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(store.get(errorAtom)?.message).toBe("Gagal mengubah toleransi SO");
        });
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });
});
