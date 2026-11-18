/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";

const listMock = vi.fn();
const detailMock = vi.fn();
const shipmentsMock = vi.fn();
const shipmentMock = vi.fn();
const changesMock = vi.fn();
const setProductionMock = vi.fn();
const createShipmentMock = vi.fn();
const updateShipmentMock = vi.fn();

vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    list: (...args: unknown[]) => listMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    shipments: (...args: unknown[]) => shipmentsMock(...args),
    shipment: (...args: unknown[]) => shipmentMock(...args),
    changes: (...args: unknown[]) => changesMock(...args),
    setProduction: (...args: unknown[]) => setProductionMock(...args),
    createShipment: (...args: unknown[]) => createShipmentMock(...args),
    updateShipment: (...args: unknown[]) => updateShipmentMock(...args),
}));

import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import {
    useFormTrackingProduction,
    useFormTrackingShipment,
    useRefreshTracking,
    useTrackingChanges,
    useTrackingDetail,
    useTrackingList,
    useTrackingShipment,
    useTrackingShipments,
} from "@/features/purchase/tracking/use.tracking";

let queryClient: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    for (const mock of [listMock, detailMock, shipmentsMock, shipmentMock, changesMock, setProductionMock, createShipmentMock, updateShipmentMock]) {
        mock.mockReset();
    }
});

describe("tracking read hooks", () => {
    test("useTrackingList sends the exact query", async () => {
        const page = { items: [], total: 0, page: 1, take: 25, query: { tab: "active", page: 1, take: 25 } };
        listMock.mockResolvedValueOnce(page);
        const { result } = renderHook(() => useTrackingList({ tab: "active", page: 1, take: 25 }), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(listMock).toHaveBeenCalledWith({ tab: "active", page: 1, take: 25 });
    });

    test("useTrackingDetail, shipments and changes read by PO slug", async () => {
        detailMock.mockResolvedValueOnce({ slug: "po-a" });
        shipmentsMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 10 });
        changesMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 });
        const detail = renderHook(() => useTrackingDetail("po-a"), { wrapper });
        const ships = renderHook(() => useTrackingShipments("po-a", { page: 1, take: 10 }), { wrapper });
        const changes = renderHook(() => useTrackingChanges("po-a", { page: 1, take: 25 }), { wrapper });
        await waitFor(() => expect(detail.result.current.isSuccess && ships.result.current.isSuccess && changes.result.current.isSuccess).toBe(true));
        expect(detailMock).toHaveBeenCalledWith("po-a");
        expect(shipmentsMock).toHaveBeenCalledWith("po-a", { page: 1, take: 10 });
        expect(changesMock).toHaveBeenCalledWith("po-a", { page: 1, take: 25 });
    });

    test("useTrackingShipment does not fetch without a shipment slug", () => {
        const { result } = renderHook(() => useTrackingShipment("po-a", undefined), { wrapper });
        expect(result.current.fetchStatus).toBe("idle");
        expect(shipmentMock).not.toHaveBeenCalled();
    });

    test("useTrackingShipment fetches when the slug is set", async () => {
        shipmentMock.mockResolvedValueOnce({ slug: "ship-a" });
        const { result } = renderHook(() => useTrackingShipment("po-a", "ship-a"), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(shipmentMock).toHaveBeenCalledWith("po-a", "ship-a");
    });
});

