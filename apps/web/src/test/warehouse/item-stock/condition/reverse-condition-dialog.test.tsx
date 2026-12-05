/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ResponseItemStockConditionSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import type { useActionReverseCondition } from "@/features/warehouse/item-stock/condition/use.condition";
import { ReverseConditionDialog } from "@/features/warehouse/item-stock/condition/components/reverse-condition-dialog";
import { conditionDocument } from "./condition-fixtures";

function mockOutcome(value: object): ReturnType<typeof useActionReverseCondition> {
    // reason: these component tests provide only the outcome fields they exercise.
    return value as unknown as ReturnType<typeof useActionReverseCondition>;
}
const idle = { status: "idle", isSaving: false, resending: false, canResend: false, submit: vi.fn(), resend: vi.fn(), error: null, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn() };
const dialog = (outcome: object, extra: object = {}) => <ReverseConditionDialog documentNumber="IRR-1" version={3} drainedCondition="RETURN" outcome={mockOutcome(outcome)} onClose={vi.fn()} onCheck={vi.fn()} {...extra} />;

it("keeps the default emphasis on the confirmation, because a reversal deletes nothing (ui.md S7b)", () => {
    render(dialog({ ...idle }));
    expect(screen.getByRole("button", { name: "Balik Dokumen" }).className).not.toContain("bg-destructive");
});

it("requires a reason before sending the document version", async () => {
    const submit = vi.fn().mockResolvedValue({ sent: true });
    render(dialog({ ...idle, submit }));
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    expect(await screen.findByText(/alasan/i, { selector: "p" })).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ reason: "Rusak", expected_version: 3 }));
});

it("keeps an uncertain attempt read-only and asks before closing", async () => {
    const onClose = vi.fn();
    const outcome = { status: "uncertain", isSaving: false, resending: false, canResend: true, resend: vi.fn().mockResolvedValue({ sent: true }), submit: vi.fn(), attempt: { payload: { reason: "Rusak", expected_version: 3 } }, firstSendFailure: null, postReplayRejection: null };
    render(dialog(outcome, { onClose }));
    expect(screen.getByLabelText(/Alasan/).hasAttribute("readonly")).toBe(true);
    expect(screen.getByText(/Server belum memberi jawaban/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Periksa Data" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
});

it("shows the low-Sisa refusal with the condition of the document and the Sisa of the details (AC131)", async () => {
    const { ApiClientError } = await import("@/lib/api");
    const error = new ApiClientError(400, "Saldo RETURN di gudang ini 1.", { code: "STOCK_INSUFFICIENT", details: [{ on_hand_qty: 1, reserved_qty: 0, available_qty: 1 }] });
    render(dialog({ ...idle, status: "failure", firstSendFailure: { key: "key", error } }));
    expect(await screen.findByText("Tidak dapat dibalik: sisa Return tidak cukup (Sisa: 1)")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
});

it("names Reject in the refusal of a Reject move", async () => {
    const { ApiClientError } = await import("@/lib/api");
    const error = new ApiClientError(400, "x", { code: "STOCK_INSUFFICIENT", details: [{ on_hand_qty: 2, reserved_qty: 2, available_qty: 0 }] });
    render(dialog({ ...idle, status: "failure", firstSendFailure: { key: "key", error } }, { drainedCondition: "REJECT" }));
    expect(await screen.findByText("Tidak dapat dibalik: sisa Reject tidak cukup (Sisa: 0)")).toBeTruthy();
});

it.each([
    [409, "STALE_VERSION", "Dokumen berubah. Muat ulang."],
    [409, "STOCK_DOCUMENT_REVERSED", "Dokumen ini sudah dibalik. Muat ulang."],
    [400, "STOCK_LOCATION_INVALID", "Gudang pada dokumen ini ada di Sampah. Pulihkan gudang lebih dulu, lalu balik dokumen."],
    [404, "STOCK_ITEM_NOT_FOUND", "Item pada dokumen ini ada di Sampah. Pulihkan item lebih dulu, lalu balik dokumen."],
])("shows the refusal for %s %s", async (status, code, expected) => {
    const { ApiClientError } = await import("@/lib/api");
    const error = new ApiClientError(status, "server text", { code });
    render(dialog({ ...idle, status: "failure", firstSendFailure: { key: "key", error } }));
    expect(await screen.findByText(expected)).toBeTruthy();
});

it("resends the original body, key, and expected version after a lost answer", async () => {
    const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
    const { Provider, createStore } = await import("jotai");
    const { useActionReverseCondition } = await import("@/features/warehouse/item-stock/condition/use.condition");
    const service = await import("@/features/warehouse/item-stock/condition/condition.service");
    const { ApiOutcomeUnknownError } = await import("@/lib/api");
    const answer = ResponseItemStockConditionSchema.parse({ document: conditionDocument({ version: 3 }), replayed: true });
    const reverse = vi.spyOn(service, "reverse").mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("lost"))).mockResolvedValueOnce(answer);
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } });
    function Harness() {
        const outcome = useActionReverseCondition("cond-1");
        return <ReverseConditionDialog documentNumber="IRR-1" version={3} drainedCondition="RETURN" outcome={outcome} onClose={vi.fn()} onCheck={vi.fn()} />;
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
    const outcome = { ...idle, submit: vi.fn().mockResolvedValue({ sent: false }) };
    render(dialog(outcome, { onClose }));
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
    const wrap = (value: object) => <Provider store={store}>{dialog(value)}</Provider>;
    const view = render(wrap({ ...outcome, error: null }));
    view.rerender(wrap(outcome));
    await waitFor(() => expect(store.get(errorAtom).message).toBe("Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi."));
    const rejection = new ApiClientError(409, "stale", { code: "STALE_VERSION" });
    view.rerender(wrap({ ...outcome, error: rejection, postReplayRejection: { key: "retry", error: rejection } }));
    expect(await screen.findByText("Dokumen berubah. Muat ulang.")).toBeTruthy();
});

