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
    useActionAddFragranceRmCandidateToPo,
    useActionAddRmCandidateToPo,
    useRmCandidateSuppliers,
    useRmCandidates,
} from "@/features/purchase/po/candidates/use.candidates";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { fullDraftPoFixture } from "@/test/purchase/po/fixtures";

const apiFetchMock = vi.mocked(apiFetch);

const existingDraftListRow = {
    slug: "po-existing",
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
    created_by: "buyer@test.local",
    updated_by: "buyer@test.local",
    created_at: "2026-08-14T00:00:00.000Z",
    updated_at: "2026-08-14T00:00:00.000Z",
    item_count: 1,
    ordered_qty: 100,
    net_received_qty: 0,
    missing_qty: 0,
    cancelled_qty: 0,
    open_qty: 100,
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
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates", {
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
            .mockResolvedValueOnce(fullDraftPoFixture);

        const { result } = renderHook(() => useActionAddRmCandidateToPo(), { wrapper });
        await result.current.mutateAsync({
            supplier_slug: "sup-a",
            rm_slug: "rm-a",
            qty: 50,
            unit_price: 1000,
            currency: "IDR",
        });

        expect(apiFetchMock).toHaveBeenNthCalledWith(
            1,
            "/purchase/po",
            expect.objectContaining({
                searchParams: expect.objectContaining({ status: "DRAFT", supplier_slug: "sup-a" }),
            }),
        );
        // manual_qty must equal ordered_qty here — this flow never sets
        // allocations, and the BE enforces ordered_qty === manual_qty +
        // sum(allocations) on every item (po.service.ts validateDraftItems).
        expect(apiFetchMock).toHaveBeenNthCalledWith(
            2,
            "/purchase/po",
            expect.objectContaining({
                method: "POST",
                json: expect.objectContaining({
                    items: [expect.objectContaining({ rm_slug: "rm-a", ordered_qty: 50, manual_qty: 50, allocations: [] })],
                }),
            }),
        );
    });

    test("creates a non-IDR draft with the exchange snapshot supplied by the drawer", async () => {
        apiFetchMock
            .mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 1, query: {} })
            .mockResolvedValueOnce(fullDraftPoFixture);

        const { result } = renderHook(() => useActionAddRmCandidateToPo(), { wrapper });
        await result.current.mutateAsync({
            supplier_slug: "sup-usd",
            rm_slug: "rm-a",
            qty: 50,
            unit_price: 5,
            currency: "USD",
            exchange_rate: 16000,
            exchange_rate_date: "2026-08-15T00:00:00.000Z",
        });

        // The old flow fetched /master/exchange-rates inside the action; the
        // new flow must not. (A stale-query refetch of the draft list may still
        // follow the POST — it re-requests /purchase/po, never the rate source.)
        expect(apiFetchMock.mock.calls.map(([path]) => path)).not.toContain("/master/exchange-rates");
        expect(apiFetchMock).toHaveBeenNthCalledWith(
            2,
            "/purchase/po",
            expect.objectContaining({
                method: "POST",
                json: expect.objectContaining({
                    exchange_rate: 16000,
                    exchange_rate_date: "2026-08-15T00:00:00.000Z",
                    items: [expect.objectContaining({ rm_slug: "rm-a", unit_price: 5 })],
                }),
            }),
        );
    });

    test("keeps an existing non-IDR draft exchange snapshot when appending", async () => {
        const existingUsdDraft = {
            ...fullDraftPoFixture,
            currency: "USD" as const,
            exchange_rate: 15500,
            exchange_rate_date: new Date("2026-08-14T00:00:00.000Z"),
            items: [],
        };
        apiFetchMock
            .mockResolvedValueOnce({ items: [{ ...existingDraftListRow, currency: "USD" }], total: 1, page: 1, take: 1, query: {} })
            .mockResolvedValueOnce(existingUsdDraft)
            .mockResolvedValueOnce(fullDraftPoFixture);

        const { result } = renderHook(() => useActionAddRmCandidateToPo(), { wrapper });
        await result.current.mutateAsync({
            supplier_slug: "sup-usd",
            rm_slug: "rm-b",
            qty: 10,
            unit_price: 5,
            currency: "USD",
            exchange_rate: 16000,
            exchange_rate_date: "2026-08-15T00:00:00.000Z",
        });

        expect(apiFetchMock).toHaveBeenNthCalledWith(
            3,
            "/purchase/po/po-existing",
            expect.objectContaining({
                method: "PUT",
                json: expect.objectContaining({
                    exchange_rate: 15500,
                    exchange_rate_date: "2026-08-14T00:00:00.000Z",
                }),
            }),
        );
    });

    test("appends a new line to an existing draft with manual_qty === ordered_qty", async () => {
        const existingDraft = { ...fullDraftPoFixture, items: [] };
        apiFetchMock
            .mockResolvedValueOnce({ items: [existingDraftListRow], total: 1, page: 1, take: 1, query: {} })
            .mockResolvedValueOnce(existingDraft)
            .mockResolvedValueOnce(fullDraftPoFixture);

        const { result } = renderHook(() => useActionAddRmCandidateToPo(), { wrapper });
        await result.current.mutateAsync({
            supplier_slug: "sup-a",
            rm_slug: "rm-b",
            qty: 75,
            unit_price: 2000,
            currency: "IDR",
        });

        expect(apiFetchMock).toHaveBeenNthCalledWith(
            3,
            "/purchase/po/po-existing",
            expect.objectContaining({
                method: "PUT",
                json: expect.objectContaining({
                    items: [expect.objectContaining({ rm_slug: "rm-b", ordered_qty: 75, manual_qty: 75, allocations: [] })],
                }),
            }),
        );
    });

    test("preserves existing line metadata and initializes appended line metadata", async () => {
        const deliveryDate = new Date("2026-09-10T00:00:00.000Z");
        const existingDraft = {
            ...fullDraftPoFixture,
            items: [{
                slug: "poi-existing",
                rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "KG" },
                ordered_qty: 100,
                net_received_qty: 0,
                missing_qty: 0,
                cancelled_qty: 0,
                open_qty: 100,
                manual_qty: 100,
                unit_price: 1000,
                line_total: 100000,
                line_total_idr: 100000,
                expected_delivery_date: deliveryDate,
                estimated_arrival_date: null,
                notes: "Keep chilled",
                override_reason: "Approved supplier quote",
                allocations: [],
            }],
        };
        apiFetchMock
            .mockResolvedValueOnce({ items: [existingDraftListRow], total: 1, page: 1, take: 1, query: {} })
            .mockResolvedValueOnce(existingDraft)
            .mockResolvedValueOnce(fullDraftPoFixture);

        const { result } = renderHook(() => useActionAddRmCandidateToPo(), { wrapper });
        await result.current.mutateAsync({
            supplier_slug: "sup-a",
            rm_slug: "rm-b",
            qty: 75,
            unit_price: 2000,
            currency: "IDR",
        });

        expect(apiFetchMock).toHaveBeenNthCalledWith(
            3,
            "/purchase/po/po-existing",
            expect.objectContaining({
                method: "PUT",
                json: expect.objectContaining({
                    items: [
                        expect.objectContaining({
                            item_slug: "poi-existing",
                            rm_slug: "rm-a",
                            ordered_qty: 100,
                            manual_qty: 100,
                            expected_delivery_date: deliveryDate.toISOString(),
                            notes: "Keep chilled",
                            override_reason: "Approved supplier quote",
                        }),
                        expect.objectContaining({
                            rm_slug: "rm-b",
                            expected_delivery_date: null,
                            notes: null,
                            override_reason: null,
                        }),
                    ],
                }),
            }),
        );
    });

    test("merges into an existing line for the same RM, bumping manual_qty by the added qty", async () => {
        const deliveryDate = new Date("2026-09-12T00:00:00.000Z");
        const existingDraft = {
            ...fullDraftPoFixture,
            items: [{
                slug: "poi-existing",
                rm: { slug: "rm-b", code: "RM-B", name: "RM B", uom: "KG" },
                ordered_qty: 100,
                net_received_qty: 0,
                missing_qty: 0,
                cancelled_qty: 0,
                open_qty: 100,
                manual_qty: 20,
                unit_price: 2000,
                line_total: 200000,
                line_total_idr: 200000,
                expected_delivery_date: deliveryDate,
                estimated_arrival_date: null,
                notes: "Preserve merge notes",
                override_reason: "Preserve merge reason",
                allocations: [{ work_order_id: 1, month: 8, year: 2026, approved_qty: 80, allocated_qty: 80, cancelled_qty: 0, active_qty: 80 }],
            }],
        };
        apiFetchMock
            .mockResolvedValueOnce({ items: [existingDraftListRow], total: 1, page: 1, take: 1, query: {} })
            .mockResolvedValueOnce(existingDraft)
            .mockResolvedValueOnce(fullDraftPoFixture);

        const { result } = renderHook(() => useActionAddRmCandidateToPo(), { wrapper });
        await result.current.mutateAsync({
            supplier_slug: "sup-a",
            rm_slug: "rm-b",
            qty: 30,
            unit_price: 2000,
            currency: "IDR",
        });

        // Merged line: ordered_qty 100 -> 130, manual_qty 20 -> 50 (both +30),
        // allocation (80) untouched — 130 === 50 + 80 still holds.
        expect(apiFetchMock).toHaveBeenNthCalledWith(
            3,
            "/purchase/po/po-existing",
            expect.objectContaining({
                json: expect.objectContaining({
                    items: [expect.objectContaining({
                        item_slug: "poi-existing",
                        rm_slug: "rm-b",
                        ordered_qty: 130,
                        manual_qty: 50,
                        unit_price: 2000,
                        expected_delivery_date: deliveryDate.toISOString(),
                        notes: "Preserve merge notes",
                        override_reason: "Preserve merge reason",
                        allocations: [{ work_order_id: 1, allocated_qty: 80 }],
                    })],
                }),
            }),
        );
    });

    test("invalidates candidates queries on success so the card drops the added RM", async () => {
        apiFetchMock
            .mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 1, query: {} })
            .mockResolvedValueOnce(fullDraftPoFixture);

        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        qc.setQueryData(candidatesKeys.list({ month: 8, year: 2026 }), []);
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );

        const { result } = renderHook(() => useActionAddRmCandidateToPo(), { wrapper: qcWrapper });
        await result.current.mutateAsync({
            supplier_slug: "sup-a",
            rm_slug: "rm-a",
            qty: 50,
            unit_price: 1000,
            currency: "IDR",
        });

        const keyRoots = invalidateSpy.mock.calls.map(([opts]) => (opts as { queryKey?: unknown[] }).queryKey?.[0]);
        expect(keyRoots).toContain(candidatesKeys.all[0]);
        expect(qc.getQueryState(candidatesKeys.list({ month: 8, year: 2026 }))?.isInvalidated).toBe(true);
    });
});

describe("useActionAddFragranceRmCandidateToPo", () => {
    test("invalidates candidate and PO roots after the scoped action succeeds", async () => {
        apiFetchMock.mockResolvedValueOnce(fullDraftPoFixture);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );
        const { result } = renderHook(() => useActionAddFragranceRmCandidateToPo(), { wrapper: qcWrapper });

        await result.current.mutateAsync({
            rmSlug: "rm-a",
            body: { supplier_slug: "sup-a", qty: 1, unit_price: 1000, currency: "IDR" },
        });

        const roots = invalidateSpy.mock.calls.map(([options]) => options?.queryKey?.[0]);
        expect(roots).toContain(candidatesKeys.all[0]);
        expect(roots).toContain(purchasePoKeys.all[0]);
    });
});
