// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { ReactNode } from "react";
import { ApiOutcomeUnknownError, ApiClientError } from "@/lib/api";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { purchaseOrderCommandIdentity, type PurchaseOrderCommand, type PurchaseOrderCommandTarget } from "@/features/purchase/po/use.po-command";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const approveMock = vi.fn();
const previewMock = vi.fn();
const detailMock = vi.fn();
const getRatesMock = vi.fn();
const notifyMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    approvePurchaseOrder: (...args: unknown[]) => approveMock(...args),
    getPurchaseOrderApprovalPreview: (...args: unknown[]) => previewMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => ({
    getRates: (...args: unknown[]) => getRatesMock(...args),
}));
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => notifyMock };
});

import { ApproveDialog } from "@/features/purchase/po/components/actions/approve-dialog";
import { buildPurchaseOrder } from "../fixtures";
import { attachFile, attachSignedPdf, fileOfSize, signedPdf, stubObjectUrls } from "./signed-document-file";

// The approve needs the signed document (BR2): attach one, then wait until the preview lets "Setujui" through.
const ready = async () => {
    attachSignedPdf();
    await waitFor(() => expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(false));
};

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const pending = { ...buildPurchaseOrder({ status: "PENDING_APPROVAL", currency: "USD", items: [{ rmSlug: "rm-a", qty: 10, price: 3 }] }), version: 2 };
const masterRates = { id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: { USD: 16245, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: new Date("2026-10-12T01:00:00.000Z"), stale: false };
const preview = {
    version: 2, currency: "USD", exchange_rate: 16000, exchange_rate_history_id: "snap-1", fetched_at: new Date("2026-10-12T01:00:00.000Z"), stale: false,
    subtotal_amount: 30, subtotal_amount_idr: 480000, total_amount: 30, total_amount_idr: 480000, supplier_payable_amount: 30, supplier_payable_amount_idr: 480000, draft_total_amount_idr: 480000, third_party_amount: 0, third_party_amount_idr: 0,
};

describe("ApproveDialog", () => {
    afterEach(() => onlineManager.setOnline(true));
    beforeEach(() => {
        approveMock.mockReset();
        previewMock.mockReset();
        getRatesMock.mockReset();
        notifyMock.mockReset();
        getRatesMock.mockResolvedValue(masterRates);
        stubObjectUrls();
    });

    test("a pre-send identity change shows a failure without sending an approval", async () => {
        previewMock.mockResolvedValue(preview);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const store = createStore();
        const user = { id: "a", email: "a@test.local", status: "ACTIVE" as const, role: "STAFF" as const, permissions: [], profile: { first_name: "A", last_name: null, photo: null } };
        store.set(currentUserAtom, user);
        render(<Provider store={store}><QueryClientProvider client={client}><ApproveDialog open onOpenChange={vi.fn()} po={pending} /></QueryClientProvider></Provider>);
        await ready();
        onlineManager.setOnline(false);
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        await waitFor(() => expect(client.getMutationCache().getAll().at(-1)?.state.isPaused).toBe(true));
        act(() => store.set(currentUserAtom, { ...user, id: "b" }));
        onlineManager.setOnline(true);
        await waitFor(() => expect(client.getMutationCache().getAll().at(-1)?.state.status).toBe("error"));
        expect(within(await screen.findByRole("alert")).getByText("Sesi berubah. Muat ulang halaman.")).toBeDefined();
        expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
        expect(approveMock).not.toHaveBeenCalled();
    });

    test("a lost approval answer keeps the dialog open and resends its key", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockResolvedValueOnce({ ...pending, status: "ORDERED", po_number: "POL20261201001" });
        const close = vi.fn();
        render(<ApproveDialog open onOpenChange={close} po={pending} />, { wrapper });
        await ready();
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(2));
        expect(approveMock.mock.calls[0]?.[1]).toEqual(approveMock.mock.calls[1]?.[1]);
        await waitFor(() => expect(close).toHaveBeenCalledWith(false));
    });
    test("a readable rejected resend stays uncertain and displays its message", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")))
            .mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan", { code: "TOO_MANY_REQUESTS" }));
        render(<ApproveDialog open onOpenChange={vi.fn()} po={pending} />, { wrapper });
        await ready();
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(await screen.findByText("Terlalu banyak permintaan")).toBeDefined();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    });
    test("an uncertain approval hides and disables its preview", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(<QueryClientProvider client={client}><ApproveDialog open onOpenChange={vi.fn()} po={pending} /></QueryClientProvider>);
        await ready();
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(screen.queryByText("Kurs yang akan dikunci")).toBeNull();
        const calls = previewMock.mock.calls.length;
        await client.invalidateQueries({ queryKey: purchasePoKeys.approvalPreview(pending.slug) });
        expect(previewMock).toHaveBeenCalledTimes(calls);
    });
    test("a restored approve dialog closes when its own attempt commits", async () => {
        const close = vi.fn();
        function Harness() {
            const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
            if (!slot.get() && !slot.committedKey) {
                slot.claim({ key: "key", payload: { kind: "approve", body: { expected_version: 2, document: signedPdf() } }, identity: purchaseOrderCommandIdentity("", pending.slug), target: { slug: pending.slug, kind: "approve" }, postReplayCodes: [] });
                slot.markUncertain("key", new ApiOutcomeUnknownError("network", new TypeError("offline")));
            }
            return <><button type="button" onClick={() => slot.release("key", true)}>Commit attempt</button><ApproveDialog open onOpenChange={close} po={pending} slot={slot} /></>;
        }
        render(<Harness />, { wrapper });
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByText("Commit attempt"));
        await waitFor(() => expect(close).toHaveBeenCalledWith(false));
    });
    test("a confirmed approval reports success even when the detail refresh fails", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockResolvedValueOnce({ ...pending, status: "ORDERED", po_number: "POL20261201001" });
        const close = vi.fn();
        const refresh = vi.fn();
        render(<ApproveDialog open onOpenChange={close} po={pending} onRefreshResult={refresh} />, { wrapper });
        await ready();
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        await waitFor(() => expect(close).toHaveBeenCalledWith(false));
        expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ title: "PO disetujui" }));
        await waitFor(() => expect(refresh).toHaveBeenCalledWith(false));
    });

    test("number exhaustion displays its message without a stale-version reload", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockRejectedValueOnce(new ApiClientError(409, "Urutan habis", { code: "PURCHASE_ORDER_NUMBER_EXHAUSTED" }));
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        await ready();
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        expect(await screen.findByText("Urutan habis")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Muat Ulang Data" })).toBeNull();
    });
    test("a missing fragrance prefix displays the message without a stale reload", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockRejectedValueOnce(new ApiClientError(409, "Prefix belum diatur", { code: "PURCHASE_FRAGRANCE_PREFIX_NOT_SET" }));
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        await ready();
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        expect(await screen.findByText("Prefix belum diatur")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Muat Ulang Data" })).toBeNull();
    });
    // BB13 (AC6, ui.md:126): the Alert lists the missing items of the 422 and the signed file stays attached.
    test("PO_INCOMPLETE lists the missing items of details.missing and keeps the file", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockRejectedValueOnce(new ApiClientError(422, "Purchase Order belum lengkap", {
            code: "PO_INCOMPLETE",
            details: { missing: ["expected_delivery_date", "items[poi-1].manual_reason", "items[poi-2].manual_reason"] },
        }));
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        await ready();
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        expect(await screen.findByText("Purchase Order belum lengkap")).toBeDefined();
        expect(screen.getByText("Tanggal kirim wajib diisi")).toBeDefined();
        expect(screen.getAllByText("Catatan qty beda WO wajib diisi")).toHaveLength(1);
        expect(screen.getByText("po-signed.pdf")).toBeDefined();
    });
    test("a stale version cannot be approved again until it is reloaded", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        const button = await screen.findByRole("button", { name: "Setujui" });
        await ready();
        fireEvent.click(button);
        expect(await screen.findByRole("button", { name: "Muat Ulang Data" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(true);
    });

    test("shows the negotiated rate to lock next to the master rate and sends no snapshot id", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockResolvedValue({ ...pending, status: "ORDERED", po_number: "PO-1" });
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        const submit = screen.getByRole("button", { name: "Setujui" });
        expect(submit.hasAttribute("disabled")).toBe(true);
        expect((await screen.findByText("Kurs kesepakatan:")).nextElementSibling?.textContent).toBe("USD 16.000");
        expect((await screen.findByText("Kurs master:")).nextElementSibling?.textContent).toBe("USD 16.245");
        // 30 USD × (16.000 − 16.245) = −7.350 IDR against master
        expect(screen.getByText("Selisih vs master:").nextElementSibling?.textContent?.replace(/\u00a0/g, " ")).toBe("-Rp7.350");
        attachSignedPdf();
        await waitFor(() => expect(submit.hasAttribute("disabled")).toBe(false));
        fireEvent.click(submit);
        await waitFor(() => expect(approveMock).toHaveBeenCalledWith("po-new", { expected_version: 2, document: expect.any(File), idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)));
    });

    test("a failed master query (503) is only a notice; approve stays available (Codex r1 B-F4)", async () => {
        previewMock.mockResolvedValue({ ...preview, exchange_rate_history_id: null, fetched_at: null });
        getRatesMock.mockRejectedValue(Object.assign(new Error("Kurs belum tersedia"), { status: 503 }));
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        expect(await screen.findByText("Kurs master USD tidak tersedia untuk pembanding.")).toBeDefined();
        await ready();
    });

    test("a missing master rate is only a notice; approve stays available", async () => {
        previewMock.mockResolvedValue({ ...preview, exchange_rate_history_id: null, fetched_at: null });
        getRatesMock.mockResolvedValue({ ...masterRates, rates: { ...masterRates.rates, USD: 0 } });
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        expect(await screen.findByText("Kurs master USD tidak tersedia untuk pembanding.")).toBeDefined();
        await ready();
    });

    test("shows the supplier payable and the third-party amount from the preview", async () => {
        previewMock.mockResolvedValue({ ...preview, total_amount: 35, total_amount_idr: 568575, third_party_amount: 5, third_party_amount_idr: 81225 });
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        await screen.findByText("Pihak ketiga:");
        expect(screen.getByText("Tagihan supplier:").nextElementSibling?.textContent).toMatch(/30/);
        expect(screen.getByText("Pihak ketiga:").nextElementSibling?.textContent).toMatch(/5/);
        expect(screen.getByText(`Total (${pending.currency}):`).nextElementSibling?.textContent).toMatch(/35/);
    });

    test("keeps approve disabled when the preview fails", async () => {
        previewMock.mockRejectedValue(Object.assign(new Error("Kurs master USD tidak tersedia"), { status: 400 }));
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        await screen.findByText(/Kurs master USD tidak tersedia/);
        expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(true);
    });

    test("keeps approve disabled while the preview belongs to an older PO version", async () => {
        previewMock.mockResolvedValue({ ...preview, version: 1 });
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        await screen.findByText("Kurs kesepakatan:");
        expect(screen.getByText(/Pratinjau dibuat untuk versi PO lain/)).toBeDefined();
        expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(true);
    });

    // FS10, AC18: the key lives per dialog open and per payload, read from the service calls.
    describe("decision idempotency key lifecycle (s3-F3)", () => {
        const keyOf = (call: number) => (approveMock.mock.calls[call] as [string, { idempotency_key: string }])[1].idempotency_key;
        const approveClick = async () => {
            attachSignedPdf();
            const button = screen.getByRole("button", { name: "Setujui" });
            await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
            fireEvent.click(button);
        };

        test("a network-error retry of the same payload sends the same key", async () => {
            previewMock.mockResolvedValue(preview);
            approveMock.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ ...pending, status: "ORDERED", po_number: "PO-1" });
            render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
            await approveClick();
            await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(1));
            fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
            await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(2));
            expect(keyOf(1)).toBe(keyOf(0));
        });

        test("a version change sends a new key", async () => {
            previewMock.mockResolvedValue(preview);
            approveMock.mockRejectedValue(new ApiClientError(422, "Ditolak", { code: "VALIDATION_ERROR" }));
            const view = render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
            await approveClick();
            await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(1));
            await screen.findByText("Ditolak");
            previewMock.mockResolvedValue({ ...preview, version: 3 });
            view.rerender(<ApproveDialog open onOpenChange={() => {}} po={{ ...pending, version: 3 }} />);
            await approveClick();
            await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(2));
            expect(keyOf(1)).not.toBe(keyOf(0));
        });

        test("a success renews the key, so the next decision never replays the old one", async () => {
            previewMock.mockResolvedValue(preview);
            approveMock.mockResolvedValue({ ...pending, status: "ORDERED", po_number: "PO-1" });
            render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
            await approveClick();
            await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(1));
            await approveClick();
            await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(2));
            expect(keyOf(1)).not.toBe(keyOf(0));
        });

        test("closing and reopening the dialog sends a new key", async () => {
            previewMock.mockResolvedValue(preview);
            approveMock.mockRejectedValue(new ApiClientError(422, "Ditolak", { code: "VALIDATION_ERROR" }));
            const view = render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
            await approveClick();
            await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(1));
            await screen.findByText("Ditolak");
            fireEvent.click(screen.getByRole("button", { name: "Batal" }));
            view.rerender(<ApproveDialog open={false} onOpenChange={() => {}} po={pending} />);
            view.rerender(<ApproveDialog open onOpenChange={() => {}} po={pending} />);
            await approveClick();
            await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(2));
            expect(keyOf(1)).not.toBe(keyOf(0));
        });
    });

    test("a newer server version offers a reload, then approves that version", async () => {
        previewMock.mockImplementation(() => Promise.resolve({ ...preview, version: 5 }));
        detailMock.mockResolvedValue({ ...pending, version: 5 });
        approveMock.mockResolvedValue({ ...pending, status: "ORDERED", po_number: "PO-5" });
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });

        expect(await screen.findByText(/Pratinjau dibuat untuk versi PO lain/)).toBeDefined();
        const submit = screen.getByRole("button", { name: "Setujui" });
        expect(submit.hasAttribute("disabled")).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Data" }));

        attachSignedPdf();
        await waitFor(() => expect(submit.hasAttribute("disabled")).toBe(false));
        expect(screen.queryByText(/Pratinjau dibuat untuk versi PO lain/)).toBeNull();
        fireEvent.click(submit);
        await waitFor(() => expect(approveMock).toHaveBeenCalledWith("po-new", { expected_version: 5, document: expect.any(File), idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)));
    });
});

