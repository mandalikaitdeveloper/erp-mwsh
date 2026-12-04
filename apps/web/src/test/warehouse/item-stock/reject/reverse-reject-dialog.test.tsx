/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { useActionReverseReject } from "@/features/warehouse/item-stock/reject/use.reject";
import { ReverseRejectDialog } from "@/features/warehouse/item-stock/reject/components/reverse-reject-dialog";

function mockOutcome(value: object): ReturnType<typeof useActionReverseReject> {
    // reason: these component tests provide only the outcome fields they exercise.
    return value as unknown as ReturnType<typeof useActionReverseReject>;
}

it("requires a reason before sending the document version", async () => {
    const submit = vi.fn().mockResolvedValue({ sent: true });
    const outcome = { status: "idle", isSaving: false, resending: false, canResend: false, submit, resend: vi.fn(), error: null, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn() };
    render(<ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={mockOutcome(outcome)} onClose={vi.fn()} onCheck={vi.fn()} />);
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
    render(<ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={mockOutcome(outcome)} onClose={onClose} onCheck={vi.fn()} />);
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
    render(<ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={mockOutcome(outcome)} onClose={vi.fn()} onCheck={vi.fn()} />);
    expect(await screen.findByText(expected)).toBeTruthy();
});

it("resends the original body, key, and expected version after a lost answer", async () => {
    const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
    const { Provider, createStore } = await import("jotai");
    const { useActionReverseReject } = await import("@/features/warehouse/item-stock/reject/use.reject");
    const service = await import("@/features/warehouse/item-stock/reject/reject.service");
    const { ApiOutcomeUnknownError } = await import("@/lib/api");
    const { ResponseItemStockRejectSchema } = await import("@erp/shared/warehouse/item-stock/reject/reject.schema");
    const answer = ResponseItemStockRejectSchema.parse({ document: { slug: "reject-1", document_number: "IRJ-1", status: "POSTED", operation: "RECLASSIFY", version: 3, item: { id: "item-1", sku: "FG-1", name: "Item" }, location: { slug: "gudang", name: "Gudang" }, occurred_on: "2026-12-01", posted_at: "2026-12-02T01:00:00Z", qty: 4, reason: "Salah", notes: null, created_by: "Operator", balances: { good: { before: 10, after: 6 }, reject: { before: 0, after: 4 } }, reversal_of: null, reversed_by: null, attachments: [] }, replayed: true });
    const reverse = vi.spyOn(service, "reverse").mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("lost"))).mockResolvedValueOnce(answer);
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } });
    function Harness() {
        const outcome = useActionReverseReject("reject-1");
        return <ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={outcome} onClose={vi.fn()} onCheck={vi.fn()} />;
    }
    render(<Provider store={createStore()}><QueryClientProvider client={client}><Harness /></QueryClientProvider></Provider>);
    fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Salah" } });
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(reverse).toHaveBeenCalledTimes(2));
    expect(reverse.mock.calls[0][1]).toEqual(reverse.mock.calls[1][1]);
    expect(reverse.mock.calls[0][1]).toMatchObject({ reason: "Salah", expected_version: 3, idempotency_key: expect.any(String) });
    reverse.mockRestore();
});


