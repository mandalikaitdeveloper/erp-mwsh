/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from "@/lib/api";
import {
    useActionAddRmCandidateToPo,
    useRmCandidateSuppliers,
    useRmCandidates,
} from "@/features/purchase/po/rm-candidates/use.rm-candidates";

const apiFetchMock = vi.mocked(apiFetch);

const fullDraftPo = {
    slug: "po-new",
    po_number: null,
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    source: "MANUAL",
    status: "DRAFT",
    currency: "IDR",
    exchange_rate: 1,
    exchange_rate_date: null,
    version: 1,
    po_date: "2026-08-14T00:00:00.000Z",
    expected_delivery_date: null,
    notes: null,
    total_amount: 50000,
    total_amount_idr: 50000,
    ordered_by: null,
    ordered_at: null,
    cancelled_by: null,
    cancelled_at: null,
    created_by: "a@test.local",
    updated_by: "a@test.local",
    created_at: "2026-08-14T00:00:00.000Z",
    updated_at: "2026-08-14T00:00:00.000Z",
    items: [],
    receipts: [],
    timeline: [],
};

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("useRmCandidates / useRmCandidateSuppliers", () => {
    test("useRmCandidates fetches the current-month list", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        const { result } = renderHook(() => useRmCandidates(8, 2026), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/rm-candidates", {
            searchParams: { month: 8, year: 2026 },
        });
    });

    test("useRmCandidateSuppliers is disabled until rmSlug is provided", async () => {
        const { result } = renderHook(() => useRmCandidateSuppliers(null), { wrapper });
        expect(result.current.fetchStatus).toBe("idle");
        expect(apiFetchMock).not.toHaveBeenCalled();
    });
});

describe("useActionAddRmCandidateToPo", () => {
    test("creates a new draft when no DRAFT PO exists for the supplier", async () => {
        apiFetchMock
            .mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 1, query: {} })
            .mockResolvedValueOnce(fullDraftPo);

        const { result } = renderHook(() => useActionAddRmCandidateToPo(), { wrapper });
        await result.current.mutateAsync({
            supplier_slug: "sup-a",
            rm_slug: "rm-a",
            qty: 50,
            unit_price: 1000,
        });

        expect(apiFetchMock).toHaveBeenNthCalledWith(
            1,
            "/purchase/po",
            expect.objectContaining({
                searchParams: expect.objectContaining({ status: "DRAFT", supplier_slug: "sup-a" }),
            }),
        );
        expect(apiFetchMock).toHaveBeenNthCalledWith(
            2,
            "/purchase/po",
            expect.objectContaining({ method: "POST" }),
        );
    });
});