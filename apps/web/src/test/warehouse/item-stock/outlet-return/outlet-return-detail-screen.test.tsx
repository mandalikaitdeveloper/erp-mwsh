/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { notificationAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";
import { OutletReturnDetailScreen } from "@/features/warehouse/item-stock/outlet-return/components/outlet-return-detail-screen";
import { outletReturnDocument } from "./outlet-return-fixtures";

const mocks = vi.hoisted(() => ({ useOutletReturnDetail: vi.fn(), useActionReverseOutletReturn: vi.fn(), download: vi.fn(), has: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/outlet-return/use.outlet-return", () => ({
    useOutletReturnDetail: mocks.useOutletReturnDetail,
    useActionReverseOutletReturn: mocks.useActionReverseOutletReturn,
    downloadOutletReturnAttachment: mocks.download,
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: mocks.has }) }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));

const idle = { status: "idle", isSaving: false, resending: false, canResend: false, submit: vi.fn(), resend: vi.fn(), discard: vi.fn(), error: null, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn() };
const allow = (...keys: string[]) => mocks.has.mockImplementation((key: string) => keys.includes(key));
const show = (overrides: Record<string, unknown> = {}) => mocks.useOutletReturnDetail.mockReturnValue({ isLoading: false, data: { document: outletReturnDocument(overrides) }, refetch: vi.fn() });

beforeEach(() => {
    show();
    mocks.useActionReverseOutletReturn.mockReturnValue({ ...idle });
    allow(PERMISSIONS.warehouse.itemStockFgReverseReject);
});
afterEach(() => vi.clearAllMocks());

it("shows the header, the key facts, and the reason (AC132)", () => {
    render(<OutletReturnDetailScreen slug="rtn-1" />);
    expect(screen.getByRole("heading", { name: "RTN-202612-00001" })).toBeTruthy();
    expect(screen.getByText("Terposting")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kembali ke Retur Outlet" })).toBeTruthy();
    for (const text of ["Gudang FG Surabaya", "OUT-BDG — Outlet Bandung", "2026-12-01", "Operator", "Barang kembali dari outlet"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText("Catatan: —")).toBeTruthy();
});

it("lists the lines with RETURN before and after (AC132)", () => {
    render(<OutletReturnDetailScreen slug="rtn-1" />);
    const headers = screen.getAllByRole("columnheader").map((header) => header.textContent?.trim());
    expect(headers).toEqual(["SKU", "Nama", "Jumlah", "Return Sebelum", "Return Sesudah"]);
    const rows = screen.getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent?.trim()));
    expect(rows).toEqual([["GOR-30", "GORGEOUS 30ML", "2", "0", "2"], ["GOR-50", "GORGEOUS 50ML", "1", "0", "1"]]);
});

it("shows Balik Dokumen only for a posted receipt and a user with the reversal key", () => {
    const view = render(<OutletReturnDetailScreen slug="rtn-1" />);
    expect(screen.getByRole("button", { name: "Balik Dokumen" })).toBeTruthy();
    show({ status: "REVERSED", reversed_at: "2026-12-03T02:00:00Z", reversed_by: "Admin", reversal_reason: "Salah catat" });
    view.rerender(<OutletReturnDetailScreen slug="rtn-1" />);
    expect(screen.queryByRole("button", { name: "Balik Dokumen" })).toBeNull();
    expect(screen.getByText("Dibalik")).toBeTruthy();
    expect(screen.getByText("Alasan pembalikan: Salah catat")).toBeTruthy();
    show();
    allow();
    view.rerender(<OutletReturnDetailScreen slug="rtn-1" />);
    expect(screen.queryByRole("button", { name: "Balik Dokumen" })).toBeNull();
});

