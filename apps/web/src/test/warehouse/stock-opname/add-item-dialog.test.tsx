/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { ApiClientError } from "@/lib/api";
import type { ResponseStockOpnameItemOptionDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

// jsdom has neither ResizeObserver nor scrollIntoView; the cmdk list of the item picker needs both.
class ResizeObserverMock {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();

const hook = vi.hoisted(() => ({
    options: { data: [] as ResponseStockOpnameItemOptionDTO[] | undefined, isLoading: false, isError: false },
    optionsParams: vi.fn(),
    submit: vi.fn(),
}));
vi.mock("@/features/warehouse/stock-opname/use.stock-opname", () => ({
    useStockOpnameItemOptions: (slug: string, params: unknown) => {
        hook.optionsParams(slug, params);
        return hook.options;
    },
    useActionAddStockOpnameItem: () => ({
        status: "idle", isSaving: false, resending: false, canResend: false, firstSendFailure: null, postReplayRejection: null,
        acknowledge: vi.fn(), checkData: vi.fn(), resend: vi.fn(), submit: hook.submit,
    }),
}));
import { AddItemDialog } from "@/features/warehouse/stock-opname/components/detail/add-item-dialog";

const ITEM_ID = "44444444-4444-4444-8444-444444444444";
const RM: ResponseStockOpnameItemOptionDTO = { id: ITEM_ID, sku: "RM-1", name: "Bahan", item_type: "RM", cutoff_good_qty: null };
const FG: ResponseStockOpnameItemOptionDTO = { id: "55555555-5555-4555-8555-555555555555", sku: "FG-1", name: "Parfum", item_type: "FG", cutoff_good_qty: 12 };

function renderDialog() {
    const onOpenChange = vi.fn();
    render(<JotaiProvider store={createStore()}><AddItemDialog slug="so" open onOpenChange={onOpenChange} /></JotaiProvider>);
    return { onOpenChange };
}
async function pick(label: string) {
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByText(label));
}
const count = (value: string) => fireEvent.change(screen.getByLabelText(/^Hitungan/), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

beforeEach(() => {
    hook.options = { data: [RM, FG], isLoading: false, isError: false };
    hook.submit.mockResolvedValue({ sent: true, response: {} });
});
afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("add item dialog", () => {
    it("hides the system quantity for a blind count and shows it when the option has one", async () => {
        renderDialog();
        expect(screen.getByText("Tambah barang")).toBeTruthy();
        await pick("RM-1 — Bahan (RM)");
        expect(screen.queryByText(/Sistem:/)).toBeNull();
        await pick("FG-1 — Parfum (FG)");
        expect(screen.getByText("Sistem: 12")).toBeTruthy();
    });

    it("requires an item and a count", async () => {
        renderDialog();
        submit();
        expect(await screen.findByText("Pilih barang")).toBeTruthy();
        expect(await screen.findByText("Hitungan wajib diisi")).toBeTruthy();
        expect(hook.submit).not.toHaveBeenCalled();
    });

    it.each([["0,29", 0.29], ["1,15", 1.15], ["2", 2]])("accepts RM count %s", async (raw, qty) => {
        const { onOpenChange } = renderDialog();
        await pick("RM-1 — Bahan (RM)");
        count(raw);
        submit();
        await waitFor(() => expect(hook.submit).toHaveBeenCalledWith({ item_id: ITEM_ID, counted_qty: qty }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    it("refuses an RM count with three decimals", async () => {
        renderDialog();
        await pick("RM-1 — Bahan (RM)");
        count("1,234");
        submit();
        expect(await screen.findByText("Maksimal 2 angka desimal")).toBeTruthy();
        expect(hook.submit).not.toHaveBeenCalled();
    });

    it("refuses a fractional FG count, also after the search no longer lists the chosen item", async () => {
        const view = renderDialog();
        await pick("FG-1 — Parfum (FG)");
        hook.options = { data: [RM], isLoading: false, isError: false };
        view.onOpenChange.mockClear();
        count("1,5");
        submit();
        expect(await screen.findByText("Jumlah FG harus bilangan bulat")).toBeTruthy();
        expect(hook.submit).not.toHaveBeenCalled();
    });

    it("keeps a 409 message in the dialog", async () => {
        hook.submit.mockRejectedValueOnce(new ApiClientError(409, "Barang sudah ada di opname", { code: "STOCK_OPNAME_ITEM_EXISTS", message: "Barang sudah ada di opname" }));
        const { onOpenChange } = renderDialog();
        await pick("RM-1 — Bahan (RM)");
        count("2");
        submit();
        expect(await screen.findByText("Barang sudah ada di opname")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    it("explains an empty list and a failed load", () => {
        hook.options = { data: [], isLoading: false, isError: false };
        const { unmount } = render(<JotaiProvider store={createStore()}><AddItemDialog slug="so" open onOpenChange={vi.fn()} /></JotaiProvider>);
        expect(screen.getByText("Semua barang aktif sudah ada di opname")).toBeTruthy();
        unmount();
        hook.options = { data: undefined, isLoading: false, isError: true };
        render(<JotaiProvider store={createStore()}><AddItemDialog slug="so" open onOpenChange={vi.fn()} /></JotaiProvider>);
        expect(screen.queryByText("Semua barang aktif sudah ada di opname")).toBeNull();
        expect(screen.getByText("Gagal memuat daftar barang. Coba lagi.")).toBeTruthy();
    });

    it("sends one options request per settled search, not one per key", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        try {
            renderDialog();
            fireEvent.click(screen.getByRole("combobox"));
            const search = await screen.findByPlaceholderText("Search...");
            hook.optionsParams.mockClear();
            fireEvent.change(search, { target: { value: "r" } });
            fireEvent.change(search, { target: { value: "rm" } });
            fireEvent.change(search, { target: { value: "rm-" } });
            expect(hook.optionsParams.mock.calls.every(([, params]) => (params as { search: string }).search === "")).toBe(true);
            await act(async () => { await vi.advanceTimersByTimeAsync(400); });
            expect(hook.optionsParams).toHaveBeenLastCalledWith("so", { search: "rm-" });
        } finally {
            vi.useRealTimers();
        }
    });
});
