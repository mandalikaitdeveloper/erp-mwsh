/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { DisposalNewScreen } from "@/features/warehouse/item-stock/disposal/components/disposal-new-screen";
import { disposalDocument } from "./disposal-fixtures";

const hooks = vi.hoisted(() => ({ action: vi.fn(), options: vi.fn(), navigate: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/disposal/use.disposal", () => ({ useActionDisposalFG: hooks.action, useDisposalItemOptions: hooks.options }));
vi.mock("@/features/warehouse/item-stock/stock/use.stock", () => ({
    useItemStockLocations: () => ({ data: { locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }, { slug: "gfg-jkt", name: "Gudang FG Jakarta" }] }, isLoading: false, isError: false }),
}));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink, useNavigate: () => hooks.navigate, useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }) }));

const option = (item_id: string, sku: string, name: string, available: number) => ({ item_id, sku, name, reject_qty: available, reject_reserved_qty: 0, reject_available_qty: available });
const idle = { status: "idle" as const, isSaving: false, resending: false, attempt: null, canResend: false, submit: vi.fn(), resend: vi.fn(), acknowledge: vi.fn(), firstSendFailure: null, postReplayRejection: null, error: null, discard: vi.fn() };
const optionsOf: Record<string, ReturnType<typeof option>[]> = {
    "gfg-sby": [option("item-1", "GOR-30", "GORGEOUS 30ML", 5), option("item-2", "GOR-50", "GORGEOUS 50ML", 0)],
    "gfg-jkt": [],
};

function mount(store = createStore()) {
    return { store, ...render(<Provider store={store}><DisposalNewScreen /></Provider>) };
}
async function pickLocation(label: string) {
    fireEvent.click(screen.getByRole("combobox", { name: /^Gudang/ }));
    fireEvent.click(await screen.findByRole("option", { name: label }));
}
async function addItem(label: RegExp) {
    fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
    fireEvent.click(await screen.findByRole("option", { name: label }));
}

beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-05T05:00:00Z"));
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
    hooks.action.mockReturnValue({ ...idle });
    hooks.options.mockImplementation((slug: string) => ({ data: optionsOf[slug], isLoading: false, isError: false }));
});
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe("DisposalNewScreen", () => {
    it("shows the title, the back link, the header fields in order, and the one primary Simpan (ui.md S7e)", () => {
        mount();
        expect(screen.getByRole("heading", { name: "Buat Pemusnahan" })).toBeTruthy();
        expect(screen.getByRole("link", { name: "Kembali ke Pemusnahan" })).toBeTruthy();
        const labels = Array.from(document.querySelectorAll("form label")).map((node) => node.textContent?.replace("*", "").trim());
        expect(labels.slice(0, 4)).toEqual(["Gudang", "Tanggal Kejadian", "Alasan", "Catatan"]);
        expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
        expect(screen.getByRole("link", { name: "Batal" })).toBeTruthy();
    });

    it("disables Tambah barang until Gudang is set, then lists only items with REJECT Sisa above 0 (AC134, AC139)", async () => {
        mount();
        expect(screen.getByRole("button", { name: "Tambah barang" }).hasAttribute("disabled")).toBe(true);
        await pickLocation("Gudang FG Surabaya");
        expect(hooks.options).toHaveBeenLastCalledWith("gfg-sby", "");
        fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
        expect((await screen.findAllByRole("option")).map((node) => node.textContent?.trim())).toEqual(["GOR-30 — GORGEOUS 30ML (Sisa: 5)"]);
    });

    it("explains a Gudang with no Reject stock", async () => {
        mount();
        await pickLocation("Gudang FG Jakarta");
        fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
        expect(await screen.findByText("Tidak ada stok Gudang Reject di gudang ini.")).toBeTruthy();
    });

    it("shows Sisa under the quantity of each line and clears the lines when Gudang changes", async () => {
        mount();
        await pickLocation("Gudang FG Surabaya");
        await addItem(/GOR-30/);
        expect(screen.getByLabelText("Jumlah GOR-30")).toBeTruthy();
        expect(screen.getByText("Sisa: 5")).toBeTruthy();
        await pickLocation("Gudang FG Jakarta");
        expect(screen.queryByLabelText("Jumlah GOR-30")).toBeNull();
        expect(screen.getByText("Belum ada barang. Pilih Tambah barang.")).toBeTruthy();
    });

    it("refuses a quantity above Sisa on its line and sends nothing (AC135)", async () => {
        const submit = vi.fn();
        hooks.action.mockReturnValue({ ...idle, submit });
        mount();
        await pickLocation("Gudang FG Surabaya");
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        await addItem(/GOR-30/);
        fireEvent.change(screen.getByLabelText("Jumlah GOR-30"), { target: { value: "6" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Melebihi sisa Reject (Sisa: 5)")).toBeTruthy();
        expect(submit).not.toHaveBeenCalled();
    });

    it("shows the field errors when the form is incomplete", async () => {
        const submit = vi.fn();
        hooks.action.mockReturnValue({ ...idle, submit });
        mount();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Pilih gudang.")).toBeTruthy();
        expect(screen.getByText("Isi minimal satu barang")).toBeTruthy();
        expect(submit).not.toHaveBeenCalled();
    });

    it("saves at once with the converted body, shows the toast, and opens the document (AC134)", async () => {
        const submit = vi.fn().mockResolvedValue({ sent: true, response: { document: disposalDocument(), replayed: false } });
        hooks.action.mockReturnValue({ ...idle, submit });
        const { store } = mount();
        await pickLocation("Gudang FG Surabaya");
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        await addItem(/GOR-30/);
        fireEvent.change(screen.getByLabelText("Jumlah GOR-30"), { target: { value: "4" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(submit).toHaveBeenCalledOnce());
        expect(submit).toHaveBeenCalledWith({ location_slug: "gfg-sby", occurred_on: "2026-12-05", reason: "Rusak", lines: [{ item_id: "item-1", qty: 4 }] });
        await waitFor(() => expect(store.get(notificationAtom).message).toBe("Pemusnahan disimpan, menunggu persetujuan"));
        expect(hooks.navigate).toHaveBeenCalledWith({ to: "/warehouse/item-stock/fg/disposal/$slug", params: { slug: "dsp-1" } });
    });

    it("sends one request for a double click (one attempt per page open, FS10)", async () => {
        let release: (value: unknown) => void = () => undefined;
        const submit = vi.fn(() => new Promise((resolve) => { release = resolve; }));
        hooks.action.mockReturnValue({ ...idle, submit });
        mount();
        await pickLocation("Gudang FG Surabaya");
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        await addItem(/GOR-30/);
        fireEvent.change(screen.getByLabelText("Jumlah GOR-30"), { target: { value: "4" } });
        const save = screen.getByRole("button", { name: "Simpan" });
        fireEvent.click(save);
        fireEvent.click(save);
        await waitFor(() => expect(submit).toHaveBeenCalledOnce());
        release({ sent: false });
    });

    it("shows a server refusal of the quantity on its line (AC139)", async () => {
        const error = new ApiClientError(422, "Validasi gagal", { details: [{ path: ["lines", 0, "qty"], message: "Melebihi sisa Reject (Sisa: 2)" }] });
        const submit = vi.fn();
        hooks.action.mockReturnValue({ ...idle, status: "failure", error, firstSendFailure: null, submit });
        const view = mount();
        await pickLocation("Gudang FG Surabaya");
        await addItem(/GOR-30/);
        hooks.action.mockReturnValue({ ...idle, status: "failure", error, firstSendFailure: { key: "k1", error }, acknowledge: vi.fn(), submit });
        view.rerender(<Provider store={view.store}><DisposalNewScreen /></Provider>);
        expect(await screen.findByText("Melebihi sisa Reject (Sisa: 2)")).toBeTruthy();
    });

    it("keeps the form read only and offers Kirim Ulang while the save is uncertain", () => {
        const resend = vi.fn().mockResolvedValue({ sent: false });
        hooks.action.mockReturnValue({ ...idle, status: "uncertain", canResend: true, resend, error: null });
        mount();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });
});
