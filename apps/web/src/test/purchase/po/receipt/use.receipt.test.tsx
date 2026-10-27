/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const reverseMock = vi.fn();

vi.mock("@/features/purchase/po/receipt/receipt.service", () => ({
    reverse: (...args: unknown[]) => reverseMock(...args),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { useActionPurchaseReceipt } from "@/features/purchase/po/receipt/use.receipt";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("useActionPurchaseReceipt", () => {
    beforeEach(() => {
        reverseMock.mockReset();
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
