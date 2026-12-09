/** @vitest-environment jsdom */
import { INVENTORY_FG_STOCK_KEY, INVENTORY_FG_STOCK_SUMMARY_KEY } from "@/features/inventory/fg/stock/stock.queries";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@/features/inventory/fg/stock/reject/reject.service", () => ({
    list: vi.fn(async () => ({ data: [], meta: { page: 1, take: 25, total: 0, total_pages: 0 } })),
    detail: vi.fn(async () => ({})),
    create: vi.fn(async () => ({})),
    reverse: vi.fn(async () => ({})),
    uploadAttachment: vi.fn(async () => ({})),
    deleteAttachment: vi.fn(async () => ({})),
}));

import * as rejectService from "@/features/inventory/fg/stock/reject/reject.service";
import {
    useRejectFG,
    useFormRejectFG,
    useActionRejectFG,
    useRejectFGLocationOptions,
} from "@/features/inventory/fg/stock/reject/use.reject";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const clients: QueryClient[] = [];
function setup() {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(client);
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}>
            <QueryClientProvider client={client}>{children}</QueryClientProvider>
        </Provider>
    );
    return { store, client, Wrapper };
}

afterEach(() => {
    cleanup();
    clients.splice(0).forEach((c) => c.clear());
    vi.resetAllMocks();
});

describe("useRejectFG", () => {
    it("fetches list when params are provided and skips detail", async () => {
        const { Wrapper } = setup();
        const query = { page: 1, take: 25, sortBy: "created_at" as const, sortOrder: "desc" as const };
        const { result } = renderHook(() => useRejectFG(query), { wrapper: Wrapper });

        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(rejectService.list).toHaveBeenCalledWith(query);
        expect(rejectService.detail).not.toHaveBeenCalled();
    });

    it("fetches detail when slug is provided and skips list", async () => {
        const { Wrapper } = setup();
        renderHook(() => useRejectFG(undefined, "rej-slug-1"), { wrapper: Wrapper });

        await waitFor(() => expect(rejectService.detail).toHaveBeenCalledWith("rej-slug-1"));
        expect(rejectService.list).not.toHaveBeenCalled();
    });
});

describe("useFormRejectFG", () => {
    it("creates reject and invalidates fg stock, outlet stock, and forecast caches", async () => {
        const { client, Wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useFormRejectFG(), { wrapper: Wrapper });

        const payload = {
            fg_slug: "parfum-a",
            location_type: "WAREHOUSE" as const,
            location_slug: "wh-1",
            occurred_on: "2026-10-16",
            qty: 10,
            reason: "Pecah",
            idempotency_key: "11111111-1111-4111-8111-111111111111",
        };

        await act(async () => {
            await result.current.create.mutateAsync(payload);
        });

        const expectedKeys = [
            ["inventory.fg.stock.reject"],
            [INVENTORY_FG_STOCK_KEY],
            [INVENTORY_FG_STOCK_SUMMARY_KEY],
            ["outlet-stock"],
            ["forecast"],
            ["forecast-others"],
        ];
        for (const queryKey of expectedKeys) {
            expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
        }
        for (const queryKey of [["inventory", "fg", "stock", "summary"], ["inventory-fg-stock"]]) {
            expect(invalidate).not.toHaveBeenCalledWith({ queryKey, type: "all" });
        }
    });
});

