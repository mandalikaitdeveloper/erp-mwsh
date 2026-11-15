/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const hooks = vi.hoisted(() => ({
    mutateAsync: vi.fn(),
    state: { isPending: false, error: null as unknown },
}));
vi.mock("@/features/purchase/po/receipt/use.general-receipt", () => ({
    useActionPurchaseGeneralReceive: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
    useActionPurchaseGeneralReverse: () => ({ mutateAsync: hooks.mutateAsync, isPending: hooks.state.isPending, error: hooks.state.error }),
}));

import { GeneralReversalDialog } from "@/features/purchase/po/receipt/components/general-reversal-dialog";

type Receipt = NonNullable<ResponsePurchaseOrderDTO["receipts"]>[number];
const receipt = { slug: "rcv-1", receipt_number: "RCV-202611-0001", type: "RECEIPT", items: [] } as unknown as Receipt; // reason: the dialog reads slug and receipt_number only

const reason = () => screen.getByLabelText("Alasan pembatalan penerimaan");

describe("GeneralReversalDialog (IM25)", () => {
    beforeEach(() => {
        hooks.mutateAsync.mockReset();
        hooks.state.isPending = false;
        hooks.state.error = null;
    });

    test("asks the action as a question and says stock does not change", () => {
        render(<GeneralReversalDialog open onOpenChange={vi.fn()} poSlug="po-a" receipt={receipt} />);

        expect(screen.getByRole("dialog", { name: "Batalkan penerimaan RCV-202611-0001?" })).toBeTruthy();
        expect(screen.getByText(/stok tidak berubah/i)).toBeTruthy();
    });

    test("an empty reason shows the field error and sends nothing", async () => {
        render(<GeneralReversalDialog open onOpenChange={vi.fn()} poSlug="po-a" receipt={receipt} />);

        fireEvent.click(screen.getByRole("button", { name: "Batalkan Penerimaan" }));

        expect(await screen.findByText("Alasan wajib diisi")).toBeTruthy();
        expect(hooks.mutateAsync).not.toHaveBeenCalled();
    });

    test("sends the trimmed reason with the PO and receipt slugs and closes", async () => {
        hooks.mutateAsync.mockResolvedValue(undefined);
        const onOpenChange = vi.fn();
        render(<GeneralReversalDialog open onOpenChange={onOpenChange} poSlug="po-a" receipt={receipt} />);

        fireEvent.change(reason(), { target: { value: "  Salah input  " } });
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Penerimaan" }));

        await waitFor(() => expect(hooks.mutateAsync).toHaveBeenCalledWith({ poSlug: "po-a", receiptSlug: "rcv-1", reason: "Salah input" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("a 409 shows that the receipt is already reversed or the PO changed, and keeps the dialog open", async () => {
        hooks.mutateAsync.mockRejectedValue(new ApiClientError(409, "Sudah dibatalkan"));
        hooks.state.error = new ApiClientError(409, "Sudah dibatalkan");
        const onOpenChange = vi.fn();
        render(<GeneralReversalDialog open onOpenChange={onOpenChange} poSlug="po-a" receipt={receipt} />);

        fireEvent.change(reason(), { target: { value: "Salah input" } });
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Penerimaan" }));

        await waitFor(() => expect(hooks.mutateAsync).toHaveBeenCalled());
        expect((await screen.findByRole("alert")).textContent).toContain("Penerimaan ini sudah dibatalkan atau PO sudah berubah");
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });
});