it("keeps the dialog open when a send is blocked", async () => {
    const onClose = vi.fn();
    const outcome = { status: "idle", isSaving: false, resending: false, canResend: false, submit: vi.fn().mockResolvedValue({ sent: false }), resend: vi.fn(), error: null, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn() };
    render(<ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={mockOutcome(outcome)} onClose={onClose} onCheck={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    await waitFor(() => expect(outcome.submit).toHaveBeenCalledOnce());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
});

it("shows the rate limit toast and a resend rejection", async () => {
    const { Provider, createStore } = await import("jotai");
    const { errorAtom } = await import("@/shared/store");
    const { ApiClientError } = await import("@/lib/api");
    const store = createStore();
    const error = new ApiClientError(429, "Too many requests");
    const outcome = { status: "uncertain", isSaving: false, resending: false, canResend: true, submit: vi.fn(), resend: vi.fn(), error, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn() };
    const view = render(<Provider store={store}><ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={mockOutcome({ ...outcome, error: null })} onClose={vi.fn()} onCheck={vi.fn()} /></Provider>);
    view.rerender(<Provider store={store}><ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={mockOutcome(outcome)} onClose={vi.fn()} onCheck={vi.fn()} /></Provider>);
    await waitFor(() => expect(store.get(errorAtom).message).toBe("Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi."));
    const rejection = new ApiClientError(409, "stale", { code: "STALE_VERSION" });
    view.rerender(<Provider store={store}><ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={mockOutcome({ ...outcome, error: rejection, postReplayRejection: { key: "retry", error: rejection } })} onClose={vi.fn()} onCheck={vi.fn()} /></Provider>);
    expect(await screen.findByText("Dokumen berubah. Muat ulang.")).toBeTruthy();
});


it("shows a success toast after reversal", async () => {
    const { Provider, createStore } = await import("jotai");
    const { notificationAtom } = await import("@/shared/store");
    const store = createStore();
    const outcome = { status: "idle", isSaving: false, resending: false, canResend: false, submit: vi.fn().mockResolvedValue({ sent: true }), resend: vi.fn(), error: null, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn() };
    render(<Provider store={store}><ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={mockOutcome(outcome)} onClose={vi.fn()} onCheck={vi.fn()} /></Provider>);
    fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    await waitFor(() => expect(store.get(notificationAtom).message).toBe("Dokumen reject dibalik"));
});

it("shows an unmapped validation detail in an alert", async () => {
    const { ApiClientError } = await import("@/lib/api");
    const error = new ApiClientError(422, "Validasi gagal", { details: [{ path: ["expected_version"], message: "Versi tidak valid." }] });
    const outcome = { status: "failure", isSaving: false, resending: false, canResend: false, submit: vi.fn(), resend: vi.fn(), error, attempt: null, firstSendFailure: { key: "validation", error }, postReplayRejection: null, acknowledge: vi.fn() };
    render(<ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={mockOutcome(outcome)} onClose={vi.fn()} onCheck={vi.fn()} />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Versi tidak valid.");
    expect(screen.getByLabelText(/Alasan/).getAttribute("aria-invalid")).not.toBe("true");
});

it("does not close on Escape while a send is running", async () => {
    const onClose = vi.fn();
    const outcome = { status: "saving", isSaving: true, resending: false, canResend: false, submit: vi.fn(), resend: vi.fn(), error: null, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn() };
    render(<ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={mockOutcome(outcome)} onClose={onClose} onCheck={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.getByRole("dialog")).toBe(dialog));
    expect(onClose).not.toHaveBeenCalled();
});


it("shows the session change notice for an uncertain outcome", async () => {
    const { ApiOutcomeUnknownError } = await import("@/lib/api");
    const error = new ApiOutcomeUnknownError("identity", new Error("changed"));
    const outcome = { status: "uncertain", isSaving: false, resending: false, canResend: false, error, attempt: null };
    render(<ReverseRejectDialog documentNumber="IRJ-1" version={1} outcome={mockOutcome(outcome)} onClose={vi.fn()} onCheck={vi.fn()} />);
    expect(screen.getByText("Sesi berubah. Muat ulang halaman.")).toBeTruthy();
});

it.each([[404, "Dokumen tidak ditemukan."]])("shows uncertain refusal %s", async (status, text) => {
    const { ApiClientError } = await import("@/lib/api");
    const error = new ApiClientError(status, text, { code: "STOCK_DOCUMENT_NOT_FOUND" });
    const outcome = { status: "uncertain", isSaving: false, resending: false, canResend: false, error, attempt: null };
    render(<ReverseRejectDialog documentNumber="IRJ-1" version={1} outcome={mockOutcome(outcome)} onClose={vi.fn()} onCheck={vi.fn()} />);
    expect(screen.getByText(text)).toBeTruthy();
});

it("shows a non API first-send failure", () => {
    const outcome = { status: "failure", isSaving: false, resending: false, error: new Error("failed"), attempt: null };
    render(<ReverseRejectDialog documentNumber="IRJ-1" version={1} outcome={mockOutcome(outcome)} onClose={vi.fn()} onCheck={vi.fn()} />);
    expect(screen.getByText("Pembalikan belum tersimpan. Coba lagi.")).toBeTruthy();
});

it("does not repeat a rate toast when the dialog remounts", async () => {
    const { Provider, createStore } = await import("jotai");
    const { errorAtom } = await import("@/shared/store");
    const { ApiClientError } = await import("@/lib/api");
    const store = createStore();
    const initial = { status: "uncertain", isSaving: false, resending: false, error: null, attempt: null };
    const error = new ApiClientError(429, "rate");
    const dialog = (value: object) => <Provider store={store}><ReverseRejectDialog documentNumber="IRJ-1" version={1} outcome={mockOutcome(value)} onClose={vi.fn()} onCheck={vi.fn()} /></Provider>;
    const view = render(dialog(initial));
    view.rerender(dialog({ ...initial, error }));
    await waitFor(() => expect(store.get(errorAtom).message).toContain("Terlalu banyak"));
    view.unmount();
    store.set(errorAtom, { message: "" });
    render(dialog({ ...initial, error }));
    expect(store.get(errorAtom).message).toBe("");
});

it("keeps reversal open and shows the frozen warehouse message", async () => { const { ApiClientError } = await import("@/lib/api"); const error = new ApiClientError(409, "Gudang sedang stock opname SO-001.", { code: "STOCK_WAREHOUSE_FROZEN" }); const outcome = { status: "failure", isSaving: false, resending: false, canResend: false, submit: vi.fn(), resend: vi.fn(), attempt: null, firstSendFailure: { key: "key", error }, postReplayRejection: null, acknowledge: vi.fn() }; render(<ReverseRejectDialog documentNumber="IRJ-1" version={3} outcome={mockOutcome(outcome)} onClose={vi.fn()} onCheck={vi.fn()} />); expect(await screen.findByText(error.message)).toBeTruthy(); expect(screen.getByRole("dialog")).toBeTruthy(); });