it("shows a success toast after reversal", async () => {
    const { Provider, createStore } = await import("jotai");
    const { notificationAtom } = await import("@/shared/store");
    const store = createStore();
    render(<Provider store={store}>{dialog({ ...idle, submit: vi.fn().mockResolvedValue({ sent: true }) })}</Provider>);
    fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    await waitFor(() => expect(store.get(notificationAtom).message).toBe("Dokumen kondisi dibalik"));
});

it("shows an unmapped validation detail in an alert", async () => {
    const { ApiClientError } = await import("@/lib/api");
    const error = new ApiClientError(422, "Validasi gagal", { details: [{ path: ["expected_version"], message: "Versi tidak valid." }] });
    render(dialog({ ...idle, status: "failure", error, firstSendFailure: { key: "validation", error } }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Versi tidak valid.");
    expect(screen.getByLabelText(/Alasan/).getAttribute("aria-invalid")).not.toBe("true");
});

it("does not close on Escape while a send is running", async () => {
    const onClose = vi.fn();
    render(dialog({ ...idle, status: "saving", isSaving: true }, { onClose }));
    const open = screen.getByRole("dialog");
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.getByRole("dialog")).toBe(open));
    expect(onClose).not.toHaveBeenCalled();
});

it("shows the session change notice for an uncertain outcome", async () => {
    const { ApiOutcomeUnknownError } = await import("@/lib/api");
    const error = new ApiOutcomeUnknownError("identity", new Error("changed"));
    render(dialog({ status: "uncertain", isSaving: false, resending: false, canResend: false, error, attempt: null }));
    expect(screen.getByText("Sesi berubah. Muat ulang halaman.")).toBeTruthy();
});

it("shows a non API first-send failure", () => {
    render(dialog({ status: "failure", isSaving: false, resending: false, error: new Error("failed"), attempt: null }));
    expect(screen.getByText("Pembalikan belum tersimpan. Coba lagi.")).toBeTruthy();
});

it("keeps reversal open and shows the frozen warehouse message", async () => {
    const { ApiClientError } = await import("@/lib/api");
    const error = new ApiClientError(409, "Gudang sedang stock opname SO-001.", { code: "STOCK_WAREHOUSE_FROZEN" });
    render(dialog({ ...idle, status: "failure", firstSendFailure: { key: "key", error } }));
    expect(await screen.findByText(error.message)).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
});