it("keeps the default emphasis on the reverse confirmation, because a reversal deletes nothing (ui.md S7b)", () => {
    show({ version: 4 });
    mocks.useActionReverseOutletReturn.mockReturnValue({ ...idle });
    render(<Provider store={createStore()}><OutletReturnDetailScreen slug="rtn-1" /></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Balik Dokumen" }).className).not.toContain("bg-destructive");
});

it("reverses with a reason and the document version, then shows the success toast (AC130)", async () => {
    const store = createStore();
    const submit = vi.fn().mockResolvedValue({ sent: true });
    show({ version: 4 });
    mocks.useActionReverseOutletReturn.mockReturnValue({ ...idle, submit });
    render(<Provider store={store}><OutletReturnDetailScreen slug="rtn-1" /></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Salah catat" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Balik Dokumen" }));
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ reason: "Salah catat", expected_version: 4 }));
    await waitFor(() => expect(store.get(notificationAtom).message).toBe("Retur outlet dibalik"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("shows the low Sisa refusal in the dialog and keeps it open (AC131)", async () => {
    const { ApiClientError } = await import("@/lib/api");
    const error = new ApiClientError(400, "Saldo RETURN di gudang ini 1.", { code: "STOCK_INSUFFICIENT", details: [{ on_hand_qty: 1, reserved_qty: 0, available_qty: 1 }] });
    mocks.useActionReverseOutletReturn.mockReturnValue({ ...idle, status: "failure", firstSendFailure: { key: "k", error } });
    render(<OutletReturnDetailScreen slug="rtn-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    expect(await screen.findByText("Tidak dapat dibalik: sisa Return tidak cukup (Sisa: 1)")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
});

it("keeps the dialog read only and offers Kirim Ulang while the reversal is uncertain", async () => {
    const resend = vi.fn().mockResolvedValue({ sent: true });
    mocks.useActionReverseOutletReturn.mockReturnValue({ ...idle, status: "uncertain", canResend: true, resend, attempt: { payload: { reason: "Rusak", expected_version: 1 } } });
    render(<OutletReturnDetailScreen slug="rtn-1" />);
    expect(screen.getByText("Pembalikan RTN-202612-00001 belum dipastikan. Muat ulang halaman untuk memastikan.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    expect(screen.getByLabelText(/Alasan/).hasAttribute("readonly")).toBe(true);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(resend).toHaveBeenCalledOnce());
});

it("lists the attachments and downloads one in a tab opened by the click", async () => {
    show({ attachments: [{ slug: "att-1", title: "Bukti", original_name: "bukti.pdf", mime_type: "application/pdf", size_bytes: 2048 }] });
    mocks.download.mockResolvedValue(undefined);
    const tab = { close: vi.fn() } as unknown as Window;
    const open = vi.spyOn(window, "open").mockReturnValue(tab);
    render(<OutletReturnDetailScreen slug="rtn-1" />);
    expect(screen.getByText(/Bukti — bukti.pdf/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
    expect(open).toHaveBeenCalledWith("", "_blank");
    await waitFor(() => expect(mocks.download).toHaveBeenCalledWith("rtn-1", "att-1", tab));
    open.mockRestore();
});

it("shows an empty attachment section, the loading skeleton, and the load failure with a retry", () => {
    const view = render(<OutletReturnDetailScreen slug="rtn-1" />);
    expect(screen.getByText("Tidak ada lampiran.")).toBeTruthy();
    mocks.useOutletReturnDetail.mockReturnValue({ isLoading: true, data: undefined, refetch: vi.fn() });
    view.rerender(<OutletReturnDetailScreen slug="rtn-1" />);
    expect(screen.queryByText("Tidak ada lampiran.")).toBeNull();
    const refetch = vi.fn();
    mocks.useOutletReturnDetail.mockReturnValue({ isLoading: false, data: undefined, refetch });
    view.rerender(<OutletReturnDetailScreen slug="rtn-1" />);
    expect(screen.getByText("Retur outlet gagal dimuat. Coba lagi.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
    expect(refetch).toHaveBeenCalledOnce();
});
