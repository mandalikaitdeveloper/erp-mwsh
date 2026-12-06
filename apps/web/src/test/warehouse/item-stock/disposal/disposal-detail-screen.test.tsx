/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { DisposalDetailScreen } from "@/features/warehouse/item-stock/disposal/components/disposal-detail-screen";
import { disposalAttachment, disposalDocument } from "./disposal-fixtures";

const mocks = vi.hoisted(() => ({ detail: vi.fn(), approve: vi.fn(), cancel: vi.fn(), upload: vi.fn(), download: vi.fn(), has: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/disposal/use.disposal", () => ({
    useDisposalDetail: mocks.detail,
    useActionApproveDisposal: mocks.approve,
    useActionCancelDisposal: mocks.cancel,
    useActionUploadDisposalAttachment: mocks.upload,
    downloadDisposalAttachment: mocks.download,
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: mocks.has }) }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));

const { itemStockFgDispose: dispose, itemStockFgApproveDispose: approveKey } = PERMISSIONS.warehouse;
const answer = () => ({ document: disposalDocument(), replayed: false });
const mutation = (mutateAsync = vi.fn().mockResolvedValue(answer())) => ({ mutateAsync, isPending: false });
const idleUpload = { status: "idle", isSaving: false, resending: false, canResend: false, submit: vi.fn().mockResolvedValue({ sent: true }), resend: vi.fn(), error: null, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn(), discard: vi.fn() };
const allow = (...keys: string[]) => mocks.has.mockImplementation((key: string) => keys.includes(key));
const show = (overrides: Record<string, unknown> = {}) => mocks.detail.mockReturnValue({ isLoading: false, data: { document: disposalDocument(overrides) }, refetch: vi.fn() });
let approve = mutation();
let cancel = mutation();

function mount(store = createStore()) {
    return { store, ...render(<Provider store={store}><DisposalDetailScreen slug="dsp-1" /></Provider>) };
}

beforeEach(() => {
    approve = mutation();
    cancel = mutation();
    show({ attachments: [disposalAttachment] });
    mocks.approve.mockImplementation(() => approve);
    mocks.cancel.mockImplementation(() => cancel);
    mocks.upload.mockReturnValue({ ...idleUpload });
    allow(approveKey, dispose);
});
afterEach(() => vi.clearAllMocks());

it("shows the header, the key facts, the reason, and the lines with REJECT balance and Dipesan (AC134)", () => {
    mount();
    expect(screen.getByRole("heading", { name: "PMS-202612-00001" })).toBeTruthy();
    expect(screen.getByText("Menunggu Persetujuan")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kembali ke Pemusnahan" })).toBeTruthy();
    for (const text of ["Gudang FG Surabaya", "01 Des 2026", "Operator", "Rusak"]) expect(screen.getByText(text)).toBeTruthy();
    const headers = screen.getAllByRole("columnheader").map((header) => header.textContent?.trim());
    expect(headers).toEqual(["SKU", "Nama", "Jumlah", "Gudang Reject: Saldo", "Gudang Reject: Dipesan"]);
    const rows = screen.getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent?.trim()));
    expect(rows).toEqual([["GOR-30", "GORGEOUS 30ML", "4", "5", "4"]]);
});

it("shows Setujui as the one success button, with Ubah and Batalkan as outline, while the status waits (AC136)", () => {
    mount();
    const setujui = screen.getByRole("button", { name: "Setujui" });
    expect(setujui.className).toContain("bg-success");
    const ubah = screen.getByRole("link", { name: "Ubah" });
    expect(ubah.getAttribute("href")).toBe("/warehouse/item-stock/fg/disposal/dsp-1/edit");
    expect(screen.getByRole("button", { name: "Batalkan" }).className).toContain("border");
});