// PU3 T48: the approve holds the signed document (BR2, BR3). ui.md → Setujui PO dialog.
describe("ApproveDialog signed document (PU3)", () => {
    const REASON = "Lampirkan Dokumen PO TTD CSCO";
    const approveButton = () => screen.getByRole("button", { name: "Setujui" });
    const previewReady = async () => { await screen.findByText("Kurs kesepakatan:"); };
    const ordered = { ...pending, status: "ORDERED", po_number: "POL20270110001" };
    beforeEach(() => {
        for (const mock of [approveMock, previewMock, getRatesMock, notifyMock]) mock.mockReset();
        getRatesMock.mockResolvedValue(masterRates);
        stubObjectUrls();
        previewMock.mockResolvedValue(preview);
    });

    test("AC1: Setujui stays disabled with the reason until a valid file is attached, then sends the file", async () => {
        approveMock.mockResolvedValueOnce(ordered);
        const close = vi.fn();
        render(<ApproveDialog open onOpenChange={close} po={pending} />, { wrapper });
        await previewReady();
        expect(approveButton().hasAttribute("disabled")).toBe(true);
        expect(screen.getByText(REASON)).toBeDefined();
        const file = attachFile(signedPdf());
        await waitFor(() => expect(approveButton().hasAttribute("disabled")).toBe(false));
        expect(screen.queryByText(REASON)).toBeNull();
        expect(screen.getByText("po-signed.pdf")).toBeDefined();
        fireEvent.click(approveButton());
        await waitFor(() => expect(approveMock).toHaveBeenCalledWith("po-new", { expected_version: 2, document: file, idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)));
        await waitFor(() => expect(close).toHaveBeenCalledWith(false));
        expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ title: "PO disetujui" }));
    });

    test.each([
        ["a .exe file", () => fileOfSize("virus.exe", "application/x-msdownload", 1024), "Format harus PDF, JPG, atau PNG"],
        ["a 60 MB file", () => fileOfSize("big.pdf", "application/pdf", 60 * 1024 * 1024), "Ukuran maksimal 50 MB"],
    ])("AC4: %s shows the field message and keeps the button disabled", async (_name, make, message) => {
        render(<ApproveDialog open onOpenChange={vi.fn()} po={pending} />, { wrapper });
        await previewReady();
        attachFile(make());
        expect((await screen.findByText(message)).tagName).toBe("P");
        expect(approveButton().hasAttribute("disabled")).toBe(true);
        expect(approveMock).not.toHaveBeenCalled();
    });

    test.each([
        ["a 413", new ApiClientError(413, "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil.", { code: "FILE_TOO_LARGE" }), "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil."],
        ["a 422 SIGNED_DOCUMENT_INVALID", new ApiClientError(422, "Isi file bukan PDF, JPG, atau PNG", { code: "SIGNED_DOCUMENT_INVALID" }), "Isi file bukan PDF, JPG, atau PNG"],
    ])("AC4: %s shows at the file field and holds the button until another file is picked", async (_name, error, message) => {
        approveMock.mockRejectedValueOnce(error);
        render(<ApproveDialog open onOpenChange={vi.fn()} po={pending} />, { wrapper });
        await previewReady();
        attachFile(signedPdf());
        await waitFor(() => expect(approveButton().hasAttribute("disabled")).toBe(false));
        fireEvent.click(approveButton());
        expect((await screen.findByText(message)).tagName).toBe("P");
        expect(approveButton().hasAttribute("disabled")).toBe(true);
        attachFile(signedPdf("po-signed-2.pdf"));
        await waitFor(() => expect(approveButton().hasAttribute("disabled")).toBe(false));
        expect(screen.queryByText(message)).toBeNull();
    });

    test("a 422 PO_INCOMPLETE shows the dialog Alert and keeps the file", async () => {
        approveMock.mockRejectedValueOnce(new ApiClientError(422, "PO belum lengkap: Tanggal kirim", { code: "PO_INCOMPLETE", details: { missing: ["expected_delivery_date"] } }));
        render(<ApproveDialog open onOpenChange={vi.fn()} po={pending} />, { wrapper });
        await previewReady();
        attachFile(signedPdf());
        await waitFor(() => expect(approveButton().hasAttribute("disabled")).toBe(false));
        fireEvent.click(approveButton());
        const alert = await screen.findByText("PO belum lengkap: Tanggal kirim");
        expect(alert.tagName).not.toBe("P");
        expect(screen.getByText("po-signed.pdf")).toBeDefined();
    });

    test("a 403 shows 'Anda tidak dapat menyetujui PO ini'", async () => {
        approveMock.mockRejectedValueOnce(new ApiClientError(403, "Forbidden", { code: "FORBIDDEN" }));
        render(<ApproveDialog open onOpenChange={vi.fn()} po={pending} />, { wrapper });
        await previewReady();
        attachFile(signedPdf());
        await waitFor(() => expect(approveButton().hasAttribute("disabled")).toBe(false));
        fireEvent.click(approveButton());
        expect(await screen.findByText("Anda tidak dapat menyetujui PO ini")).toBeDefined();
    });

    test("a 409 stale version shows the reload action and keeps the file", async () => {
        approveMock.mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        render(<ApproveDialog open onOpenChange={vi.fn()} po={pending} />, { wrapper });
        await previewReady();
        attachFile(signedPdf());
        await waitFor(() => expect(approveButton().hasAttribute("disabled")).toBe(false));
        fireEvent.click(approveButton());
        expect(await screen.findByRole("button", { name: "Muat Ulang Data" })).toBeDefined();
        expect(screen.getByText("po-signed.pdf")).toBeDefined();
    });

    test("AC5: Batal drops the file and sends nothing", async () => {
        const close = vi.fn();
        render(<ApproveDialog open onOpenChange={close} po={pending} />, { wrapper });
        await previewReady();
        attachFile(signedPdf());
        await screen.findByText("po-signed.pdf");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(close).toHaveBeenCalledWith(false);
        expect(screen.queryByText("po-signed.pdf")).toBeNull();
        expect(screen.getByText(REASON)).toBeDefined();
        expect(approveMock).not.toHaveBeenCalled();
    });

    test("a lost answer shows the uncertain strip and Kirim Ulang sends the same key and file", async () => {
        approveMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockResolvedValueOnce(ordered);
        render(<ApproveDialog open onOpenChange={vi.fn()} po={pending} />, { wrapper });
        await previewReady();
        const file = attachFile(signedPdf());
        await waitFor(() => expect(approveButton().hasAttribute("disabled")).toBe(false));
        fireEvent.click(approveButton());
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(2));
        const [first, second] = approveMock.mock.calls.map((call) => call[1] as { idempotency_key: string; document: File });
        expect(second?.idempotency_key).toBe(first?.idempotency_key);
        expect(first?.document).toBe(file);
        expect(second?.document).toBe(file);
    });

    test("another file after a refusal gets a new key", async () => {
        approveMock.mockRejectedValueOnce(new ApiClientError(422, "Isi file bukan PDF, JPG, atau PNG", { code: "SIGNED_DOCUMENT_INVALID" })).mockResolvedValueOnce(ordered);
        render(<ApproveDialog open onOpenChange={vi.fn()} po={pending} />, { wrapper });
        await previewReady();
        attachFile(signedPdf());
        await waitFor(() => expect(approveButton().hasAttribute("disabled")).toBe(false));
        fireEvent.click(approveButton());
        await screen.findByText("Isi file bukan PDF, JPG, atau PNG");
        attachFile(signedPdf("po-signed-2.pdf"));
        await waitFor(() => expect(approveButton().hasAttribute("disabled")).toBe(false));
        fireEvent.click(approveButton());
        await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(2));
        const keys = approveMock.mock.calls.map((call) => (call[1] as { idempotency_key: string }).idempotency_key);
        expect(keys[1]).not.toBe(keys[0]);
    });

    test("the button reads Menyetujui... while the request runs", async () => {
        approveMock.mockReturnValueOnce(new Promise(() => undefined));
        render(<ApproveDialog open onOpenChange={vi.fn()} po={pending} />, { wrapper });
        await previewReady();
        attachFile(signedPdf());
        await waitFor(() => expect(approveButton().hasAttribute("disabled")).toBe(false));
        fireEvent.click(approveButton());
        const busy = await screen.findByRole("button", { name: "Menyetujui..." });
        expect(busy.hasAttribute("disabled")).toBe(true);
    });
});

