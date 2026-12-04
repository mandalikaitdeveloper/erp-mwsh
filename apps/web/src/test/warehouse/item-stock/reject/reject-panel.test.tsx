/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { ResponseItemStockRejectSchema } from "@erp/shared/warehouse/item-stock/reject/reject.schema";
import { RejectPanel } from "@/features/warehouse/item-stock/reject/components/reject-panel";

vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), useBlocker: () => ({ status: "idle" }) }));
const lookup = vi.hoisted(() => ({ locations: [] as Array<{ slug: string; name: string }>, allowed: true, loading: false }));
vi.mock("@/features/warehouse/item-stock/stock/use.stock", () => ({ useItemStockLocations: () => ({ data: { locations: lookup.locations }, isLoading: lookup.loading, isError: false }) }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => lookup.allowed }) }));

const row = { item_id: "item-1", sku: "SKU-1", name: "Item", balances: [], good_qty: 1, reject_qty: 0, hold_qty: 0, total_qty: 1 };
const outcome = { status: "idle" as const, isSaving: false, resending: false, attempt: null, canResend: false, submit: vi.fn(), resend: vi.fn(), acknowledge: vi.fn(), firstSendFailure: null, postReplayRejection: null, error: null };

beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-02T05:00:00Z"));
    lookup.allowed = true;
    lookup.loading = false;
    lookup.locations = [{ slug: "wh-1", name: "Gudang Satu" }, { slug: "wh-2", name: "Gudang Dua" }];
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => vi.useRealTimers());