it("shows Setujui only for the approve key and Ubah and Batalkan only for the dispose key (AC136)", () => {
    allow(dispose);
    const view = mount();
    expect(screen.queryByRole("button", { name: "Setujui" })).toBeNull();
    expect(screen.getByRole("link", { name: "Ubah" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Batalkan" })).toBeTruthy();
    allow(approveKey);
    view.rerender(<Provider store={view.store}><DisposalDetailScreen slug="dsp-1" /></Provider>);
    expect(screen.getByRole("button", { name: "Setujui" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Ubah" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Batalkan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Unggah Lampiran" })).toBeNull();
});

it.each([["APPROVED", { approved_by: "Direktur", approved_at: "2026-12-02T03:00:00Z" }], ["CANCELLED", { cancelled_by: "Operator", cancelled_at: "2026-12-02T03:00:00Z", cancel_reason: "Salah input" }]])("shows no action and no upload for a %s document (AC135)", (status, extra) => {
    show({ status, attachments: [disposalAttachment], ...extra });
    mount();
    for (const name of ["Setujui", "Batalkan", "Unggah Lampiran", "Balik Dokumen"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByRole("link", { name: "Ubah" })).toBeNull();
});

it("shows the approver and the cancel reason of a closed document", () => {
    show({ status: "APPROVED", approved_by: "Direktur", approved_at: "2026-12-02T03:00:00Z", attachments: [disposalAttachment] });
    const view = mount();
    expect(screen.getByText("Disetujui")).toBeTruthy();
    expect(screen.getByText("Direktur")).toBeTruthy();
    view.unmount();
    show({ status: "CANCELLED", cancelled_by: "Operator", cancelled_at: "2026-12-02T03:00:00Z", cancel_reason: "Salah input" });
    mount();
    expect(screen.getByText("Dibatalkan")).toBeTruthy();
    expect(screen.getByText("Alasan pembatalan: Salah input")).toBeTruthy();
});

it("confirms the approval with the quantity, sends the version, and shows the toast (AC134, AC136)", async () => {
    const { store } = mount();
    fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Setujui pemusnahan PMS-202612-00001? Stok Gudang Reject berkurang 4.")).toBeTruthy();
    expect(approve.mutateAsync).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Setujui" }));
    await waitFor(() => expect(approve.mutateAsync).toHaveBeenCalledWith({ expected_version: 3 }));
    await waitFor(() => expect(store.get(notificationAtom).message).toBe("Pemusnahan disetujui"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("keeps Setujui visible without an attachment and shows the refusal in the dialog (AC135)", async () => {
    show({ attachments: [] });
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Unggah minimal satu lampiran bukti sebelum menyetujui")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Setujui" }));
    expect(approve.mutateAsync).not.toHaveBeenCalled();
});

it("shows the server refusal for a missing attachment, a stale version, and a frozen Gudang in the dialog", async () => {
    const refusals: Array<[ApiClientError, string]> = [
        [new ApiClientError(400, "x", { code: "STOCK_DISPOSAL_ATTACHMENT_REQUIRED" }), "Unggah minimal satu lampiran bukti sebelum menyetujui"],
        [new ApiClientError(409, "x", { code: "STALE_VERSION" }), "Dokumen berubah. Muat ulang."],
        [new ApiClientError(409, "Gudang sedang dibekukan opname.", { code: "STOCK_WAREHOUSE_FROZEN" }), "Gudang sedang dibekukan opname."],
    ];
    for (const [error, text] of refusals) {
        approve = mutation(vi.fn().mockRejectedValue(error));
        const view = mount();
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Setujui" }));
        expect(await within(screen.getByRole("dialog")).findByText(text)).toBeTruthy();
        view.unmount();
    }
});

it("cancels with a required reason in a destructive dialog (AC135)", async () => {
    const { store } = mount();
    fireEvent.click(screen.getByRole("button", { name: "Batalkan" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Batalkan Pemusnahan" });
    expect(confirm.className).toContain("destructive");
    fireEvent.click(confirm);
    expect(await within(dialog).findByText("Alasan wajib diisi")).toBeTruthy();
    expect(cancel.mutateAsync).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText(/Alasan/), { target: { value: "Salah input" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Batalkan Pemusnahan" }));
    await waitFor(() => expect(cancel.mutateAsync).toHaveBeenCalledWith({ expected_version: 3, reason: "Salah input" }));
    await waitFor(() => expect(store.get(notificationAtom).message).toBe("Pemusnahan dibatalkan"));
});

it("lists the attachments and downloads one in a tab opened by the click", async () => {
    mocks.download.mockResolvedValue(undefined);
    const tab = { close: vi.fn() } as unknown as Window;
    const open = vi.spyOn(window, "open").mockReturnValue(tab);
    mount();
    expect(screen.getByText(/Foto bukti — bukti.pdf/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
    expect(open).toHaveBeenCalledWith("", "_blank");
    await waitFor(() => expect(mocks.download).toHaveBeenCalledWith("dsp-1", "att-1", tab));
    open.mockRestore();
});

it("uploads a chosen file while the document waits and refuses a bad file before the request (AC134)", async () => {
    const submit = vi.fn().mockResolvedValue({ sent: true });
    mocks.upload.mockReturnValue({ ...idleUpload, submit });
    const { store } = mount();
    expect(screen.getByRole("button", { name: "Unggah Lampiran" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Lampiran"), { target: { files: [new File(["x"], "catatan.txt", { type: "text/plain" })] } });
    expect(await screen.findByText("File harus PDF, JPEG, PNG, atau WebP.")).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
    const file = new File(["%PDF"], "bukti.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("Lampiran"), { target: { files: [file] } });
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ file, title: "bukti.pdf" }));
    await waitFor(() => expect(store.get(notificationAtom).message).toBe("Lampiran diunggah"));
});

it("shows an empty attachment section, the loading skeleton, and the load failure with a retry", () => {
    show({ attachments: [] });
    const view = mount();
    expect(screen.getByText("Tidak ada lampiran.")).toBeTruthy();
    mocks.detail.mockReturnValue({ isLoading: true, data: undefined, refetch: vi.fn() });
    view.rerender(<Provider store={view.store}><DisposalDetailScreen slug="dsp-1" /></Provider>);
    expect(screen.queryByText("Tidak ada lampiran.")).toBeNull();
    const refetch = vi.fn();
    mocks.detail.mockReturnValue({ isLoading: false, data: undefined, refetch });
    view.rerender(<Provider store={view.store}><DisposalDetailScreen slug="dsp-1" /></Provider>);
    expect(screen.getByText("Pemusnahan gagal dimuat. Coba lagi.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
    expect(refetch).toHaveBeenCalledOnce();
});
