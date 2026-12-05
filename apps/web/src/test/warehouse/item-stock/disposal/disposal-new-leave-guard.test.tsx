/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DisposalNewScreen } from "@/features/warehouse/item-stock/disposal/components/disposal-new-screen";
import { disposalDocument } from "./disposal-fixtures";

const hooks = vi.hoisted(() => ({ action: vi.fn(), options: vi.fn(), navigate: vi.fn() }));
const blocker = vi.hoisted(() => ({
    options: null as null | { shouldBlockFn: () => boolean; enableBeforeUnload?: () => boolean; withResolver?: boolean },
    state: { status: "idle" as "idle" | "blocked", proceed: vi.fn(), reset: vi.fn() },
}));
vi.mock("@/features/warehouse/item-stock/disposal/use.disposal", () => ({ useActionDisposalFG: hooks.action, useDisposalItemOptions: hooks.options }));
vi.mock("@/features/warehouse/item-stock/stock/use.stock", () => ({
    useItemStockLocations: () => ({ data: { locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }] }, isLoading: false, isError: false }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
    ...(await original<object>()),
    Link: (await import("../card/link-mock")).MockLink,
    useNavigate: () => hooks.navigate,
    useBlocker: (options: NonNullable<typeof blocker.options>) => { blocker.options = options; return blocker.state; },
}));

const idle = { status: "idle" as const, isSaving: false, resending: false, attempt: null, canResend: false, submit: vi.fn(), resend: vi.fn(), acknowledge: vi.fn(), firstSendFailure: null, postReplayRejection: null, error: null, discard: vi.fn() };
const shouldBlock = () => blocker.options?.shouldBlockFn() ?? false;

beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-05T05:00:00Z"));
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
    blocker.options = null;
    blocker.state.status = "idle";
    hooks.action.mockReturnValue({ ...idle });
    hooks.options.mockReturnValue({ data: [], isLoading: false, isError: false });
});
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

const mount = () => render(<Provider store={createStore()}><DisposalNewScreen /></Provider>);

describe("DisposalNewScreen leave guard (FS10, FS12)", () => {
    it("registers a resolver blocker with a before-unload guard and lets a clean page leave", () => {
        mount();
        expect(blocker.options?.withResolver).toBe(true);
        expect(shouldBlock()).toBe(false);
        expect(blocker.options?.enableBeforeUnload?.()).toBe(false);
    });

    it("blocks a leave once the user typed input, with the discard dialog", async () => {
        blocker.state.status = "blocked";
        mount();
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        await waitFor(() => expect(shouldBlock()).toBe(true));
        expect(blocker.options?.enableBeforeUnload?.()).toBe(true);
        expect(screen.getByText("Buang perubahan?")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Buang" }));
        expect(blocker.state.proceed).toHaveBeenCalledOnce();
    });

    it("keeps the page when the user cancels the discard dialog", async () => {
        blocker.state.status = "blocked";
        mount();
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        await waitFor(() => expect(shouldBlock()).toBe(true));
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(blocker.state.reset).toHaveBeenCalledOnce();
        expect(blocker.state.proceed).not.toHaveBeenCalled();
    });

    it("blocks a leave while the outcome is uncertain, even with a clean form, and warns about the status", () => {
        blocker.state.status = "blocked";
        hooks.action.mockReturnValue({ ...idle, status: "uncertain", canResend: true, error: null });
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

    it("does not block its own navigation to the saved document", async () => {
        const submit = vi.fn().mockResolvedValue({ sent: true, response: { document: disposalDocument(), replayed: false } });
        hooks.action.mockReturnValue({ ...idle, submit });
        let blockedAtNavigate: boolean | null = null;
        hooks.navigate.mockImplementation(() => { blockedAtNavigate = shouldBlock(); });
        mount();
        fireEvent.click(screen.getByRole("combobox", { name: /^Gudang/ }));
        fireEvent.click(await screen.findByRole("option", { name: "Gudang FG Surabaya" }));
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        hooks.options.mockReturnValue({ data: [{ item_id: "item-1", sku: "GOR-30", name: "GORGEOUS 30ML", reject_qty: 5, reject_reserved_qty: 0, reject_available_qty: 5 }], isLoading: false, isError: false });
        fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
        fireEvent.click(await screen.findByRole("option", { name: /GOR-30/ }));
        fireEvent.change(screen.getByLabelText("Jumlah GOR-30"), { target: { value: "4" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(hooks.navigate).toHaveBeenCalledOnce());
        expect(blockedAtNavigate).toBe(false);
    });
});