describe("useFormTrackingProduction", () => {
    const body = { expected_revision: 0, stage: "WAITING" as const };

    test("adds an idempotency key and invalidates all tracking queries on success", async () => {
        setProductionMock.mockResolvedValueOnce({ revision: 1 });
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(() => result.current.mutateAsync({ poSlug: "po-a", poItemSlug: "item-a", body }));
        const [poSlug, poItemSlug, sent] = setProductionMock.mock.calls[0] as [string, string, Record<string, unknown>];
        expect([poSlug, poItemSlug]).toEqual(["po-a", "item-a"]);
        expect(sent).toMatchObject({ ...body, idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/) });
        expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchaseTrackingKeys.all }));
    });

    test("reuses the key for a retry of the same payload after a network error", async () => {
        setProductionMock.mockRejectedValueOnce(new ApiClientError(0, "Network"));
        setProductionMock.mockResolvedValueOnce({ revision: 1 });
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ poSlug: "po-a", poItemSlug: "item-a", body }).catch(() => undefined);
        });
        await act(() => result.current.mutateAsync({ poSlug: "po-a", poItemSlug: "item-a", body }));
        const keys = setProductionMock.mock.calls.map((call) => (call[2] as { idempotency_key: string }).idempotency_key);
        expect(keys[0]).toBe(keys[1]);
    });

    test("uses a new key when the payload changes", async () => {
        setProductionMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal"));
        setProductionMock.mockResolvedValueOnce({ revision: 1 });
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ poSlug: "po-a", poItemSlug: "item-a", body }).catch(() => undefined);
        });
        await act(() => result.current.mutateAsync({ poSlug: "po-a", poItemSlug: "item-a", body: { ...body, stage: "IN_PRODUCTION" } }));
        const keys = setProductionMock.mock.calls.map((call) => (call[2] as { idempotency_key: string }).idempotency_key);
        expect(keys[0]).not.toBe(keys[1]);
    });

    test("renews the key after success", async () => {
        setProductionMock.mockResolvedValue({ revision: 1 });
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(() => result.current.mutateAsync({ poSlug: "po-a", poItemSlug: "item-a", body }));
        await act(() => result.current.mutateAsync({ poSlug: "po-a", poItemSlug: "item-a", body }));
        const keys = setProductionMock.mock.calls.map((call) => (call[2] as { idempotency_key: string }).idempotency_key);
        expect(keys[0]).not.toBe(keys[1]);
    });

    test("renews the key after IDEMPOTENCY_CONFLICT", async () => {
        setProductionMock.mockRejectedValueOnce(new ApiClientError(409, "Konflik", { success: false, code: "IDEMPOTENCY_CONFLICT" }));
        setProductionMock.mockResolvedValueOnce({ revision: 1 });
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ poSlug: "po-a", poItemSlug: "item-a", body }).catch(() => undefined);
        });
        await act(() => result.current.mutateAsync({ poSlug: "po-a", poItemSlug: "item-a", body }));
        const keys = setProductionMock.mock.calls.map((call) => (call[2] as { idempotency_key: string }).idempotency_key);
        expect(keys[0]).not.toBe(keys[1]);
    });

    test("keeps the cache untouched on STALE_VERSION so the attempted input stays on screen", async () => {
        setProductionMock.mockRejectedValueOnce(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" }));
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ poSlug: "po-a", poItemSlug: "item-a", body }).catch(() => undefined);
        });
        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("useFormTrackingShipment", () => {
    test("create adds a key and invalidates tracking queries", async () => {
        createShipmentMock.mockResolvedValueOnce({ slug: "ship-a" });
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormTrackingShipment(), { wrapper });
        const body = { transport_method: "SEA", items: [{ po_item_slug: "item-a", quantity: 5 }] };
        await act(() => result.current.create.mutateAsync({ poSlug: "po-a", body }));
        expect(createShipmentMock).toHaveBeenCalledWith("po-a", { ...body, idempotency_key: expect.any(String) });
        expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchaseTrackingKeys.all }));
    });

    test("update sends the revision and a key", async () => {
        updateShipmentMock.mockResolvedValueOnce({ slug: "ship-a", revision: 2 });
        const { result } = renderHook(() => useFormTrackingShipment(), { wrapper });
        const body = { expected_revision: 1, eta_date: "2026-12-01" };
        await act(() => result.current.update.mutateAsync({ poSlug: "po-a", shipmentSlug: "ship-a", body }));
        expect(updateShipmentMock).toHaveBeenCalledWith("po-a", "ship-a", { ...body, idempotency_key: expect.any(String) });
    });

    test("update keeps the cache on STALE_VERSION", async () => {
        updateShipmentMock.mockRejectedValueOnce(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" }));
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormTrackingShipment(), { wrapper });
        await act(async () => {
            await result.current.update
                .mutateAsync({ poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, reference: "X" } })
                .catch(() => undefined);
        });
        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("useRefreshTracking", () => {
    test("invalidates every tracking query", async () => {
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useRefreshTracking(), { wrapper });
        await act(() => result.current());
        expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchaseTrackingKeys.all }));
    });
});
