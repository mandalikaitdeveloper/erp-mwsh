/** @vitest-environment jsdom */
import { useRef, useState } from "react";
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
    useFormStockOpname: () => {
        const [idempotencyKey, setIdempotencyKey] = useState("11111111-1111-4111-8111-111111111111");
        const keyRef = useRef(idempotencyKey);
        const lastPayloadRef = useRef<string | null>(null);
        return {
            create: {
                mutateAsync: async (body: Record<string, unknown>) => {
                    const { idempotency_key: explicitKey, ...rest } = body;
                    const serialized = JSON.stringify(rest);
                    let activeKey = (typeof explicitKey === "string" && explicitKey) || keyRef.current;
                    if (lastPayloadRef.current !== null && lastPayloadRef.current !== serialized) {
                        activeKey = "22222222-2222-4222-8222-222222222222";
                        keyRef.current = activeKey;
                        setIdempotencyKey(activeKey);
                    }
                    lastPayloadRef.current = serialized;
                    return createMock({ ...rest, idempotency_key: activeKey });
                },
                isPending: false,
            },
            update: { mutateAsync: updateMock, isPending: false },
            idempotencyKey,
            resetIdempotencyKey: vi.fn(),
        };
    },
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

function renderDialog(
    opname?: ResponseStockOpnameDTO | null,
    open = true,
    fixedWarehouse: { slug: string; name: string } | null = null,
) {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onOpenChange = vi.fn();
    const result = render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={qc}>
                <StockOpnamePlanDialog
                    open={open}
                    onOpenChange={onOpenChange}
                    opname={opname ?? null}
                    fixedWarehouse={fixedWarehouse}
                />
            </QueryClientProvider>
        </JotaiProvider>,
    );
    return { ...result, store, onOpenChange };
}

beforeEach(() => {
    if (typeof globalThis.ResizeObserver === "undefined") {
        globalThis.ResizeObserver = class {
            observe() {}
            unobserve() {}
            disconnect() {}
        };
    }
    if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
        Element.prototype.scrollIntoView = () => {};
    }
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

    it("fixes the Gudang to the Warehouse of the Detail page and sends it without a choice (N9, AC29)", async () => {
        createMock.mockResolvedValueOnce({ slug: "so-202611-00002" });
        renderDialog(null, true, { slug: "gfg-sby", name: "Gudang FG SBY" });

        const warehouse = screen.getByRole("combobox", { name: /gudang/i }) as HTMLButtonElement;
        expect(warehouse.disabled).toBe(true);
        expect(warehouse.textContent).toContain("Gudang FG SBY");

        fireEvent.click(screen.getByRole("combobox", { name: /pj so/i }));
        fireEvent.click(await screen.findByText("Budi Santoso"));
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ warehouse_slug: "gfg-sby", pj_account_id: "acc-1" }));
        });
    });

    it("keeps the Gudang choice open when no Warehouse is fixed (N9, existing callers)", () => {
        renderDialog(null, true);
        const warehouse = screen.getByRole("combobox", { name: /gudang/i }) as HTMLButtonElement;
        expect(warehouse.disabled).toBe(false);
    });

    it("gates pj-options and warehouse queries when dialog is closed (FS01, FD10)", () => {
        renderDialog(EXISTING_OPNAME, false);
        expect(pjOptionsSpy).toHaveBeenCalledWith("", undefined);
        expect(warehouseSpy).toHaveBeenCalledWith(undefined);
    });

    it("preserves other field values and server error while rotating idempotency key on retry after field edit (FS10, FT05)", async () => {
        createMock
            .mockImplementationOnce(
                () =>
                    new Promise((_, reject) => {
                        setTimeout(() => reject(new ApiClientError(500, "Gagal sementara")), 10);
                    }),
            )
            .mockImplementationOnce(
                () =>
                    new Promise((_, reject) => {
                        setTimeout(() => reject(new ApiClientError(500, "Masih gagal")), 10);
                    }),
            );

        renderDialog(null, true);

        // Select Gudang
        fireEvent.click(screen.getByRole("combobox", { name: /gudang/i }));
        fireEvent.click(await screen.findByText("Gudang FG SBY"));

        // Select PJ SO
        fireEvent.click(screen.getByRole("combobox", { name: /pj so/i }));
        fireEvent.click(await screen.findByText("Budi Santoso"));

        // Pick next month stock period
        fireEvent.click(screen.getByRole("radio", { name: /bulan berikutnya/i }));

        // First submit fails
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => {
            expect(createMock).toHaveBeenCalledTimes(1);
            expect(screen.getByText("Gagal sementara")).toBeDefined();
        });
        expect(createMock).toHaveBeenNthCalledWith(1, {
            warehouse_slug: "gfg-sby",
            scheduled_on: "2026-11-28",
            stock_period: "2026-12",
            pj_account_id: "acc-1",
            idempotency_key: "11111111-1111-4111-8111-111111111111",
        });

        // Edit one field (stock_period) and resubmit
        fireEvent.click(screen.getByRole("radio", { name: /bulan hitung/i }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(createMock).toHaveBeenCalledTimes(2);
            expect(screen.getByText("Masih gagal")).toBeDefined();
        });

        // New key sent and other field values preserved without reset
        expect(createMock).toHaveBeenNthCalledWith(2, {
            warehouse_slug: "gfg-sby",
            scheduled_on: "2026-11-28",
            stock_period: "2026-11",
            pj_account_id: "acc-1",
            idempotency_key: "22222222-2222-4222-8222-222222222222",
        });
        expect(screen.getByRole("combobox", { name: /gudang/i }).textContent).toContain("Gudang FG SBY");
        expect(screen.getByRole("combobox", { name: /pj so/i }).textContent).toContain("Budi Santoso");
    });

    it("maps 422 STOCK_OPNAME_PJ_INVALID onto pj_account_id on plan create submit (FF06)", async () => {
        createMock.mockRejectedValueOnce(
            new ApiClientError(422, "PJ harus akun aktif dengan izin kelola Stock Opname", {
                code: "STOCK_OPNAME_PJ_INVALID",
            }),
        );

        const { onOpenChange } = renderDialog(null, true);
        fireEvent.click(screen.getByRole("combobox", { name: /gudang/i }));
        fireEvent.click(await screen.findByText("Gudang FG SBY"));
        fireEvent.click(screen.getByRole("combobox", { name: /pj so/i }));
        fireEvent.click(await screen.findByText("Budi Santoso"));
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(screen.getByText("PJ harus akun aktif dengan izin kelola Stock Opname")).toBeDefined();
        });
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    it("shows server error message in alert when plan edit fails with non-409/422 ApiClientError (FF06)", async () => {
        updateMock.mockRejectedValueOnce(new ApiClientError(500, "Server sedang sibuk"));

        const { onOpenChange } = renderDialog(EXISTING_OPNAME);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(screen.getByRole("alert").textContent).toBe("Server sedang sibuk");
        });
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });
});
