// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { buildLedgerPurchaseOrder } from "../fixtures";

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));
const record = vi.fn();
const detail = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({
    recordPurchaseOrderPayment: (...args: unknown[]) => record(...args),
    detail: (...args: unknown[]) => detail(...args),
}));

import { RecordPaymentDialog } from "@/features/purchase/po/components/payment/record-payment-dialog";

const order = buildLedgerPurchaseOrder({ terms: [{ amount: 1000 }, { amount: 1000 }, { amount: 1000 }] });
const keyOf = (call: number): string => (record.mock.calls[call]?.[1] as { idempotency_key: string }).idempotency_key;

let client: QueryClient;
const mount = (onOpenChange = vi.fn()) => {
    const view = render(<Provider store={createStore()}><QueryClientProvider client={client}><RecordPaymentDialog open onOpenChange={onOpenChange} po={order} /></QueryClientProvider></Provider>);
    return { onOpenChange, ...view };
};
const pay = (value: string) => {
    fireEvent.change(screen.getByLabelText("Nominal"), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
};

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-05T03:00:00.000Z"));
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    record.mockReset();
    detail.mockReset();
    detail.mockResolvedValue(order);
});
afterEach(() => vi.useRealTimers());

describe("RecordPaymentDialog idempotency key (FS10, AB2)", () => {
    test("Kirim Ulang sends the same key and payload; a new open gets a new key", async () => {
        record
            .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")))
            .mockResolvedValueOnce(order)
            .mockResolvedValueOnce(order);
        const first = mount();
        pay("2.000");
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(first.onOpenChange).toHaveBeenCalledWith(false));

        expect(record).toHaveBeenCalledTimes(2);
        expect(keyOf(1)).toBe(keyOf(0));
        expect(record.mock.calls[1]?.[1]).toEqual(record.mock.calls[0]?.[1]);

        first.unmount();
        mount();
        pay("2.000");
        await waitFor(() => expect(record).toHaveBeenCalledTimes(3));
        expect(keyOf(2)).not.toBe(keyOf(0));
    });

    test("a payload change before the first send uses a new key", async () => {
        const hold = new Promise<never>(() => undefined);
        record.mockReturnValueOnce(hold).mockResolvedValueOnce(order);
        const view = mount();
        pay("2.000");
        await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
        view.unmount();
        mount();
        pay("1.500");
        await waitFor(() => expect(record).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).not.toBe(keyOf(0));
        expect((record.mock.calls[1]?.[1] as { amount: string }).amount).not.toBe((record.mock.calls[0]?.[1] as { amount: string }).amount);
    });

    test("same mount: an edit before the first send sends once with the final amount; a definite failure then an edit gets a new key", async () => {
        record
            .mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR" }))
            .mockResolvedValueOnce(order);
        mount();
        fireEvent.change(screen.getByLabelText("Nominal"), { target: { value: "2.000" } });
        fireEvent.change(screen.getByLabelText("Nominal"), { target: { value: "1.500" } });
        expect(record).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
        await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
        expect((record.mock.calls[0]?.[1] as { amount: string }).amount).toBe("1500");

        await screen.findByRole("alert");
        await waitFor(() => expect((screen.getByRole("button", { name: "Catat Pembayaran" }) as HTMLButtonElement).disabled).toBe(false));
        pay("1.200");
        await waitFor(() => expect(record).toHaveBeenCalledTimes(2));
        expect((record.mock.calls[1]?.[1] as { amount: string }).amount).toBe("1200");
        expect(keyOf(1)).not.toBe(keyOf(0));
    });

    test("a definite failure then a changed payload uses a new key", async () => {
        record
            .mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR" }))
            .mockResolvedValueOnce(order);
        mount();
        pay("2.000");
        await screen.findByRole("alert");
        await waitFor(() => expect((screen.getByRole("button", { name: "Catat Pembayaran" }) as HTMLButtonElement).disabled).toBe(false));
        pay("1.500");
        await waitFor(() => expect(record).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).not.toBe(keyOf(0));
    });
});
