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
import { buildPurchaseOrder } from "../fixtures";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const pending = { ...buildPurchaseOrder({ status: "PENDING_APPROVAL", currency: "USD", items: [{ rmSlug: "rm-a", qty: 10, price: 3 }] }), version: 2 };
const preview = {
    currency: "USD", exchange_rate: 16245, exchange_rate_history_id: "snap-1", fetched_at: new Date("2026-10-12T01:00:00.000Z"), stale: false,
    subtotal_amount: 30, subtotal_amount_idr: 487350, total_amount: 30, total_amount_idr: 487350, draft_total_amount_idr: 480000,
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

    test("keeps approve disabled when the preview fails", async () => {
        previewMock.mockRejectedValue(Object.assign(new Error("Kurs master USD tidak tersedia"), { status: 400 }));
        render(<ApproveDialog open onOpenChange={() => {}} po={pending} />, { wrapper });
        await screen.findByText(/Kurs master USD tidak tersedia/);
        expect(screen.getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(true);
    });
});
