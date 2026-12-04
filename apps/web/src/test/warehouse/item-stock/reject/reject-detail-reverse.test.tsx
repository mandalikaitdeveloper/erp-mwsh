/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RejectDetailScreen } from "@/features/warehouse/item-stock/reject/components/reject-detail-screen";
const mocks = vi.hoisted(() => ({ useRejectDetail: vi.fn(), useActionReverseReject: vi.fn(), has: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/reject/use.reject", () => mocks);
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: mocks.has }) }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));
it("shows the action only for an eligible document and permission", () => {
    const document = { slug: "reject-1", document_number: "IRJ-1", status: "POSTED", operation: "RECLASSIFY", version: 1, item: { sku: "FG-1", name: "Item" }, location: { name: "Gudang" }, occurred_on: "2026-12-01", posted_at: new Date(), qty: 4, created_by: "Operator", reason: "Rusak", notes: null, balances: { good: { before: 10, after: 6 }, reject: { before: 0, after: 4 } }, reversal_of: null, reversed_by: null, attachments: [] };
    mocks.useRejectDetail.mockReturnValue({ data: { document } });
    mocks.useActionReverseReject.mockReturnValue({ status: "idle" });
    mocks.has.mockReturnValue(true);
    const view = render(<RejectDetailScreen slug="reject-1" />);
    expect(screen.getByRole("button", { name: "Balik Dokumen" })).toBeTruthy();
    for (const change of [{ status: "REVERSED" }, { operation: "REVERSAL" }, { reversed_by: { slug: "r", document_number: "IRR-1" } }]) {
        mocks.useRejectDetail.mockReturnValue({ data: { document: { ...document, ...change } } });
        view.rerender(<RejectDetailScreen slug="reject-1" />);
        expect(screen.queryByRole("button", { name: "Balik Dokumen" })).toBeNull();
    }
    mocks.useRejectDetail.mockReturnValue({ data: { document } });
    mocks.has.mockReturnValue(false);
    view.rerender(<RejectDetailScreen slug="reject-1" />);
    expect(screen.queryByRole("button", { name: "Balik Dokumen" })).toBeNull();
});

