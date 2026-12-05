/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OutletReturnNewScreen } from "@/features/warehouse/item-stock/outlet-return/components/outlet-return-new-screen";
import { outletReturnDocument } from "./outlet-return-fixtures";

const hooks = vi.hoisted(() => ({ action: vi.fn(), outlets: vi.fn(), upload: vi.fn(), navigate: vi.fn(), items: vi.fn() }));
const blocker = vi.hoisted(() => ({
    options: null as null | { shouldBlockFn: () => boolean; enableBeforeUnload?: () => boolean; withResolver?: boolean },
    state: { status: "idle" as "idle" | "blocked", proceed: vi.fn(), reset: vi.fn() },
}));
vi.mock("@/features/warehouse/item-stock/outlet-return/use.outlet-return", () => ({
    useActionOutletReturnFG: hooks.action,
    useOutletReturnOutletOptions: hooks.outlets,
    useActionUploadOutletReturnAttachment: hooks.upload,
}));
vi.mock("@/features/warehouse/item-stock/stock/use.stock", () => ({
    useItemStockLocations: () => ({ data: { locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }] }, isLoading: false, isError: false }),
    useItemStockList: hooks.items,
}));
vi.mock("@tanstack/react-router", async (original) => ({
    ...(await original<object>()),
    Link: (await import("../card/link-mock")).MockLink,
    useNavigate: () => hooks.navigate,
    useBlocker: (options: NonNullable<typeof blocker.options>) => { blocker.options = options; return blocker.state; },
}));

const idle = { status: "idle" as const, isSaving: false, resending: false, attempt: null, canResend: false, submit: vi.fn(), resend: vi.fn(), acknowledge: vi.fn(), firstSendFailure: null, postReplayRejection: null, error: null, discard: vi.fn() };
const stockItem = { item_id: "item-1", sku: "GOR-30", name: "GORGEOUS 30ML", balances: [], good_qty: 0, hold_qty: 0, reject_qty: 0, total_qty: 0 };
const shouldBlock = () => blocker.options?.shouldBlockFn() ?? false;

beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-05T05:00:00Z"));
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
    blocker.options = null;
    blocker.state.status = "idle";
    hooks.action.mockReturnValue({ ...idle });
    hooks.outlets.mockReturnValue({ data: [{ slug: "out-bdg", code: "OUT-BDG", name: "Outlet Bandung" }], isLoading: false, isError: false });
    hooks.upload.mockReturnValue({ submit: vi.fn().mockResolvedValue({ sent: true }) });
    hooks.items.mockReturnValue({ data: { items: [stockItem] }, isLoading: false, isError: false });
});
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

const mount = () => render(<Provider store={createStore()}><OutletReturnNewScreen /></Provider>);

describe("OutletReturnNewScreen leave guard (FS10, FS12)", () => {
    it("registers a resolver blocker with a before-unload guard and lets a clean page leave", () => {
        mount();
        expect(blocker.options?.withResolver).toBe(true);
        expect(shouldBlock()).toBe(false);
        expect(blocker.options?.enableBeforeUnload?.()).toBe(false);
    });

    it("blocks a leave once the user typed input, with the discard dialog", async () => {
        blocker.state.status = "blocked";
        mount();
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Barang kembali" } });
        await waitFor(() => expect(shouldBlock()).toBe(true));
        expect(blocker.options?.enableBeforeUnload?.()).toBe(true);
        expect(screen.getByText("Buang perubahan?")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Buang" }));
        expect(blocker.state.proceed).toHaveBeenCalledOnce();
    });

    it("keeps the page when the user cancels the discard dialog", async () => {
        blocker.state.status = "blocked";
        mount();
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Barang kembali" } });
        await waitFor(() => expect(shouldBlock()).toBe(true));
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(blocker.state.reset).toHaveBeenCalledOnce();
        expect(blocker.state.proceed).not.toHaveBeenCalled();
    });

    it("blocks a leave while the outcome is uncertain, even with a clean form, and warns about the status", () => {
        blocker.state.status = "blocked";
        hooks.action.mockReturnValue({ ...idle, status: "uncertain", canResend: true, attempt: { payload: {} }, error: null });
        mount();
        expect(shouldBlock()).toBe(true);
        expect(screen.getByText("Tutup tanpa memastikan status?")).toBeTruthy();
        expect(screen.queryByText("Buang perubahan?")).toBeNull();
    });

    it("blocks a leave while a send is in flight", () => {
        hooks.action.mockReturnValue({ ...idle, isSaving: true });
        mount();
        expect(shouldBlock()).toBe(true);
    });

    it("does not block its own navigation to the posted document", async () => {
        const submit = vi.fn().mockResolvedValue({ sent: true, response: { document: outletReturnDocument(), replayed: false } });
        hooks.action.mockReturnValue({ ...idle, submit });
        let blockedAtNavigate: boolean | null = null;
        hooks.navigate.mockImplementation(() => { blockedAtNavigate = shouldBlock(); });
        mount();
        fireEvent.click(screen.getByRole("combobox", { name: /^Gudang/ }));
        fireEvent.click(await screen.findByRole("option", { name: "Gudang FG Surabaya" }));
        fireEvent.click(screen.getByRole("combobox", { name: /^Outlet/ }));
        fireEvent.click(await screen.findByRole("option", { name: /Outlet Bandung/ }));
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Barang kembali" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
        fireEvent.click(await screen.findByRole("option", { name: /GOR-30/ }));
        fireEvent.change(screen.getByLabelText("Jumlah GOR-30"), { target: { value: "2" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("button", { name: "Terima Retur" }));
        await waitFor(() => expect(hooks.navigate).toHaveBeenCalledOnce());
        expect(blockedAtNavigate).toBe(false);
    });
});
