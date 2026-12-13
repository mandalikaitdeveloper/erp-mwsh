// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { ApiOutcomeUnknownError } from "@/lib/api";
import { buildLedgerPurchaseOrder } from "../fixtures";

const cancel = vi.fn();
const detail = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({
    cancelPurchaseOrderPayment: (...args: unknown[]) => cancel(...args),
    detail: (...args: unknown[]) => detail(...args),
}));

import { CancelPaymentDialog } from "@/features/purchase/po/components/payment/cancel-payment-dialog";

const order = buildLedgerPurchaseOrder({
    terms: [{ amount: 1000, paid_amount: 600 }, { amount: 1000 }],
    payments: [{ slug: "pay-a", amount: 600, paid_on: "2027-03-05" }],
});
const payment = order.payments![0]!;
const bodyOf = (call: number) => cancel.mock.calls[call]?.[2] as { idempotency_key: string; note: string; expected_version: number };

const mount = () => {
    const onOpenChange = vi.fn();
    const view = render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
        <CancelPaymentDialog open onOpenChange={onOpenChange} po={order} payment={payment} />
    </QueryClientProvider></Provider>);
    return { onOpenChange, ...view };
};
const confirmWith = (text: string) => {
    fireEvent.change(screen.getByLabelText(/Catatan/), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Batalkan Pembayaran" }));
};

beforeEach(() => { cancel.mockReset(); detail.mockReset(); detail.mockResolvedValue(order); });

describe("CancelPaymentDialog idempotency key (AC8b, BE-SEC-04)", () => {
    test("Kirim Ulang sends the same key and body; a new open gets a new key", async () => {
        cancel.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockResolvedValue(order);
        const first = mount();
        confirmWith("Salah nominal");
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(first.onOpenChange).toHaveBeenCalledWith(false));

        expect(cancel).toHaveBeenCalledTimes(2);
        expect(bodyOf(0).idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
        expect(bodyOf(1)).toEqual(bodyOf(0));

        first.unmount();
        mount();
        confirmWith("Salah nominal");
        await waitFor(() => expect(cancel).toHaveBeenCalledTimes(3));
        expect(bodyOf(2).idempotency_key).not.toBe(bodyOf(0).idempotency_key);
    });
});
