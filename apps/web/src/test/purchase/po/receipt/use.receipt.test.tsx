/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const createMock = vi.fn();
const reverseMock = vi.fn();

vi.mock("@/features/purchase/po/receipt/receipt.service", () => ({
    create: (...args: unknown[]) => createMock(...args),
    reverse: (...args: unknown[]) => reverseMock(...args),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { useActionPurchaseReceipt } from "@/features/purchase/po/receipt/use.receipt";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("useActionPurchaseReceipt", () => {
    beforeEach(() => {
        createMock.mockReset();
        reverseMock.mockReset();
    });

    test("create keeps the caller-provided idempotency key and invalidates both roots", async () => {
        const key = crypto.randomUUID();
        createMock.mockResolvedValue({ slug: "rcv-1", po_version: 2 });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

        const { result } = renderHook(() => useActionPurchaseReceipt(), { wrapper: qcWrapper });
        result.current.create.mutate({
            poSlug: "po-a",
            body: { expected_version: 1, idempotency_key: key, warehouse_slug: "wh-a", receipt_date: "2026-08-11", items: [] },
        });
        await waitFor(() => expect(createMock).toHaveBeenCalledTimes(1));

        const [poSlug, body] = createMock.mock.calls[0] as [string, { idempotency_key: string }];
        expect(poSlug).toBe("po-a");
        expect(body.idempotency_key).toBe(key);

        const keys = invalidateSpy.mock.calls
            .map((call) => call[0])
            .filter(Boolean)
            .filter((o) => o && typeof o === "object" && "queryKey" in o)
            .map((o) => (o as { queryKey: readonly unknown[] }).queryKey[0]);
        expect(keys).toContain("purchase-po");
        expect(keys).toContain("forecast-rm");
        void purchasePoKeys;
        void forecastRmKeys;
    });

    test("reverse submits the receipt slug and body", async () => {
        reverseMock.mockResolvedValue({ slug: "rcv-rev-1", type: "REVERSAL", po_version: 3 });
        const { result } = renderHook(() => useActionPurchaseReceipt(), { wrapper });
        result.current.reverse.mutate({
            poSlug: "po-a",
            receiptSlug: "rcv-1",
            body: { expected_version: 2, idempotency_key: crypto.randomUUID(), receipt_item_slug: "rcv-item-1", reason: "Koreksi" },
        });
        await waitFor(() => expect(reverseMock).toHaveBeenCalledTimes(1));
        const [receiptSlug] = reverseMock.mock.calls[0] as [string];
        expect(receiptSlug).toBe("rcv-1");
    });
});
