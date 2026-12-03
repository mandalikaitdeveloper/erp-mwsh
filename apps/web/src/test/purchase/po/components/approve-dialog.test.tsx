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
    });

    test("a pre-send identity change shows a failure without sending an approval", async () => {
        previewMock.mockResolvedValue(preview);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const store = createStore();
        const user = { id: "a", email: "a@test.local", status: "ACTIVE" as const, role: "STAFF" as const, permissions: [], profile: { first_name: "A", last_name: null, photo: null } };
        store.set(currentUserAtom, user);
        render(<Provider store={store}><QueryClientProvider client={client}><ApproveDialog open onOpenChange={vi.fn()} po={pending} /></QueryClientProvider></Provider>);
        await waitFor(() => expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(false));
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
        await waitFor(() => expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(false));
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
        await waitFor(() => expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(false));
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
        await waitFor(() => expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(false));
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
                slot.claim({ key: "key", payload: { kind: "approve", body: { expected_version: 2 } }, identity: purchaseOrderCommandIdentity("", pending.slug), target: { slug: pending.slug, kind: "approve" }, postReplayCodes: [] });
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
        await waitFor(() => expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(false));
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        await waitFor(() => expect(close).toHaveBeenCalledWith(false));
        expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ title: "PO Disetujui" }));
        await waitFor(() => expect(refresh).toHaveBeenCalledWith(false));
    });

    test("number exhaustion displays its message without a stale-version reload", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockRejectedValueOnce(new ApiClientError(409, "Urutan habis", { code: "PURCHASE_ORDER_NUMBER_EXHAUSTED" }));
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        await waitFor(() => expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(false));
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        expect(await screen.findByText("Urutan habis")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Muat Ulang Data" })).toBeNull();
    });
    test("a missing fragrance prefix displays the message without a stale reload", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockRejectedValueOnce(new ApiClientError(409, "Prefix belum diatur", { code: "PURCHASE_FRAGRANCE_PREFIX_NOT_SET" }));
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        await waitFor(() => expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(false));
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        expect(await screen.findByText("Prefix belum diatur")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Muat Ulang Data" })).toBeNull();
    });
    test("a stale version cannot be approved again until it is reloaded", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        const button = await screen.findByRole("button", { name: "Setujui" });
        await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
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
        await waitFor(() => expect(submit.hasAttribute("disabled")).toBe(false));
        fireEvent.click(submit);
        await waitFor(() => expect(approveMock).toHaveBeenCalledWith("po-new", { expected_version: 2, idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)));
    });

    test("a failed master query (503) is only a notice; approve stays available (Codex r1 B-F4)", async () => {
        previewMock.mockResolvedValue({ ...preview, exchange_rate_history_id: null, fetched_at: null });
        getRatesMock.mockRejectedValue(Object.assign(new Error("Kurs belum tersedia"), { status: 503 }));
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        expect(await screen.findByText("Kurs master USD tidak tersedia untuk pembanding.")).toBeDefined();
        await waitFor(() => expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(false));
    });

    test("a missing master rate is only a notice; approve stays available", async () => {
        previewMock.mockResolvedValue({ ...preview, exchange_rate_history_id: null, fetched_at: null });
        getRatesMock.mockResolvedValue({ ...masterRates, rates: { ...masterRates.rates, USD: 0 } });
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        expect(await screen.findByText("Kurs master USD tidak tersedia untuk pembanding.")).toBeDefined();
        await waitFor(() => expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(false));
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

        await waitFor(() => expect(submit.hasAttribute("disabled")).toBe(false));
        expect(screen.queryByText(/Pratinjau dibuat untuk versi PO lain/)).toBeNull();
        fireEvent.click(submit);
        await waitFor(() => expect(approveMock).toHaveBeenCalledWith("po-new", { expected_version: 5, idempotency_key: expect.stringMatching(UUID) }, expect.any(Function)));
    });
});

