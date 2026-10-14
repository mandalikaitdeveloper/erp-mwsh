// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const approveMock = vi.fn();
const previewMock = vi.fn();
const detailMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    approvePurchaseOrder: (...args: unknown[]) => approveMock(...args),
    getPurchaseOrderApprovalPreview: (...args: unknown[]) => previewMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { ApproveDialog } from "@/features/purchase/po/components/actions/approve-dialog";
import { ApiClientError } from "@/lib/api";
import { buildPurchaseOrder } from "../fixtures";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const pending = { ...buildPurchaseOrder({ status: "PENDING_APPROVAL", currency: "USD", items: [{ rmSlug: "rm-a", qty: 10, price: 3 }] }), version: 2 };
const preview = {
    version: 2, currency: "USD", exchange_rate: 16245, exchange_rate_history_id: "snap-1", fetched_at: new Date("2026-10-12T01:00:00.000Z"), stale: false,
    subtotal_amount: 30, subtotal_amount_idr: 487350, total_amount: 30, total_amount_idr: 487350, supplier_payable_amount: 30, supplier_payable_amount_idr: 487350, draft_total_amount_idr: 480000, third_party_amount: 0, third_party_amount_idr: 0,
};

describe("ApproveDialog", () => {
    beforeEach(() => {
        approveMock.mockReset();
        previewMock.mockReset();
    });

    test("shows the rate to lock and sends the previewed snapshot id", async () => {
        previewMock.mockResolvedValue(preview);
        approveMock.mockResolvedValue({ ...pending, status: "ORDERED", po_number: "PO-1" });
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        const submit = screen.getByRole("button", { name: "Setujui" });
        expect(submit.hasAttribute("disabled")).toBe(true);
        await screen.findByText(/16\.245/);
        await waitFor(() => expect(submit.hasAttribute("disabled")).toBe(false));
        fireEvent.click(submit);
        await waitFor(() => expect(approveMock).toHaveBeenCalledWith("po-new", { expected_version: 2, expected_exchange_rate_history_id: "snap-1" }));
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
        await screen.findByText(/16\.245/);
        expect(screen.getByText(/Pratinjau dibuat untuk versi PO lain/)).toBeDefined();
        expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(true);
    });

    test("a moved rate shows the rate message and blocks a resend until the new preview arrives", async () => {
        let resolveSecond: (value: typeof preview) => void = () => {};
        previewMock
            .mockResolvedValueOnce(preview)
            .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));
        approveMock
            .mockRejectedValueOnce(new ApiClientError(409, "Kurs master berubah sejak pratinjau. Muat ulang sebelum menyetujui", { code: "PURCHASE_EXCHANGE_RATE_CHANGED" }))
            .mockResolvedValueOnce({ ...pending, status: "ORDERED", po_number: "PO-1" });
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        const submit = screen.getByRole("button", { name: "Setujui" });
        await waitFor(() => expect(submit.hasAttribute("disabled")).toBe(false));
        fireEvent.click(submit);

        expect(await screen.findByText(/Kurs master berubah/)).toBeDefined();
        expect(screen.queryByText("Versi PO ini sudah berubah oleh pengguna lain.")).toBeNull();
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(2));
        expect(submit.hasAttribute("disabled")).toBe(true);

        resolveSecond({ ...preview, exchange_rate: 16300, exchange_rate_history_id: "snap-2" });
        await waitFor(() => expect(submit.hasAttribute("disabled")).toBe(false));
        fireEvent.click(submit);
        await waitFor(() => expect(approveMock).toHaveBeenLastCalledWith("po-new", { expected_version: 2, expected_exchange_rate_history_id: "snap-2" }));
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
        await waitFor(() => expect(approveMock).toHaveBeenCalledWith("po-new", { expected_version: 5, expected_exchange_rate_history_id: "snap-1" }));
    });
});

