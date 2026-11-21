/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";

const arrivalMock = vi.fn();

vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    arrival: (...args: unknown[]) => arrivalMock(...args),
}));

import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { useFormTrackingArrival } from "@/features/purchase/tracking/use.tracking";

let queryClient: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
    return <Provider store={createStore()}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></Provider>;
}

const KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const body = { expected_revision: 3, arrived_on: "2026-11-21", qc_warehouse_slug: "qc-pusat", sj_number: "SJ-1", sj_date: "2026-11-21" };
const variables = (overrides: Partial<typeof body> = {}) => ({ poSlug: "po-a", shipmentSlug: "ship-a", body: { ...body, ...overrides } });
const keys = () => arrivalMock.mock.calls.map((call) => (call[2] as { idempotency_key: string }).idempotency_key);
const response = { slug: "ship-a", revision: 4, qc_incoming: { slug: "qci-1", code: "QCI-1", status: "AWAITING_RECEIPT" } };

beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    arrivalMock.mockReset();
});
afterEach(() => {
    vi.restoreAllMocks();
});

describe("useFormTrackingArrival", () => {
    test("sends the service call with a UUID idempotency key and invalidates tracking, PO and QC incoming", async () => {
        arrivalMock.mockResolvedValueOnce(response);
        const spy = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormTrackingArrival(true), { wrapper });
        await act(async () => { await result.current.mutateAsync(variables()); });
        expect(arrivalMock.mock.calls).toEqual([["po-a", "ship-a", { ...body, idempotency_key: expect.stringMatching(KEY_PATTERN) }]]);
        expect(spy.mock.calls.map((call) => call[0])).toEqual(
            expect.arrayContaining([
                { queryKey: purchaseTrackingKeys.all, type: "all" },
                { queryKey: purchasePoKeys.all, type: "all" },
                { queryKey: qcIncomingKeys.all, type: "all" },
            ]),
        );
    });

    test("a retry of the same payload after an error reuses the key", async () => {
        arrivalMock.mockRejectedValueOnce(new ApiClientError(500, "gagal")).mockResolvedValueOnce(response);
        const { result } = renderHook(() => useFormTrackingArrival(true), { wrapper });
        await act(async () => { await result.current.mutateAsync(variables()).catch(() => undefined); });
        await act(async () => { await result.current.mutateAsync(variables()); });
        const [first, second] = keys();
        expect(first).toBe(second);
    });

    test("a changed payload gets a new key", async () => {
        arrivalMock.mockRejectedValueOnce(new ApiClientError(500, "gagal")).mockResolvedValueOnce(response);
        const { result } = renderHook(() => useFormTrackingArrival(true), { wrapper });
        await act(async () => { await result.current.mutateAsync(variables()).catch(() => undefined); });
        await act(async () => { await result.current.mutateAsync(variables({ sj_number: "SJ-2" })); });
        const [first, second] = keys();
        expect(first).not.toBe(second);
    });

    test("opening the dialog again renews the key of an unchanged payload", async () => {
        arrivalMock.mockRejectedValueOnce(new ApiClientError(500, "gagal")).mockResolvedValueOnce(response);
        const { result, rerender } = renderHook(({ open }) => useFormTrackingArrival(open), { wrapper, initialProps: { open: true } });
        await act(async () => { await result.current.mutateAsync(variables()).catch(() => undefined); });
        rerender({ open: false });
        rerender({ open: true });
        await act(async () => { await result.current.mutateAsync(variables()); });
        await waitFor(() => expect(arrivalMock).toHaveBeenCalledTimes(2));
        const [first, second] = keys();
        expect(first).not.toBe(second);
    });
});
