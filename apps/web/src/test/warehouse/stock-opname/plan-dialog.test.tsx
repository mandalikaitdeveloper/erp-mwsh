/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import type { ResponseStockOpnameDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

const navigateMock = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => navigateMock,
    };
});

const { createMock, updateMock, pjOptionsSpy, warehouseSpy } = vi.hoisted(() => ({
    createMock: vi.fn(),
    updateMock: vi.fn(),
    pjOptionsSpy: vi.fn(),
    warehouseSpy: vi.fn(),
}));

vi.mock("@/features/warehouse/stock-opname/use.stock-opname", () => ({
    useFormStockOpname: () => ({
        create: { mutateAsync: createMock, isPending: false },
        update: { mutateAsync: updateMock, isPending: false },
        idempotencyKey: "11111111-1111-4111-8111-111111111111",
        resetIdempotencyKey: vi.fn(),
    }),
    useStockOpnamePjOptions: (warehouseSlug: string, search?: string) => {
        pjOptionsSpy(warehouseSlug, search);
        return {
            data: [
                { id: "acc-1", name: "Budi Santoso", email: "budi@erp.local" },
                { id: "acc-2", name: "Siti Aminah", email: "siti@erp.local" },
            ],
            isLoading: false,
        };
    },
}));

vi.mock("@/features/warehouse/use.warehouse", () => ({
    useWarehouse: (params?: unknown) => {
        warehouseSpy(params);
        return {
            warehouses: {
                items: [
                    {
                        slug: "gfg-sby",
                        name: "Gudang FG SBY",
                        type: ["FINISH_GOODS"],
                        stock_role: "STANDARD",
                        opname_tolerance_pct: 2,
                    },
                ],
                total: 1,
                page: 1,
                take: 100,
            },
            isLoading: false,
        };
    },
}));

import { StockOpnamePlanDialog } from "@/features/warehouse/stock-opname/components/plan-dialog";

const EXISTING_OPNAME: ResponseStockOpnameDTO = {
    slug: "so-202611-00001",
    document_number: "SO-202611-00001",
    status: "PLANNED",
    warehouse: { slug: "gfg-sby", name: "Gudang FG SBY", type: ["FINISH_GOODS"] },
    scheduled_on: "2026-11-28",
    stock_period: "2026-11",
    count_month: null,
    count_round: 1,
    tolerance_pct: 2,
    pj: { id: "acc-1", name: "Budi Santoso" },
    created_by: "admin@erp.local",
    started_at: null,
    finished_at: null,
    posted_at: null,
    cancelled_at: null,
    cancel_reason: null,
    updated_at: new Date("2026-11-22T10:00:00Z"),
    summary: { item_count: 0, counted_count: 0, outside_count: null, accuracy_pct: null },
    decisions: [],
};

function renderDialog(opname?: ResponseStockOpnameDTO | null, open = true) {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onOpenChange = vi.fn();
    const result = render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={qc}>
                <StockOpnamePlanDialog open={open} onOpenChange={onOpenChange} opname={opname ?? null} />
            </QueryClientProvider>
        </JotaiProvider>,
    );
    return { ...result, store, onOpenChange };
}

beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-11-28T09:00:00+07:00"));
    createMock.mockReset();
    updateMock.mockReset();
    navigateMock.mockReset();
    pjOptionsSpy.mockReset();
    warehouseSpy.mockReset();
});

afterEach(() => {
    vi.useRealTimers();
    cleanup();
});

describe("StockOpnamePlanDialog", () => {
    it("maps 422 details onto the PJ and stock_period fields (AC3, AC4, FF06)", async () => {
        updateMock.mockRejectedValueOnce(
            new ApiClientError(422, "Validasi gagal", {
                details: [
                    { path: "pj_account_id", message: "Akun tidak memiliki izin hitung untuk gudang ini" },
                    { path: "stock_period", message: "Periode stok harus bulan jadwal atau bulan berikutnya" },
                ],
            }),
        );

        renderDialog(EXISTING_OPNAME);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(screen.getByText("Akun tidak memiliki izin hitung untuk gudang ini")).toBeDefined();
            expect(screen.getByText("Periode stok harus bulan jadwal atau bulan berikutnya")).toBeDefined();
        });
    });

    it("surfaces 409 conflict error via errorAtom toast", async () => {
        updateMock.mockRejectedValueOnce(new ApiClientError(409, "Plan sudah dimulai dan tidak dapat diubah"));

        const { store } = renderDialog(EXISTING_OPNAME);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(store.get(errorAtom)?.message).toBe("Plan sudah dimulai dan tidak dapat diubah");
        });
    });

    it("disables warehouse selector and displays copied tolerance in edit mode (AC5)", () => {
        renderDialog({ ...EXISTING_OPNAME, tolerance_pct: 3.5 });
        const warehouseTrigger = screen.getByRole("combobox", { name: /gudang/i });
        expect((warehouseTrigger as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText(/3,5\s*%/)).toBeDefined();
    });

    it("gates pj-options and warehouse queries when dialog is closed (FS01, FD10)", () => {
        renderDialog(EXISTING_OPNAME, false);
        expect(pjOptionsSpy).toHaveBeenCalledWith("", undefined);
        expect(warehouseSpy).toHaveBeenCalledWith(undefined);
    });
});
