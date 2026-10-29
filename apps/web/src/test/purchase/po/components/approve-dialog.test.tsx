// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const approveMock = vi.fn();
const previewMock = vi.fn();
const detailMock = vi.fn();
const getRatesMock = vi.fn();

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
    return { ...actual, useSetAtom: () => vi.fn() };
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
    beforeEach(() => {
        approveMock.mockReset();
        previewMock.mockReset();
        getRatesMock.mockReset();
        getRatesMock.mockResolvedValue(masterRates);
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
        await waitFor(() => expect(approveMock).toHaveBeenCalledWith("po-new", { expected_version: 2, idempotency_key: expect.stringMatching(UUID) }));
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
            await approveClick();
            await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(2));
            expect(keyOf(1)).toBe(keyOf(0));
        });

        test("a version change sends a new key", async () => {
            previewMock.mockResolvedValue(preview);
            approveMock.mockRejectedValue(new Error("network"));
            const view = render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
            await approveClick();
            await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(1));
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
            approveMock.mockRejectedValue(new Error("network"));
            const view = render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
            await approveClick();
            await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(1));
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
        await waitFor(() => expect(approveMock).toHaveBeenCalledWith("po-new", { expected_version: 5, idempotency_key: expect.stringMatching(UUID) }));
    });
});

