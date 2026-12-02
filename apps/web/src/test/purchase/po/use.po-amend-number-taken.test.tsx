/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";

const amendPurchaseOrderMock = vi.fn();
const detailMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    amendPurchaseOrder: (...args: unknown[]) => amendPurchaseOrderMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { useActionPurchaseOrder } from "@/features/purchase/po/use.po";

const NUMBER_TAKEN_BODY = {
    success: false,
    code: "PURCHASE_ORDER_NUMBER_TAKEN",
    message: "Nomor PO sudah dipakai",
    details: [{ path: ["po_number"], message: "Nomor PO sudah dipakai" }],
};

// Lets the hook's onError start its refresh (invalidate, then fetch) before the assertions run.
const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

function renderAmend() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const qcWrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useActionPurchaseOrder(), { wrapper: qcWrapper });
    return { result, invalidateSpy };
}

describe("amend 409 and the PO number (AC22)", () => {
    beforeEach(() => {
        amendPurchaseOrderMock.mockReset();
        detailMock.mockReset();
    });

    test("a taken PO number does not refetch the detail, so the amend form keeps its input", async () => {
        amendPurchaseOrderMock.mockRejectedValueOnce(new ApiClientError(409, "Nomor PO sudah dipakai", NUMBER_TAKEN_BODY));
        const { result, invalidateSpy } = renderAmend();

        result.current.amend.mutate({ slug: "po-a", body: { expected_version: 1, reason: "Perbarui", idempotency_key: "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f" } });
        await waitFor(() => expect(result.current.amend.isError).toBe(true));
        await flush();

        expect(invalidateSpy).not.toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") }));
        expect(detailMock).not.toHaveBeenCalled();
    });

    test("a stale-version 409 without the po_number detail still refetches the detail", async () => {
        amendPurchaseOrderMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah"));
        detailMock.mockResolvedValueOnce({ slug: "po-a", version: 2 });
        const { result } = renderAmend();

        result.current.amend.mutate({ slug: "po-a", body: { expected_version: 1, reason: "Perbarui", idempotency_key: "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f" } });
        await waitFor(() => expect(detailMock).toHaveBeenCalledWith("po-a"));
    });
});
