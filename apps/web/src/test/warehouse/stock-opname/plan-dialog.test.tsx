/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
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

// `qcItems` is what the lookup of the QC_INCOMING role answers (AC63: the picker adds "Gudang QC").
const { createMock, updateMock, picOptionsSpy, warehouseSpy, roleState } = vi.hoisted(() => ({
    roleState: { qcItems: [] as unknown[], qcError: false, refetch: vi.fn() },
    createMock: vi.fn(),
    updateMock: vi.fn(),
    picOptionsSpy: vi.fn(),
    warehouseSpy: vi.fn(),
}));

// The service is the seam: the real create and edit hooks (FS12 outcome layer) run against it.
vi.mock("@/features/warehouse/stock-opname/stock-opname.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/warehouse/stock-opname/stock-opname.service")>()),
    create: createMock,
    update: updateMock,
}));

vi.mock("@/features/warehouse/stock-opname/use.stock-opname", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/warehouse/stock-opname/use.stock-opname")>()),
    useStockOpnamePicOptions: (warehouseSlug: string, search?: string) => {
        picOptionsSpy(warehouseSlug, search);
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
        if ((params as { stock_role?: string } | undefined)?.stock_role === "QC_INCOMING") {
            return {
                warehouses: roleState.qcError ? undefined : { items: roleState.qcItems, total: roleState.qcItems.length, page: 1, take: 100 },
                isLoading: false,
                isError: roleState.qcError,
                refetch: roleState.refetch,
            };
        }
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
    pic: { id: "acc-1", name: "Budi Santoso" },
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
    const tree = (isOpen: boolean) => (
        <JotaiProvider store={store}>
            <QueryClientProvider client={qc}>
                <StockOpnamePlanDialog
                    open={isOpen}
                    onOpenChange={onOpenChange}
                    opname={opname ?? null}
                    fixedWarehouse={fixedWarehouse}
                />
            </QueryClientProvider>
        </JotaiProvider>
    );
    const result = render(tree(open));
    return { ...result, store, onOpenChange, setOpen: (isOpen: boolean) => result.rerender(tree(isOpen)) };
}

const lost = () => new ApiOutcomeUnknownError("network", new Error("lost"));
const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";

async function fillCreate() {
    fireEvent.click(screen.getByRole("combobox", { name: /gudang/i }));
    fireEvent.click(await screen.findByText("Gudang FG SBY"));
    fireEvent.click(screen.getByRole("combobox", { name: /pj so/i }));
    fireEvent.click(await screen.findByText("Budi Santoso"));
}
const isDisabled = (name: RegExp) => (screen.getByRole("combobox", { name }) as HTMLButtonElement).disabled;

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
    picOptionsSpy.mockReset();
    warehouseSpy.mockReset();
    roleState.qcItems = [];
    roleState.qcError = false;
    roleState.refetch.mockReset();
});

afterEach(() => {
    vi.useRealTimers();
    cleanup();
});