describe("RejectPanel", () => {
    it("shows the item and the required form fields", () => {
        render(<RejectPanel row={row} outcome={outcome} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.getByText("Reject Stok FG")).toBeTruthy();
        expect(screen.getByText("SKU-1 — Item")).toBeTruthy();
        expect(screen.getByText("Tanggal pada dokumen. Stok berubah saat Simpan.")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
        const fields = screen.getByRole("dialog").querySelector("form > div");
        expect(Array.from(fields?.children ?? []).map((field) => field.querySelector("label, span")?.textContent?.replace("*", "").trim())).toEqual([
            "Item", "Lokasi", "Tanggal Kejadian", "Jumlah Reject", "Alasan", "Catatan", "Lampiran",
        ]);
        expect(document.activeElement).toBe(screen.getByLabelText(/Jumlah Reject/));
    });
    it.each([
        ["STOCK_DATE_INVALID", "Tanggal tidak valid", "Tanggal Kejadian"],
        ["STOCK_LOCATION_INVALID", "Lokasi tidak valid", "Lokasi"],
    ])("shows the server rejection %s", async (code, message, field) => {
        const error = new ApiClientError(400, message, { code });
        const attempt = {
            key: "key", payload: { item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 2, reason: "Rusak" },
            identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false,
            result: { kind: "failed" as const, error },
        };
        const rejected = { ...outcome, firstSendFailure: { key: "key", error, attempt } };
        render(<RejectPanel row={row} outcome={rejected} onClose={vi.fn()} onSaved={vi.fn()} />);
        const label = screen.getByText(field, { exact: false, selector: "label" });
        const container = label.parentElement;
        expect(container).not.toBeNull();
        expect(await within(container!).findByText(message)).toBeTruthy();
    });
    it("maps available quantity from the server to the quantity field", async () => {
        const error = new ApiClientError(400, "Stok kurang", { code: "STOCK_INSUFFICIENT", details: [{ on_hand_qty: 10, reserved_qty: 6, available_qty: 4 }] });
        const attempt = { key: "stock", payload: { item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 5, reason: "Rusak" }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false, result: { kind: "failed" as const, error } };
        render(<RejectPanel row={row} outcome={{ ...outcome, firstSendFailure: { key: "stock", error, attempt } }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(await screen.findByText("Melebihi stok tersedia (Tersedia: 4)")).toBeTruthy();
    });
    it("falls back to the displayed available quantity when details are missing", async () => {
        const error = new ApiClientError(400, "Stok kurang", { code: "STOCK_INSUFFICIENT" });
        const attempt = { key: "stock", payload: { item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 5, reason: "Rusak" }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false, result: { kind: "failed" as const, error } };
        const item = { ...row, balances: [{ location_slug: "wh-1", good_qty: 10, hold_qty: 0, reject_qty: 0, total_qty: 10, good_available_qty: 2 }] };
        render(<RejectPanel row={item} outcome={{ ...outcome, attempt, firstSendFailure: { key: "stock", error, attempt } }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(await screen.findByText("Melebihi stok tersedia (Tersedia: 2)")).toBeTruthy();
    });
    it.each([404, 409, 422])("shows and acknowledges a confirmed %s refusal", async (status) => {
        const error = new ApiClientError(status, "Penolakan server");
        const attempt = { key: "refusal", payload: { item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 2, reason: "Rusak" }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: true, result: { kind: "failed" as const, error } };
        const acknowledge = vi.fn();
        render(<RejectPanel row={row} outcome={{ ...outcome, postReplayRejection: { key: "refusal", error, attempt }, acknowledge }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(await screen.findByText("Penolakan server")).toBeTruthy();
        expect(acknowledge).toHaveBeenCalledWith("refusal");
    });
    it("maps 422 details to the affected fields", async () => {
        const error = new ApiClientError(422, "Invalid", { details: [{ path: ["qty"], message: "Jumlah salah" }, { path: ["reason"], message: "Alasan salah" }] });
        const attempt = { key: "validation", payload: { item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 2, reason: "Rusak" }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false, result: { kind: "failed" as const, error } };
        render(<RejectPanel row={row} outcome={{ ...outcome, firstSendFailure: { key: "validation", error, attempt } }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(await screen.findByText("Jumlah salah")).toBeTruthy();
        expect(screen.getByText("Alasan salah")).toBeTruthy();
    });
    it("shows the identity error text", async () => {
        const error = new ApiClientError(401, "Sesi berubah. Muat ulang halaman.");
        const attempt = { key: "identity", payload: { item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 2, reason: "Rusak" }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false, result: { kind: "failed" as const, error } };
        render(<RejectPanel row={row} outcome={{ ...outcome, firstSendFailure: { key: "identity", error, attempt } }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(await screen.findByText("Sesi berubah. Muat ulang halaman.")).toBeTruthy();
    });
    it("clears the root error before a retry", async () => {
        const error = new ApiClientError(422, "Invalid", { details: [{ path: ["item_id"], message: "Item salah" }] });
        const attempt = { key: "root", payload: { item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 2, reason: "Rusak" }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false, result: { kind: "failed" as const, error } };
        const submit = vi.fn().mockReturnValue(new Promise(() => undefined));
        render(<RejectPanel row={row} outcome={{ ...outcome, submit, firstSendFailure: { key: "root", error, attempt } }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(await screen.findByText("Item salah")).toBeTruthy();
        fireEvent.click(screen.getByRole("combobox", { name: /Lokasi/ }));
        fireEvent.click(await screen.findByText("Gudang Satu"));
        fireEvent.change(screen.getByLabelText(/Jumlah Reject/), { target: { value: "2" } });
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(submit).toHaveBeenCalledOnce());
        expect(screen.queryByText("Item salah")).toBeNull();
    });
    it("shows today and disables tomorrow in the date picker", async () => {
        render(<RejectPanel row={row} outcome={outcome} onClose={vi.fn()} onSaved={vi.fn()} />);
        fireEvent.click(screen.getByRole("button", { name: "Tanggal Kejadian" }));
        expect((await screen.findByRole("status")).textContent).toBe("Desember 2026");
        expect(screen.getByRole("button", { name: "Kamis, 3 Desember 2026" }).hasAttribute("disabled")).toBe(true);
    });
    it("lists exactly the lookup Warehouses", async () => {
        render(<RejectPanel row={row} outcome={outcome} onClose={vi.fn()} onSaved={vi.fn()} />);
        fireEvent.click(screen.getByRole("combobox", { name: /Lokasi/ }));
        const options = await screen.findAllByRole("option");
        expect(options.map((option) => option.textContent?.trim())).toEqual(["Gudang Satu", "Gudang Dua"]);
    });
    it("shows the empty lookup state", () => {
        lookup.locations = [];
        render(<RejectPanel row={row} outcome={outcome} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.getByText("Belum ada gudang untuk stok")).toBeTruthy();
    });
    it("submits a valid command and opens the saved document", async () => {
        const saved = vi.fn();
        const response = ResponseItemStockRejectSchema.parse({ document: {
            slug: "doc-1", document_number: "IRJ-202612-00001", status: "POSTED", operation: "RECLASSIFY", version: 1,
            item: { id: "item-1", sku: "SKU-1", name: "Item" }, location: { slug: "wh-1", name: "Gudang Satu" },
            occurred_on: "2026-12-02", posted_at: "2026-12-02T05:00:00Z", qty: 2, reason: "Rusak", notes: null,
            created_by: "Operator", balances: { good: { before: 3, after: 1 }, reject: { before: 0, after: 2 } },
            reversal_of: null, reversed_by: null, attachments: [],
        } });
        const submit = vi.fn().mockResolvedValue({ sent: true, response });
        render(<RejectPanel row={row} outcome={{ ...outcome, submit }} onClose={vi.fn()} onSaved={saved} />);
        fireEvent.click(screen.getByRole("combobox", { name: /Lokasi/ }));
        fireEvent.click(await screen.findByText("Gudang Satu"));
        fireEvent.change(screen.getByLabelText(/Jumlah Reject/), { target: { value: "2" } });
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(saved).toHaveBeenCalledWith(response, null));
        expect(screen.getByRole("button", { name: "Simpan" }).hasAttribute("disabled")).toBe(true);
        expect(screen.getByLabelText(/Jumlah Reject/).hasAttribute("disabled")).toBe(true);
        expect(submit).toHaveBeenCalledWith({ item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 2, reason: "Rusak", notes: "" });
    });
    it("asks before discarding changes", () => {
        render(<RejectPanel row={row} outcome={outcome} onClose={vi.fn()} onSaved={vi.fn()} />);
        fireEvent.change(screen.getByLabelText(/Jumlah Reject/), { target: { value: "2" } });
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(screen.getByText("Buang perubahan?")).toBeTruthy();
    });
    it("blocks another row while an earlier reject is uncertain", () => {
        const attempt = {
            key: "key", payload: { item_id: "other", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 2, reason: "Rusak" },
            identity: null, target: null, postReplayCodes: [], phase: "uncertain" as const, replay: true,
            result: { kind: "uncertain" as const, error: new Error("lost") },
        };
        render(<RejectPanel row={row} outcome={{ ...outcome, status: "uncertain", attempt }} targetSku="FG-LAIN" onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.getByText("Reject FG-LAIN belum dipastikan. Buka Reject item itu untuk memastikan lebih dulu.")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });
    it("closes another row without an uncertain question", () => {
        const attempt = { key: "key", payload: { item_id: "other", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 2, reason: "Rusak" }, identity: null, target: null, postReplayCodes: [], phase: "uncertain" as const, replay: true, result: { kind: "uncertain" as const, error: new Error("lost") } };
        const close = vi.fn();
        render(<RejectPanel row={row} outcome={{ ...outcome, status: "uncertain", attempt }} onClose={close} onSaved={vi.fn()} />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(close).toHaveBeenCalledOnce();
    });
    it.each([500, 502])("shows the uncertain message for %s", (status) => {
        const error = new ApiClientError(status, "Server error");
        render(<RejectPanel row={row} outcome={{ ...outcome, status: "uncertain", canResend: true, error }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.getByText(/Server belum memberi jawaban yang dapat dibaca/)).toBeTruthy();
    });
    it("shows the rate limit toast on resend without English text", async () => {
        const { Provider, createStore } = await import("jotai");
        const { errorAtom } = await import("@/shared/store");
        const store = createStore();
        const error = new ApiClientError(429, "Too many requests", { code: "RATE_LIMITED" });
        const view = render(<Provider store={store}><RejectPanel row={row} outcome={{ ...outcome, status: "uncertain", canResend: true }} onClose={vi.fn()} onSaved={vi.fn()} /></Provider>);
        view.rerender(<Provider store={store}><RejectPanel row={row} outcome={{ ...outcome, status: "uncertain", canResend: true, error }} onClose={vi.fn()} onSaved={vi.fn()} /></Provider>);
        await waitFor(() => expect(store.get(errorAtom).message).toBe("Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi."));
        expect(screen.getByText("Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.")).toBeTruthy();
        expect(screen.queryByText("Too many requests")).toBeNull();
    });
    it("shows a resend idempotency conflict message", () => {
        const error = new ApiClientError(409, "Kunci sudah digunakan", { code: "IDEMPOTENCY_CONFLICT" });
        render(<RejectPanel row={row} outcome={{ ...outcome, status: "uncertain", canResend: true, error }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.getByText("Kunci sudah digunakan")).toBeTruthy();
    });
    it("does not show the first row file on another row", () => {
        const attempt = { key: "key", payload: { item_id: "other", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 2, reason: "Rusak" }, identity: null, target: null, postReplayCodes: [], phase: "uncertain" as const, replay: true, result: { kind: "uncertain" as const, error: new Error("lost") } };
        render(<RejectPanel row={row} file={new File(["pdf"], "first.pdf")} outcome={{ ...outcome, status: "uncertain", attempt }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.queryByText("first.pdf")).toBeNull();
    });
    it("hides Simpan without permission and disables a loading location", () => {
        lookup.allowed = false;
        lookup.loading = true;
        render(<RejectPanel row={row} outcome={outcome} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.getByRole("combobox", { name: /Lokasi/ }).hasAttribute("disabled")).toBe(true);
    });
    it("acknowledges a rate limit refusal", async () => {
        const error = new ApiClientError(429, "Rate limit");
        const attempt = { key: "rate", payload: { item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 2, reason: "Rusak" }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false, result: { kind: "failed" as const, error } };
        const acknowledge = vi.fn();
        render(<RejectPanel row={row} outcome={{ ...outcome, firstSendFailure: { key: "rate", error, attempt }, acknowledge }} onClose={vi.fn()} onSaved={vi.fn()} />);
        await waitFor(() => expect(acknowledge).toHaveBeenCalledWith("rate"));
    });
    it("keeps the panel open when resend rejects", async () => {
        const resend = vi.fn().mockRejectedValue(new Error("lost"));
        const saved = vi.fn();
        render(<RejectPanel row={row} outcome={{ ...outcome, status: "uncertain", canResend: true, resend }} onClose={vi.fn()} onSaved={saved} />);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(resend).toHaveBeenCalledOnce());
        expect(saved).not.toHaveBeenCalled();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
    });
    it("resends once and shows busy state", async () => {
        const resend = vi.fn().mockReturnValue(new Promise(() => undefined));
        const view = render(<RejectPanel row={row} outcome={{ ...outcome, status: "uncertain", canResend: true, resend }} onClose={vi.fn()} onSaved={vi.fn()} />);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(resend).toHaveBeenCalledOnce();
        view.rerender(<RejectPanel row={row} outcome={{ ...outcome, status: "uncertain", canResend: true, resend, isSaving: true }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.getByRole("button", { name: "Menyimpan..." }).hasAttribute("disabled")).toBe(true);
    });
    it("restores an attempt and shows a non API failure", () => {
        const attempt = { key: "key", payload: { item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 3, reason: "Rusak" }, identity: null, target: null, postReplayCodes: [], phase: "uncertain" as const, replay: true, result: { kind: "uncertain" as const, error: new Error("lost") } };
        render(<RejectPanel row={row} outcome={{ ...outcome, status: "failure", attempt, error: new Error("lost") }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect((screen.getByLabelText(/Jumlah Reject/) as HTMLInputElement).value).toBe("3");
        expect(screen.getByText("Reject belum tersimpan. Periksa isian lalu coba lagi.")).toBeTruthy();
    });
    it("saves without an invalid optional file and ignores a double click", async () => {
        const submit = vi.fn().mockReturnValue(new Promise(() => undefined));
        render(<RejectPanel row={row} outcome={{ ...outcome, submit }} onClose={vi.fn()} onSaved={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Lampiran"), { target: { files: [new File([], "empty.pdf", { type: "application/pdf" })] } });
        fireEvent.click(screen.getByRole("combobox", { name: /Lokasi/ }));
        fireEvent.click(await screen.findByText("Gudang Satu"));
        fireEvent.change(screen.getByLabelText(/Jumlah Reject/), { target: { value: "2" } });
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(submit).toHaveBeenCalledOnce());
    });
    it("shows the uncertain outcome and resend action", () => {
        render(<RejectPanel row={row} outcome={{ ...outcome, status: "uncertain", canResend: true }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
        expect(screen.getByLabelText(/Jumlah Reject/).hasAttribute("disabled")).toBe(true);
        const open = vi.spyOn(window, "open").mockImplementation(() => null);
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        expect(open).toHaveBeenCalledWith("/warehouse/item-stock/fg/reject", "_blank", "noopener,noreferrer");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        const dialog = screen.getByRole("dialog", { name: "Tutup tanpa memastikan status?" });
        expect(within(dialog).getByText("Periksa Riwayat Reject sebelum mencatat reject lagi agar tidak ganda.")).toBeTruthy();
        open.mockRestore();
    });
});


it("does not repeat the reject rate toast on remount", async () => {
    const { Provider, createStore } = await import("jotai");
    const { errorAtom } = await import("@/shared/store");
    const store = createStore();
    const error = new ApiClientError(429, "rate");
    const panel = (current: typeof error | null) => <Provider store={store}><RejectPanel row={row} outcome={{ ...outcome, status: "uncertain", error: current }} onClose={vi.fn()} onSaved={vi.fn()} /></Provider>;
    const view = render(panel(null));
    view.rerender(panel(error));
    await waitFor(() => expect(store.get(errorAtom).message).toContain("Terlalu banyak"));
    view.unmount();
    store.set(errorAtom, { message: "" });
    render(panel(error));
    expect(store.get(errorAtom).message).toBe("");
});


it("shows GOOD availability for the selected Warehouse", async () => {
    const item = { ...row, balances: [{ location_slug: "wh-1", good_qty: 10, hold_qty: 0, reject_qty: 3, total_qty: 13, good_available_qty: 2 }] };
    render(<RejectPanel row={item} outcome={outcome} onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole("combobox", { name: /Lokasi/ }));
    fireEvent.click(await screen.findByText("Gudang Satu"));
    expect(screen.getByText("Tersedia: 2")).toBeTruthy();
});

it("keeps reject open and shows the frozen warehouse message", async () => { const error = new ApiClientError(409, "Gudang sedang stock opname SO-001.", { code: "STOCK_WAREHOUSE_FROZEN" }); const attempt = { key: "frozen", payload: { item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-02", qty: 2, reason: "Rusak" }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false, result: { kind: "failed" as const, error } }; render(<RejectPanel row={row} outcome={{ ...outcome, firstSendFailure: { key: "frozen", error, attempt } }} onClose={vi.fn()} onSaved={vi.fn()} />); expect(await screen.findByText(error.message)).toBeTruthy(); expect(screen.getByRole("dialog")).toBeTruthy(); });
