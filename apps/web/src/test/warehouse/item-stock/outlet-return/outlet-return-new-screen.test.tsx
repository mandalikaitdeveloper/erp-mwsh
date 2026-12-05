/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { OutletReturnNewScreen } from "@/features/warehouse/item-stock/outlet-return/components/outlet-return-new-screen";
import { outletReturnDocument } from "./outlet-return-fixtures";

const hooks = vi.hoisted(() => ({ action: vi.fn(), outlets: vi.fn(), upload: vi.fn(), navigate: vi.fn(), items: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/outlet-return/use.outlet-return", () => ({
    useActionOutletReturnFG: hooks.action,
    useOutletReturnOutletOptions: hooks.outlets,
    useActionUploadOutletReturnAttachment: hooks.upload,
}));
vi.mock("@/features/warehouse/item-stock/stock/use.stock", () => ({
    useItemStockLocations: () => ({ data: { locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }, { slug: "gfg-jkt", name: "Gudang FG Jakarta" }] }, isLoading: false, isError: false }),
    useItemStockList: hooks.items,
}));
vi.mock("@tanstack/react-router", async (original) => ({
    ...(await original<object>()),
    Link: (await import("../card/link-mock")).MockLink,
    useNavigate: () => hooks.navigate,
    // The leave guard has its own test file; here the blocker stays idle.
    useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));

const stockItem = (item_id: string, sku: string, name: string) => ({ item_id, sku, name, balances: [], good_qty: 0, hold_qty: 0, reject_qty: 0, total_qty: 0 });
const idle = { status: "idle" as const, isSaving: false, resending: false, attempt: null, canResend: false, submit: vi.fn(), resend: vi.fn(), acknowledge: vi.fn(), firstSendFailure: null, postReplayRejection: null, error: null, discard: vi.fn() };
const outletsOf: Record<string, Array<{ slug: string; code: string; name: string }>> = {
    "gfg-sby": [{ slug: "out-bdg", code: "OUT-BDG", name: "Outlet Bandung" }],
    "gfg-jkt": [{ slug: "out-jkt", code: "OUT-JKT", name: "Outlet Jakarta" }],
};

function mount(store = createStore()) {
    return { store, ...render(<Provider store={store}><OutletReturnNewScreen /></Provider>) };
}
async function pick(name: RegExp, option: string | RegExp) {
    fireEvent.click(screen.getByRole("combobox", { name }));
    fireEvent.click(await screen.findByRole("option", { name: option }));
}
async function addItem(label: RegExp) {
    fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
    fireEvent.click(await screen.findByRole("option", { name: label }));
}
/** Fills AC132: GOR-30 with 2 and GOR-50 with 1 from OUT-BDG at Gudang FG Surabaya. */
async function fillReceipt() {
    await pick(/^Gudang/, "Gudang FG Surabaya");
    await pick(/^Outlet/, /Outlet Bandung/);
    fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Barang kembali dari outlet" } });
    await addItem(/GOR-30/);
    await addItem(/GOR-50/);
    fireEvent.change(screen.getByLabelText("Jumlah GOR-30"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Jumlah GOR-50"), { target: { value: "1" } });
}

beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-05T05:00:00Z"));
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
    hooks.action.mockReturnValue({ ...idle });
    hooks.outlets.mockImplementation((slug: string) => ({ data: outletsOf[slug], isLoading: false, isError: false }));
    hooks.upload.mockReturnValue({ submit: vi.fn().mockResolvedValue({ sent: true }) });
    hooks.items.mockReturnValue({ data: { items: [stockItem("item-1", "GOR-30", "GORGEOUS 30ML"), stockItem("item-2", "GOR-50", "GORGEOUS 50ML")] }, isLoading: false, isError: false });
});
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe("OutletReturnNewScreen", () => {
    it("shows the title, the back link, the Gudang Return note, and the field order (ui.md S7e)", () => {
        mount();
        expect(screen.getByRole("heading", { name: "Terima Retur Outlet" })).toBeTruthy();
        expect(screen.getByRole("link", { name: "Kembali ke Retur Outlet" }).getAttribute("href")).toBe("/warehouse/item-stock/fg/outlet-return?page=1&take=25");
        expect(screen.getByText("Semua barang masuk ke Gudang Return.")).toBeTruthy();
        const labels = Array.from(document.querySelectorAll("form label, form span.text-sm")).map((node) => node.textContent?.replace("*", "").trim());
        expect(labels.slice(0, 6)).toEqual(["Gudang", "Outlet", "Tanggal Kejadian", "Alasan", "Catatan", "Lampiran"]);
        expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
        expect(screen.getByRole("link", { name: "Batal" }).getAttribute("href")).toBe("/warehouse/item-stock/fg/outlet-return?page=1&take=25");
    });

    it("disables Outlet until Gudang is set, then lists only the outlets of that Gudang (AC133)", async () => {
        mount();
        const outlet = screen.getByRole("combobox", { name: /^Outlet/ });
        expect(outlet.hasAttribute("disabled")).toBe(true);
        expect(hooks.outlets).toHaveBeenLastCalledWith("");
        await pick(/^Gudang/, "Gudang FG Surabaya");
        expect(hooks.outlets).toHaveBeenLastCalledWith("gfg-sby");
        expect(screen.getByRole("combobox", { name: /^Outlet/ }).hasAttribute("disabled")).toBe(false);
        fireEvent.click(screen.getByRole("combobox", { name: /^Outlet/ }));
        expect((await screen.findAllByRole("option")).map((option) => option.textContent?.trim())).toEqual(["OUT-BDG — Outlet Bandung"]);
    });

    it("clears the chosen Outlet when Gudang changes and lists the outlets of the new Gudang", async () => {
        mount();
        await pick(/^Gudang/, "Gudang FG Surabaya");
        await pick(/^Outlet/, /Outlet Bandung/);
        expect(screen.getByRole("combobox", { name: /^Outlet/ }).textContent).toContain("OUT-BDG");
        await pick(/^Gudang/, "Gudang FG Jakarta");
        expect(screen.getByRole("combobox", { name: /^Outlet/ }).textContent).not.toContain("OUT-BDG");
        fireEvent.click(screen.getByRole("combobox", { name: /^Outlet/ }));
        expect((await screen.findAllByRole("option")).map((option) => option.textContent?.trim())).toEqual(["OUT-JKT — Outlet Jakarta"]);
    });

    it("explains an empty outlet list and a Gudang that is not chosen yet", async () => {
        hooks.outlets.mockImplementation((slug: string) => ({ data: slug === "gfg-jkt" ? [] : undefined, isLoading: false, isError: false }));
        mount();
        expect(screen.getByText("Pilih gudang lebih dulu.")).toBeTruthy();
        await pick(/^Gudang/, "Gudang FG Jakarta");
        expect(screen.getByText("Gudang ini belum memasok outlet.")).toBeTruthy();
    });

    it("adds and removes lines, and never offers an item twice", async () => {
        mount();
        expect(screen.getByText("Belum ada barang. Pilih Tambah barang.")).toBeTruthy();
        await addItem(/GOR-30/);
        expect(screen.getByLabelText("Jumlah GOR-30")).toBeTruthy();
        expect(screen.getByText("GORGEOUS 30ML")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
        const remaining = (await screen.findAllByRole("option")).map((option) => option.textContent?.trim());
        expect(remaining).toEqual(["GOR-50 — GORGEOUS 50ML"]);
        fireEvent.click(screen.getByRole("option", { name: /GOR-50/ }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus GOR-30" }));
        expect(screen.queryByLabelText("Jumlah GOR-30")).toBeNull();
        expect(screen.getByLabelText("Jumlah GOR-50")).toBeTruthy();
    });

    it("shows the field errors and sends nothing when the form is incomplete", async () => {
        const submit = vi.fn();
        hooks.action.mockReturnValue({ ...idle, submit });
        mount();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Pilih gudang.")).toBeTruthy();
        expect(screen.getByText("Pilih outlet.")).toBeTruthy();
        expect(screen.getByText("Isi minimal satu barang")).toBeTruthy();
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(submit).not.toHaveBeenCalled();
    });

    it("confirms with the number of lines and the total quantity, then posts (AC132)", async () => {
        const response = { document: outletReturnDocument(), replayed: false };
        const submit = vi.fn().mockResolvedValue({ sent: true, response });
        hooks.action.mockReturnValue({ ...idle, submit });
        const { store } = mount();
        await fillReceipt();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Terima 2 barang (3 total) ke Gudang Return Gudang FG Surabaya?")).toBeTruthy();
        expect(submit).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Terima Retur" }));
        await waitFor(() => expect(submit).toHaveBeenCalledOnce());
        expect(submit).toHaveBeenCalledWith({
            location_slug: "gfg-sby", outlet_slug: "out-bdg", occurred_on: "2026-12-05", reason: "Barang kembali dari outlet",
            lines: [{ item_id: "item-1", qty: 2 }, { item_id: "item-2", qty: 1 }],
        });
        await waitFor(() => expect(store.get(notificationAtom).message).toBe("Retur outlet diterima ke Gudang Return"));
        expect(hooks.navigate).toHaveBeenCalledWith({ to: "/warehouse/item-stock/fg/outlet-return/$slug", params: { slug: "rtn-1" } });
    });

    it("sends one request for a double click on the confirmation (one attempt per page open, FS10)", async () => {
        let release: (value: unknown) => void = () => undefined;
        const submit = vi.fn(() => new Promise((resolve) => { release = resolve; }));
        hooks.action.mockReturnValue({ ...idle, submit });
        mount();
        await fillReceipt();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        const dialog = await screen.findByRole("dialog");
        const confirm = within(dialog).getByRole("button", { name: "Terima Retur" });
        fireEvent.click(confirm);
        fireEvent.click(confirm);
        expect(submit).toHaveBeenCalledOnce();
        release({ sent: false });
    });

    it("uploads the attachment after the receipt, then opens the document", async () => {
        const uploadSubmit = vi.fn().mockResolvedValue({ sent: true });
        hooks.upload.mockReturnValue({ submit: uploadSubmit });
        hooks.action.mockReturnValue({ ...idle, submit: vi.fn().mockResolvedValue({ sent: true, response: { document: outletReturnDocument(), replayed: false } }) });
        mount();
        await fillReceipt();
        const file = new File(["%PDF"], "bukti.pdf", { type: "application/pdf" });
        fireEvent.change(screen.getByLabelText("Lampiran"), { target: { files: [file] } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Terima Retur" }));
        await waitFor(() => expect(uploadSubmit).toHaveBeenCalledWith({ file, title: "bukti.pdf" }));
        await waitFor(() => expect(hooks.navigate).toHaveBeenCalledWith({ to: "/warehouse/item-stock/fg/outlet-return/$slug", params: { slug: "rtn-1" } }));
    });

    it("maps STOCK_OUTLET_NOT_SUPPLIED to the field Outlet (AC133)", async () => {
        const error = new ApiClientError(400, "Outlet tidak dipasok", { code: "STOCK_OUTLET_NOT_SUPPLIED" });
        const acknowledge = vi.fn();
        hooks.action.mockReturnValue({ ...idle, status: "failure", error, firstSendFailure: { key: "k1", error }, acknowledge });
        mount();
        expect(await screen.findByText("Outlet ini tidak dipasok gudang terpilih")).toBeTruthy();
        expect(acknowledge).toHaveBeenCalledWith("k1");
    });

    it("maps a 422 detail on a line quantity to that line", async () => {
        await Promise.resolve();
        const error = new ApiClientError(422, "Validasi gagal", { details: [{ path: ["lines", 0, "qty"], message: "Jumlah harus bilangan bulat" }] });
        hooks.action.mockReturnValue({ ...idle, status: "failure", error, firstSendFailure: null });
        const view = mount();
        await addItem(/GOR-30/);
        hooks.action.mockReturnValue({ ...idle, status: "failure", error, firstSendFailure: { key: "k2", error }, acknowledge: vi.fn() });
        view.rerender(<Provider store={view.store}><OutletReturnNewScreen /></Provider>);
        expect(await screen.findByText("Jumlah harus bilangan bulat")).toBeTruthy();
    });

    it("keeps the form read only and offers Kirim Ulang while the outcome is uncertain", () => {
        const resend = vi.fn().mockResolvedValue({ sent: false });
        hooks.action.mockReturnValue({ ...idle, status: "uncertain", canResend: true, resend, attempt: { payload: {} }, error: null });
        mount();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(resend).toHaveBeenCalledOnce();
    });

    it("opens the list filtered by the chosen outlet from Periksa Data (FS12)", async () => {
        const view = mount();
        await pick(/^Gudang/, "Gudang FG Surabaya");
        await pick(/^Outlet/, /Outlet Bandung/);
        hooks.action.mockReturnValue({ ...idle, status: "uncertain", canResend: true, attempt: { payload: {} }, error: null });
        view.rerender(<Provider store={view.store}><OutletReturnNewScreen /></Provider>);
        const open = vi.spyOn(window, "open").mockReturnValue(null);
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        expect(open.mock.calls).toEqual([["/warehouse/item-stock/fg/outlet-return?search=OUT-BDG", "_blank", "noopener,noreferrer"]]);
        open.mockRestore();
    });

    it("opens the plain list from Periksa Data when no outlet was chosen", () => {
        hooks.action.mockReturnValue({ ...idle, status: "uncertain", canResend: true, attempt: { payload: {} }, error: null });
        mount();
        const open = vi.spyOn(window, "open").mockReturnValue(null);
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        expect(open.mock.calls).toEqual([["/warehouse/item-stock/fg/outlet-return", "_blank", "noopener,noreferrer"]]);
        open.mockRestore();
    });

    it("opens the document after a Kirim Ulang that the server confirms (FS12)", async () => {
        const response = { document: outletReturnDocument(), replayed: true };
        const resend = vi.fn().mockResolvedValue({ sent: true, response });
        hooks.action.mockReturnValue({ ...idle, status: "uncertain", canResend: true, resend, attempt: { payload: {} }, error: null });
        const store = createStore();
        mount(store);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(hooks.navigate).toHaveBeenCalledWith({ to: "/warehouse/item-stock/fg/outlet-return/$slug", params: { slug: response.document.slug } }));
        expect(store.get(notificationAtom)).toMatchObject({ title: "Retur Outlet" });
    });
});
