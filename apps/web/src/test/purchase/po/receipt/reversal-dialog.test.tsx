/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const reverseReceiptMock = vi.fn();
vi.mock("@/features/purchase/po/receipt/receipt.service", () => ({
    reverse: (...args: unknown[]) => reverseReceiptMock(...args),
}));

import { wireItemFields } from "../../../qc/qc.fixtures";
import { ReversalDialog } from "@/features/purchase/po/receipt/components/reversal-dialog";

type Receipt = NonNullable<ResponsePurchaseOrderDTO["receipts"]>[number];
type ReceiptItem = Receipt["items"][number];

const baseItem: ReceiptItem = {
    slug: "receipt-item-a",
    po_item_slug: "po-item-a",
    ...wireItemFields({ sku: "SHR-10", name: "Shrink 10", unit: "ROLL", itemUnit: "PCS", ratio: { n: "500", d: "1" } }),
    item_unit_qty: 2500,
    type: "RECEIPT",
    qty: 5,
    missing_qty: 0,
    over_receipt_reason: null,
    reversal_reason: null,
    reversal_of_item_slug: null,
    reversed_by_item_slug: null,
    is_reversible: true,
    created_by: "a@test.local",
    created_at: new Date("2026-08-11"),
};

const receipt: Receipt = {
    slug: "receipt-a",
    receipt_number: "RCV-202608-0001",
    type: "RECEIPT",
    warehouse: { slug: "wh-rm", name: "Gudang RM" },
    receipt_date: new Date("2026-08-11"),
    original_receipt_slug: null,
    created_by: "a@test.local",
    created_at: new Date("2026-08-11"),
    items: [baseItem],
};

function renderDialog(
    item: ReceiptItem = baseItem,
    onOpenChange = vi.fn(),
) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return {
        onOpenChange,
        ...render(
            <ReversalDialog
                open
                onOpenChange={onOpenChange}
                poSlug="po-a"
                receipt={{ ...receipt, items: [item] }}
                item={item}
                expectedVersion={5}
            />,
            { wrapper },
        ),
    };
}

describe("ReversalDialog", () => {
    beforeEach(() => reverseReceiptMock.mockReset());

    test("shows immutable full-line details and has no partial quantity input", () => {
        renderDialog();
        expect(screen.getByText("RCV-202608-0001")).toBeDefined();
        expect(screen.getByText("SHR-10")).toBeDefined();
        expect(screen.getByText(/Shrink 10/)).toBeDefined();
        expect(screen.getByText("Gudang RM")).toBeDefined();
        expect(screen.getByText(/5 ROLL/i)).toBeDefined();
        expect(screen.getByText("= 2.500 PCS")).toBeDefined();
        expect(screen.queryByText("Bahan Baku")).toBeNull();
        expect(screen.queryByRole("spinbutton")).toBeNull();
        expect(screen.getByText(/dibatalkan penuh/i)).toBeDefined();
    });

    test("submits item slug, current version, reason, and stable key", async () => {
        reverseReceiptMock.mockResolvedValue({ slug: "receipt-reversal", po_version: 6 });
        const { onOpenChange } = renderDialog();
        fireEvent.change(screen.getByLabelText("Catatan pembatalan penerimaan"), {
            target: { value: "Salah penerimaan" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Penerimaan" }));

        await waitFor(() => expect(reverseReceiptMock).toHaveBeenCalledTimes(1));
        const [receiptSlug, body] = reverseReceiptMock.mock.calls[0] as [
            string,
            { expected_version: number; receipt_item_slug: string; reason: string; idempotency_key: string },
        ];
        expect(receiptSlug).toBe("receipt-a");
        expect(body).toMatchObject({
            expected_version: 5,
            receipt_item_slug: "receipt-item-a",
            reason: "Salah penerimaan",
        });
        expect(body.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    test("FS10: new key when the reason changes, same key on retry of the same payload", async () => {
        for (let attempt = 0; attempt < 3; attempt++) {
            reverseReceiptMock.mockRejectedValueOnce(Object.assign(new Error("Gagal"), { status: 500 }));
        }
        renderDialog();
        const reasonInput = screen.getByLabelText("Catatan pembatalan penerimaan");
        const submitButton = () => screen.getByRole("button", { name: "Batalkan Penerimaan" });
        const keyOf = (call: number) => (reverseReceiptMock.mock.calls[call] as [string, { idempotency_key: string }])[1].idempotency_key;

        fireEvent.change(reasonInput, { target: { value: "Salah penerimaan" } });
        fireEvent.click(submitButton());
        await waitFor(() => expect(reverseReceiptMock).toHaveBeenCalledTimes(1));

        await waitFor(() => expect((submitButton() as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(submitButton());
        await waitFor(() => expect(reverseReceiptMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).toBe(keyOf(0));

        await waitFor(() => expect((submitButton() as HTMLButtonElement).disabled).toBe(false));
        fireEvent.change(reasonInput, { target: { value: "Alasan lain" } });
        fireEvent.click(submitButton());
        await waitFor(() => expect(reverseReceiptMock).toHaveBeenCalledTimes(3));
        expect(keyOf(2)).not.toBe(keyOf(0));
    });

    test("marks an already reversed original and removes the reversal action", () => {
        renderDialog({
            ...baseItem,
            is_reversible: false,
            reversed_by_item_slug: "reversal-item-a",
        });
        expect(screen.getByText(/sudah dibatalkan oleh/i)).toBeDefined();
        expect(screen.queryByRole("button", { name: "Batalkan Penerimaan" })).toBeNull();
    });

    test("rejects empty reason and Escape closes the described dialog", async () => {
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Penerimaan" }));
        expect(await screen.findByText(/catatan pembatalan penerimaan wajib diisi/i)).toBeDefined();
        expect(reverseReceiptMock).not.toHaveBeenCalled();
        fireEvent.keyDown(document, { key: "Escape" });
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("shows a conflict-specific message on a stale-version 409", async () => {
        reverseReceiptMock.mockRejectedValueOnce(Object.assign(new Error("Versi berubah"), { status: 409 }));
        renderDialog();
        fireEvent.change(screen.getByLabelText("Catatan pembatalan penerimaan"), {
            target: { value: "Salah penerimaan" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Penerimaan" }));
        expect(await screen.findByText(/sudah berubah oleh pengguna lain/i)).toBeDefined();
    });
});
