/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RejectDetailScreen } from "@/features/warehouse/item-stock/reject/components/reject-detail-screen";

const hooks = vi.hoisted(() => ({
    useRejectDetail: vi.fn(),
    downloadRejectAttachment: vi.fn(),
    useActionReverseReject: vi.fn(() => ({
        status: "idle", isSaving: false, resending: false, canResend: false,
        submit: vi.fn(), resend: vi.fn(), error: null, attempt: null,
        firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn(),
    })),
}));
vi.mock("@/features/warehouse/item-stock/reject/use.reject", () => hooks);
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));

it("shows facts, balances, related document, and no attachment actions", () => {
    hooks.useRejectDetail.mockReturnValue({ isLoading: false, isError: false, data: { document: {
        slug: "reject-1", document_number: "IRJ-202612-00001", status: "POSTED", item: { sku: "FG-1", name: "Item" },
        location: { name: "Gudang" }, occurred_on: "2026-12-01", posted_at: new Date("2026-12-02T02:00:00Z"), qty: 4,
        created_by: "Operator", reason: "Rusak", notes: null, balances: { good: { before: 10, after: 6 }, reject: { before: 0, after: 4 } },
        reversal_of: null, reversed_by: { slug: "reverse-1", document_number: "IRR-202612-00001" }, attachments: [],
    } } });
    render(<RejectDetailScreen slug="reject-1" />);
    for (const text of ["IRJ-202612-00001", "Tanggal Kejadian", "2026-12-01", "Waktu Posting", "Jumlah Reject", "Dibuat Oleh", "GOOD 10 ke 6", "REJECT 0 ke 4", "Tidak ada lampiran."]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("link", { name: "IRR-202612-00001" }).getAttribute("href")).toContain("reverse-1");
    expect(screen.queryByRole("button", { name: /unggah|hapus/i })).toBeNull();
});

it("shows the load failure", () => {
    hooks.useRejectDetail.mockReturnValue({ isLoading: false, isError: true });
    render(<RejectDetailScreen slug="reject-1" />);
    expect(screen.getByText("Dokumen reject gagal dimuat. Coba lagi.")).toBeTruthy();
});

it("opens a download tab for an attachment", () => {
    hooks.useRejectDetail.mockReturnValue({ isLoading: false, isError: false, data: { document: {
        slug: "reject-1", document_number: "IRJ-1", status: "POSTED", item: { sku: "FG-1", name: "Item" },
        location: { name: "Gudang" }, occurred_on: "2026-12-01", posted_at: new Date("2026-12-02T02:00:00Z"), qty: 4,
        created_by: "Operator", reason: "Rusak", notes: null, balances: { good: { before: 10, after: 6 }, reject: { before: 0, after: 4 } },
        reversal_of: null, reversed_by: null, attachments: [{ slug: "file-1", title: "Bukti", original_name: "bukti.pdf", size_bytes: 100 }],
    } } });
    const tab = {};
    vi.spyOn(window, "open").mockReturnValue(tab as Window);
    hooks.downloadRejectAttachment.mockResolvedValue(undefined);
    render(<RejectDetailScreen slug="reject-1" />);
    expect(screen.getByText(/bukti.pdf/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
    expect(hooks.downloadRejectAttachment).toHaveBeenCalledWith("reject-1", "file-1", tab);
    vi.restoreAllMocks();
});