it("keeps the uncertain notice above the facts after the dialog closes", async () => {
    const { fireEvent, within } = await import("@testing-library/react");
    const document = { slug: "reject-1", document_number: "IRJ-1", status: "POSTED", operation: "RECLASSIFY", version: 1, item: { sku: "FG-1", name: "Item" }, location: { name: "Gudang" }, occurred_on: "2026-12-01", posted_at: new Date(), qty: 4, created_by: "Operator", reason: "Rusak", notes: null, balances: { good: { before: 10, after: 6 }, reject: { before: 0, after: 4 } }, reversal_of: null, reversed_by: null, attachments: [] };
    mocks.useRejectDetail.mockReturnValue({ data: { document }, refetch: vi.fn() });
    mocks.useActionReverseReject.mockReturnValue({ status: "uncertain", isSaving: false, resending: false, canResend: true, attempt: { payload: { reason: "Salah", expected_version: 1 } }, firstSendFailure: null, postReplayRejection: null });
    mocks.has.mockReturnValue(true);
    render(<RejectDetailScreen slug="reject-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    const confirmation = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
    fireEvent.click(within(confirmation).getByRole("button", { name: "Tutup" }));
    const notice = await screen.findByText("Pembalikan IRJ-1 belum dipastikan. Muat ulang halaman untuk memastikan.");
    expect(notice.compareDocumentPosition(screen.getByText("Tanggal Kejadian")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Muat Ulang" })).toBeTruthy();
});


it("discards an uncertain attempt when reload confirms reversal", async () => {
    const { fireEvent, waitFor } = await import("@testing-library/react");
    const document = { slug: "reject-1", document_number: "IRJ-1", status: "POSTED", operation: "RECLASSIFY", version: 1, item: { sku: "FG-1", name: "Item" }, location: { name: "Gudang" }, occurred_on: "2026-12-01", posted_at: new Date(), qty: 4, created_by: "Operator", reason: "Rusak", notes: null, balances: { good: { before: 10, after: 6 }, reject: { before: 0, after: 4 } }, reversal_of: null, reversed_by: null, attachments: [] };
    const discard = vi.fn();
    const refetch = vi.fn().mockResolvedValue({ data: { document: { ...document, status: "REVERSED", reversed_by: { slug: "reverse-1", document_number: "IRR-1" } } } });
    mocks.useRejectDetail.mockReturnValue({ data: { document }, refetch });
    mocks.useActionReverseReject.mockReturnValue({ status: "uncertain", discard });
    mocks.has.mockReturnValue(true);
    render(<RejectDetailScreen slug="reject-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(discard).toHaveBeenCalledOnce());
});

it("disables Periksa Data during refetch and shows a refetch failure", async () => {
    const { fireEvent, act } = await import("@testing-library/react");
    const document = { slug: "reject-1", document_number: "IRJ-1", status: "POSTED", operation: "RECLASSIFY", version: 1, item: { sku: "FG-1", name: "Item" }, location: { name: "Gudang" }, occurred_on: "2026-12-01", posted_at: new Date(), qty: 4, created_by: "Operator", reason: "Rusak", notes: null, balances: { good: { before: 10, after: 6 }, reject: { before: 0, after: 4 } }, reversal_of: null, reversed_by: null, attachments: [] };
    let finish: (value: { isError: boolean }) => void = () => undefined;
    const refetch = vi.fn(() => new Promise<{ isError: boolean }>((resolve) => { finish = resolve; }));
    mocks.useRejectDetail.mockReturnValue({ data: { document }, refetch });
    mocks.useActionReverseReject.mockReturnValue({ status: "uncertain", isSaving: false, resending: false, canResend: true, attempt: { payload: { reason: "Rusak", expected_version: 1 } }, firstSendFailure: null, postReplayRejection: null });
    mocks.has.mockReturnValue(true);
    render(<RejectDetailScreen slug="reject-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    const check = screen.getByRole("button", { name: "Periksa Data" });
    fireEvent.click(check);
    expect((check as HTMLButtonElement).disabled).toBe(true);
    expect(refetch).toHaveBeenCalledOnce();
    await act(async () => finish({ isError: true }));
    expect(await screen.findByText("Data terbaru gagal dimuat. Coba lagi.")).toBeTruthy();
    expect((check as HTMLButtonElement).disabled).toBe(false);
});

it.each(["close", "resend"])("clears the check error after %s", async (action) => {
    const { fireEvent, within, waitFor } = await import("@testing-library/react");
    const document = { slug: "reject-1", document_number: "IRJ-1", status: "POSTED", operation: "RECLASSIFY", version: 1, item: { sku: "FG-1", name: "Item" }, location: { name: "Gudang" }, occurred_on: "2026-12-01", posted_at: new Date(), qty: 4, created_by: "Operator", reason: "Rusak", notes: null, balances: { good: { before: 10, after: 6 }, reject: { before: 0, after: 4 } }, reversal_of: null, reversed_by: null, attachments: [] };
    const refetch = vi.fn().mockResolvedValue({ isError: true });
    mocks.useRejectDetail.mockReturnValue({ data: { document }, refetch });
    mocks.useActionReverseReject.mockReturnValue({ status: "uncertain", isSaving: false, resending: false, canResend: true, resend: vi.fn().mockResolvedValue({ sent: true }), attempt: { payload: { reason: "Rusak", expected_version: 1 } }, firstSendFailure: null, postReplayRejection: null });
    mocks.has.mockReturnValue(true);
    render(<RejectDetailScreen slug="reject-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
    await screen.findByText("Data terbaru gagal dimuat. Coba lagi.");
    if (action === "close") {
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        const dialog = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
        fireEvent.click(within(dialog).getByRole("button", { name: "Tutup" }));
    } else fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(screen.queryByText("Data terbaru gagal dimuat. Coba lagi.")).toBeNull());
});


it("keeps the document and check error after a failed refetch retains data", async () => {
    const { fireEvent, waitFor } = await import("@testing-library/react");
    const document = { slug: "reject-1", document_number: "IRJ-1", status: "POSTED", operation: "RECLASSIFY", version: 1, item: { sku: "FG-1", name: "Item" }, location: { name: "Gudang" }, occurred_on: "2026-12-01", posted_at: new Date(), qty: 4, created_by: "Operator", reason: "Rusak", notes: null, balances: { good: { before: 10, after: 6 }, reject: { before: 0, after: 4 } }, reversal_of: null, reversed_by: null, attachments: [] };
    const refetch = vi.fn().mockResolvedValue({ isError: true });
    mocks.useRejectDetail.mockReturnValue({ data: { document }, refetch });
    mocks.useActionReverseReject.mockReturnValue({ status: "uncertain", isSaving: false, resending: false, canResend: true, error: null, attempt: { payload: { reason: "Rusak", expected_version: 1 } } });
    mocks.has.mockReturnValue(true);
    const view = render(<RejectDetailScreen slug="reject-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
    await screen.findByText("Data terbaru gagal dimuat. Coba lagi.");
    mocks.useRejectDetail.mockReturnValue({ data: { document }, refetch, isError: true });
    view.rerender(<RejectDetailScreen slug="reject-1" />);
    await waitFor(() => expect(screen.getByText("Data terbaru gagal dimuat. Coba lagi.")).toBeTruthy());
    expect(screen.getByText("IRJ-1", { selector: "h1" })).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
});