describe("StockOpnamePlanDialog", () => {
    it("does not show a stock period in create or edit", () => {
        const { unmount } = renderDialog(null, true);
        expect(screen.queryByText("Periode stok")).toBeNull();
        unmount();
        renderDialog(EXISTING_OPNAME);
        expect(screen.queryByText("Periode stok")).toBeNull();
    });
    it("maps 422 details onto the PJ field (FF06)", async () => {
        updateMock.mockRejectedValueOnce(
            new ApiClientError(422, "Validasi gagal", {
                details: [
                    { path: "pic_account_id", message: "Akun tidak memiliki izin hitung untuk gudang ini" },
                ],
            }),
        );

        renderDialog(EXISTING_OPNAME);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(screen.getByText("Akun tidak memiliki izin hitung untuk gudang ini")).toBeDefined();
        });
    });

    it("surfaces 409 conflict error via errorAtom toast", async () => {
        updateMock.mockRejectedValueOnce(
            new ApiClientError(409, "Plan sudah dimulai dan tidak dapat diubah", {
                code: "STOCK_OPNAME_STATUS_CONFLICT",
                message: "Plan sudah dimulai dan tidak dapat diubah",
            }),
        );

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
            expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ warehouse_slug: "gfg-sby", pic_account_id: "acc-1" }), expect.any(Function));
        });
    });

    it("keeps the Gudang choice open when no Warehouse is fixed (N9, existing callers)", () => {
        renderDialog(null, true);
        const warehouse = screen.getByRole("combobox", { name: /gudang/i }) as HTMLButtonElement;
        expect(warehouse.disabled).toBe(false);
    });

    it("gates pic-options and warehouse queries when dialog is closed (FS01, FD10)", () => {
        renderDialog(EXISTING_OPNAME, false);
        expect(picOptionsSpy).toHaveBeenCalledWith("", undefined);
        expect(warehouseSpy).toHaveBeenCalledWith(undefined);
        expect(warehouseSpy.mock.calls.every(([params]) => params === undefined)).toBe(true);
    });

    it("lists the STANDARD Warehouses and Gudang QC in the picker (AC63, BR49)", async () => {
        roleState.qcItems = [
            { slug: "gudang-qc", name: "Gudang QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", opname_tolerance_pct: 2 },
        ];
        renderDialog(null, true);
        fireEvent.click(screen.getByRole("combobox", { name: /gudang/i }));
        expect(await screen.findByText("Gudang FG SBY")).toBeTruthy();
        expect(await screen.findByText("Gudang QC")).toBeTruthy();
        expect(warehouseSpy.mock.calls.map(([params]) => (params as { stock_role?: string }).stock_role).sort()).toEqual(
            expect.arrayContaining(["QC_INCOMING", "STANDARD"]),
        );
    });

    it("shows the load error with a retry and blocks Simpan when the QC lookup failed (FD10)", async () => {
        roleState.qcError = true;
        renderDialog(null, true);
        expect(screen.getByText("Daftar gudang gagal dimuat. Gudang QC mungkin tidak tampil. Coba lagi.")).toBeTruthy();
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(roleState.refetch).toHaveBeenCalledTimes(1);
    });

    it("shows no lookup error and keeps Simpan enabled when both lookups succeed", () => {
        renderDialog(null, true);
        expect(screen.queryByText(/Daftar gudang gagal dimuat/)).toBeNull();
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(false);
    });

    it("lists no Gudang QC when the lookup holds none", async () => {
        renderDialog(null, true);
        fireEvent.click(screen.getByRole("combobox", { name: /gudang/i }));
        expect(await screen.findByText("Gudang FG SBY")).toBeTruthy();
        expect(screen.queryByText("Gudang QC")).toBeNull();
    });

    it("freezes the create form after an uncertain answer and resends the same key and payload (FS10, FS12, F2)", async () => {
        createMock.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ slug: "so-202611-00002" });
        const { onOpenChange } = renderDialog(null, true);
        await fillCreate();

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeDefined();
        expect(createMock).toHaveBeenCalledTimes(1);

        // The fields are read-only and the submit button gave way to "Kirim Ulang": no changed payload can leave.
        expect(isDisabled(/gudang/i)).toBe(true);
        expect(isDisabled(/pj so/i)).toBe(true);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(createMock).toHaveBeenCalledTimes(2));
        const [first, second] = createMock.mock.calls;
        expect(first?.[0]).toEqual({
            warehouse_slug: "gfg-sby",
            scheduled_on: "2026-11-28",
            pic_account_id: "acc-1",
            idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
        });
        expect(second?.[0]).toEqual(first?.[0]);
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/warehouse/stock-opname/$slug", params: { slug: "so-202611-00002" } });
    });

    it("keeps the uncertain create attempt when the dialog closes and opens again (FS12, DS-M07)", async () => {
        createMock.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ slug: "so-202611-00002" });
        const { onOpenChange, setOpen } = renderDialog(null, true);
        await fillCreate();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await screen.findByText(UNCERTAIN_TITLE);

        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(onOpenChange).toHaveBeenCalledWith(false);

        setOpen(false);
        await waitFor(() => expect(screen.queryByText(UNCERTAIN_TITLE)).toBeNull());
        setOpen(true);

        // The reopened dialog shows the held payload read-only; only a resend may send it.
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeDefined();
        expect(screen.getByRole("combobox", { name: /gudang/i }).textContent).toContain("Gudang FG SBY");
        expect(screen.getByRole("combobox", { name: /pj so/i }).textContent).toContain("Budi Santoso");
        expect(isDisabled(/pj so/i)).toBe(true);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(createMock).toHaveBeenCalledTimes(2));
        expect(createMock.mock.calls[1]?.[0]).toEqual(createMock.mock.calls[0]?.[0]);
    });

    it("sends a changed create payload with a new key after a 4xx answer released the first key (FS10, F2)", async () => {
        createMock
            .mockRejectedValueOnce(new ApiClientError(422, "PJ tidak valid", { code: "STOCK_OPNAME_PIC_INVALID", message: "PJ tidak valid" }))
            .mockResolvedValueOnce({ slug: "so-202611-00002" });
        renderDialog(null, true);
        await fillCreate();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("PJ tidak valid")).toBeDefined();
        expect(screen.queryByText(UNCERTAIN_TITLE)).toBeNull();
        expect(isDisabled(/pj so/i)).toBe(false);

        fireEvent.click(screen.getByRole("combobox", { name: /pj so/i }));
        fireEvent.click(await screen.findByText("Siti Aminah"));
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(createMock).toHaveBeenCalledTimes(2));
        expect(createMock.mock.calls[1]?.[0]).toEqual(expect.objectContaining({ pic_account_id: "acc-2" }));
        expect(createMock.mock.calls[1]?.[0].idempotency_key).not.toBe(createMock.mock.calls[0]?.[0].idempotency_key);
    });

    it("maps a listed post-replay code of a create resend onto the PJ field and unlocks the form (FS12)", async () => {
        createMock
            .mockRejectedValueOnce(lost())
            .mockRejectedValueOnce(new ApiClientError(422, "PJ tidak valid", { code: "STOCK_OPNAME_PIC_INVALID", message: "PJ tidak valid" }));
        renderDialog(null, true);
        await fillCreate();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));

        expect(await screen.findByText("PJ tidak valid")).toBeDefined();
        await waitFor(() => expect(screen.getByRole("button", { name: "Simpan" })).toBeDefined());
        expect(screen.queryByText(UNCERTAIN_TITLE)).toBeNull();
        expect(isDisabled(/pj so/i)).toBe(false);
    });

    it("freezes the edit form after an uncertain answer and resends the same payload (FS12, F2)", async () => {
        updateMock.mockRejectedValueOnce(lost()).mockResolvedValueOnce(EXISTING_OPNAME);
        const { onOpenChange, setOpen } = renderDialog(EXISTING_OPNAME);
        fireEvent.click(screen.getByRole("combobox", { name: /pj so/i }));
        fireEvent.click(await screen.findByText("Siti Aminah"));
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeDefined();
        expect(isDisabled(/pj so/i)).toBe(true);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();

        // Close and open again: the held edit stays and shows its payload.
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tutup" }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
        setOpen(false);
        setOpen(true);
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeDefined();
        expect(screen.getByRole("combobox", { name: /pj so/i }).textContent).toContain("Siti Aminah");

        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(2));
        for (const call of updateMock.mock.calls) {
            expect(call[0]).toBe("so-202611-00001");
            expect(call[1]).toEqual({ scheduled_on: "2026-11-28", pic_account_id: "acc-2" });
        }
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledTimes(2));
    });

    it("maps 422 STOCK_OPNAME_PIC_INVALID onto pic_account_id on plan create submit (FF06)", async () => {
        createMock.mockRejectedValueOnce(
            new ApiClientError(422, "PJ harus akun aktif dengan izin kelola Stock Opname", {
                code: "STOCK_OPNAME_PIC_INVALID",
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

    it("shows server error message in alert when plan edit fails with a confirmed non-409/422 ApiClientError (FF06)", async () => {
        updateMock.mockRejectedValueOnce(new ApiClientError(400, "Permintaan ditolak", { message: "Permintaan ditolak" }));

        const { onOpenChange } = renderDialog(EXISTING_OPNAME);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(screen.getByRole("alert").textContent).toBe("Permintaan ditolak");
        });
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        expect(screen.queryByText(UNCERTAIN_TITLE)).toBeNull();
    });

    it("treats a 5xx answer without a domain code as uncertain, not as a failure (FS12)", async () => {
        updateMock.mockRejectedValueOnce(new ApiClientError(500, "Server sedang sibuk"));

        renderDialog(EXISTING_OPNAME);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeDefined();
        expect(screen.queryByText("Server sedang sibuk")).toBeNull();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    });
});