describe("useActionRejectFG", () => {
    it("reverses reject and invalidates related caches", async () => {
        const { client, Wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionRejectFG(), { wrapper: Wrapper });

        const body = {
            expected_version: 1,
            idempotency_key: "22222222-2222-4222-8222-222222222222",
            reason: "Koreksi salah input",
        };

        await act(async () => {
            await result.current.reverse.mutateAsync({ slug: "rej-1", body });
        });

        expect(rejectService.reverse).toHaveBeenCalledWith("rej-1", body);
        const expectedKeys = [
            ["inventory.fg.stock.reject"],
            [INVENTORY_FG_STOCK_KEY],
            [INVENTORY_FG_STOCK_SUMMARY_KEY],
            ["outlet-stock"],
            ["forecast"],
            ["forecast-others"],
        ];
        for (const queryKey of expectedKeys) {
            expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
        }
        for (const queryKey of [["inventory", "fg", "stock", "summary"], ["inventory-fg-stock"]]) {
            expect(invalidate).not.toHaveBeenCalledWith({ queryKey, type: "all" });
        }
    });

    it("manages reverse idempotency key lifecycle across retries, changes, and success (F16)", async () => {
        const { Wrapper } = setup();
        const { result } = renderHook(() => useActionRejectFG(), { wrapper: Wrapper });

        // 1. First reverse call fails with network error after server posted
        vi.mocked(rejectService.reverse).mockRejectedValueOnce(new Error("Network error"));

        await act(async () => {
            try {
                await result.current.reverse.mutateAsync({
                    slug: "rej-1",
                    body: { expected_version: 1, reason: "Salah catat" },
                });
            } catch {
                // expected
            }
        });

        expect(rejectService.reverse).toHaveBeenCalledTimes(1);
        const firstKey = vi.mocked(rejectService.reverse).mock.calls[0]?.[1]?.idempotency_key;
        expect(firstKey).toMatch(UUID_REGEX);

        // 2. Retry sends the same key
        vi.mocked(rejectService.reverse).mockRejectedValueOnce(new Error("Network error"));

        await act(async () => {
            try {
                await result.current.reverse.mutateAsync({
                    slug: "rej-1",
                    body: { expected_version: 1, reason: "Salah catat" },
                });
            } catch {
                // expected
            }
        });

        expect(rejectService.reverse).toHaveBeenCalledTimes(2);
        const retryKey = vi.mocked(rejectService.reverse).mock.calls[1]?.[1]?.idempotency_key;
        expect(retryKey).toBe(firstKey);

        // 3. Changed reason sends a new key
        vi.mocked(rejectService.reverse).mockResolvedValueOnce({
            slug: "rev-1",
            operation: "REVERSAL",
        } as never);

        await act(async () => {
            await result.current.reverse.mutateAsync({
                slug: "rej-1",
                body: { expected_version: 1, reason: "Alasan baru yang benar" },
            });
        });

        expect(rejectService.reverse).toHaveBeenCalledTimes(3);
        const changedKey = vi.mocked(rejectService.reverse).mock.calls[2]?.[1]?.idempotency_key;
        expect(changedKey).toMatch(UUID_REGEX);
        expect(changedKey).not.toBe(firstKey);

        // 4. After success the key rotates
        vi.mocked(rejectService.reverse).mockResolvedValueOnce({
            slug: "rev-2",
            operation: "REVERSAL",
        } as never);

        await act(async () => {
            await result.current.reverse.mutateAsync({
                slug: "rej-1",
                body: { expected_version: 2, reason: "Alasan baru yang benar" },
            });
        });

        expect(rejectService.reverse).toHaveBeenCalledTimes(4);
        const postSuccessKey = vi.mocked(rejectService.reverse).mock.calls[3]?.[1]?.idempotency_key;
        expect(postSuccessKey).toMatch(UUID_REGEX);
        expect(postSuccessKey).not.toBe(changedKey);
    });

    it("uploads attachment and invalidates reject query", async () => {
        const { client, Wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionRejectFG(), { wrapper: Wrapper });

        const formData = new FormData();
        await act(async () => {
            await result.current.uploadAttachment.mutateAsync({ slug: "rej-1", formData });
        });

        expect(rejectService.uploadAttachment).toHaveBeenCalledWith("rej-1", formData);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["inventory.fg.stock.reject"], type: "all" });
    });

    it("deletes attachment and invalidates reject query", async () => {
        const { client, Wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionRejectFG(), { wrapper: Wrapper });

        const body = {
            expected_version: 1,
            idempotency_key: "33333333-3333-4333-8333-333333333333",
            reason: "Hapus lampiran salah",
        };

        await act(async () => {
            await result.current.deleteAttachment.mutateAsync({ slug: "rej-1", attachmentSlug: "att-1", body });
        });

        expect(rejectService.deleteAttachment).toHaveBeenCalledWith("rej-1", "att-1", body);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["inventory.fg.stock.reject"], type: "all" });
    });
});

describe("useRejectFGLocationOptions", () => {
    it("returns only warehouses with slugs when locationType is WAREHOUSE", () => {
        const { client, Wrapper } = setup();
        client.setQueryData(["warehouses", "fg-options"], {
            items: [{ slug: "wh-slug-1", name: "Gudang FG" }],
        });
        client.setQueryData(["outlets", { take: 100, sortOrder: "asc" }], {
            items: [{ slug: "out-slug-1", code: "OUT01", name: "Outlet Tebet" }],
        });

        const { result } = renderHook(() => useRejectFGLocationOptions("WAREHOUSE"), { wrapper: Wrapper });

        expect(result.current.options).toEqual([
            { value: "wh-slug-1", label: "Gudang FG" },
        ]);
    });

    it("returns only outlets with slugs (not code) when locationType is OUTLET", () => {
        const { client, Wrapper } = setup();
        client.setQueryData(["warehouses", "fg-options"], {
            items: [{ slug: "wh-slug-1", name: "Gudang FG" }],
        });
        client.setQueryData(["outlets", { take: 100, sortOrder: "asc" }], {
            items: [{ slug: "out-slug-1", code: "OUT01", name: "Outlet Tebet" }],
        });

        const { result } = renderHook(() => useRejectFGLocationOptions("OUTLET"), { wrapper: Wrapper });

        expect(result.current.options).toEqual([
            { value: "out-slug-1", label: "Outlet Tebet" },
        ]);
    });
});

describe("useActionRejectFG deleteAttachment variables type", () => {
    it("requires reason in the body, as the API route does", () => {
        type DeleteVariables = Parameters<ReturnType<typeof useActionRejectFG>["deleteAttachment"]["mutateAsync"]>[0];
        expectTypeOf<DeleteVariables["body"]>().toEqualTypeOf<{
            expected_version: number;
            idempotency_key: string;
            reason: string;
        }>();
    });
});
