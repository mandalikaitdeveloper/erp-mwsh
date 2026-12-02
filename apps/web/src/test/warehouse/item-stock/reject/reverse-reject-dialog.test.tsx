/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { useActionReverseReject } from "@/features/warehouse/item-stock/reject/use.reject";
import { ReverseRejectDialog } from "@/features/warehouse/item-stock/reject/components/reverse-reject-dialog";

it("requires a reason before sending the document version", async () => {
    const submit = vi.fn().mockResolvedValue({ sent: true });
    const outcome = { status: "idle", isSaving: false, resending: false, canResend: false, submit, resend: vi.fn(), error: null, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn() };
    render(<ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={outcome as unknown as ReturnType<typeof useActionReverseReject>} onClose={vi.fn()} onCheck={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    expect(await screen.findByText(/alasan/i, { selector: "p" })).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ reason: "Rusak", expected_version: 3 }));
});

it("keeps an uncertain attempt read-only and asks before closing", async () => {
    const resend = vi.fn().mockResolvedValue({ sent: true });
    const onClose = vi.fn();
    const outcome = { status: "uncertain", isSaving: false, resending: false, canResend: true, resend, submit: vi.fn(), attempt: { payload: { reason: "Rusak", expected_version: 3 } }, firstSendFailure: null, postReplayRejection: null };
    render(<ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={outcome as unknown as ReturnType<typeof useActionReverseReject>} onClose={onClose} onCheck={vi.fn()} />);
    expect(screen.getByLabelText(/Alasan/).hasAttribute("readonly")).toBe(true);
    expect(screen.getByText(/Server belum memberi jawaban/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Periksa Data" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
});

it.each([
    [409, "STALE_VERSION", "Dokumen berubah. Muat ulang."],
    [409, "STOCK_DOCUMENT_REVERSED", "Dokumen ini sudah dibalik. Muat ulang."],
    [400, "STOCK_INSUFFICIENT", "Saldo REJECT tidak cukup."],
    [400, "STOCK_LOCATION_INVALID", "Gudang pada dokumen ini ada di Sampah. Pulihkan gudang lebih dulu, lalu balik dokumen."],
    [404, "STOCK_ITEM_NOT_FOUND", "Item pada dokumen ini ada di Sampah. Pulihkan item lebih dulu, lalu balik dokumen."],
])("shows the refusal for %s %s", async (status, code, expected) => {
    const { ApiClientError } = await import("@/lib/api");
    const error = new ApiClientError(status, "Saldo REJECT tidak cukup.", { code });
    const outcome = { status: "failure", isSaving: false, resending: false, canResend: false, submit: vi.fn(), resend: vi.fn(), attempt: null, firstSendFailure: { key: "key", error }, postReplayRejection: null, acknowledge: vi.fn() };
    render(<ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={outcome as unknown as ReturnType<typeof useActionReverseReject>} onClose={vi.fn()} onCheck={vi.fn()} />);
    expect(await screen.findByText(expected)).toBeTruthy();
});
