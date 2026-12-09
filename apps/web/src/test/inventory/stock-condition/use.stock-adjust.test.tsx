/** @vitest-environment jsdom */
import { INVENTORY_FG_STOCK_KEY, INVENTORY_FG_STOCK_SUMMARY_KEY } from "@/features/inventory/fg/stock/stock.queries";
import { INVENTORY_RM_STOCK_KEY, INVENTORY_RM_STOCK_SUMMARY_KEY } from "@/features/inventory/rm/stock/stock.queries";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@/features/inventory/rm/stock/stock.service", () => ({
    adjust: vi.fn(),
}));
vi.mock("@/features/inventory/fg/stock/stock.service", () => ({
    adjust: vi.fn(),
}));

import * as rmStockService from "@/features/inventory/rm/stock/stock.service";
import * as fgStockService from "@/features/inventory/fg/stock/stock.service";
import { useFormRMStockAdjust } from "@/features/inventory/rm/stock/use.stock";
import { useFormFGStockAdjust } from "@/features/inventory/fg/stock/use.stock";
import type { RequestAdjustRMStockDTO } from "@erp/shared/inventory/rm/stock/stock.schema";
import type { RequestAdjustFGStockDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const clients: QueryClient[] = [];
function setup() {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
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

describe("useFormRMStockAdjust idempotency key lifecycle", () => {
    it("generates a valid UUID idempotency_key", () => {
        const { Wrapper } = setup();
        const { result } = renderHook(() => useFormRMStockAdjust(true), { wrapper: Wrapper });
        expect(result.current.idempotencyKey).toMatch(UUID_REGEX);
    });

    it("generates a new key each time open transitions to true", () => {
        const { Wrapper } = setup();
        let open = false;
        const { result, rerender } = renderHook(() => useFormRMStockAdjust(open), { wrapper: Wrapper });
        expect(result.current.idempotencyKey).toMatch(UUID_REGEX);

        open = true;
        rerender();
        const keyOnOpen = result.current.idempotencyKey;
        expect(keyOnOpen).toMatch(UUID_REGEX);

        open = false;
        rerender();

        open = true;
        rerender();
        const keyOnReopen = result.current.idempotencyKey;
        expect(keyOnReopen).toMatch(UUID_REGEX);
        expect(keyOnReopen).not.toBe(keyOnOpen);
    });

    it("reuses the same idempotency key on retrying an identical payload after failure", async () => {
        const { Wrapper } = setup();
        vi.mocked(rmStockService.adjust).mockRejectedValue(new Error("Network failure"));

        const { result } = renderHook(() => useFormRMStockAdjust(true), { wrapper: Wrapper });
        const key = result.current.idempotencyKey;

        const payload: RequestAdjustRMStockDTO = {
            rm_slug: "rm-1",
            location_slug: "wh-1",
            mode: "IN",
            qty: 10,
            reason: "Adjustment",
            idempotency_key: key,
        };

        // First attempt fails
        await act(async () => {
            try {
                await result.current.mutateAsync(payload);
            } catch {
                // expected
            }
        });

        expect(rmStockService.adjust).toHaveBeenCalledTimes(1);
        const firstCallArg = vi.mocked(rmStockService.adjust).mock.calls[0]?.[0];
        expect(firstCallArg?.idempotency_key).toBe(key);

        // Second attempt with identical payload
        await act(async () => {
            try {
                await result.current.mutateAsync(payload);
            } catch {
                // expected
            }
        });

        expect(rmStockService.adjust).toHaveBeenCalledTimes(2);
        const secondCallArg = vi.mocked(rmStockService.adjust).mock.calls[1]?.[0];
        expect(secondCallArg?.idempotency_key).toBe(key);
    });

    it("generates a new key if payload changes between submissions", async () => {
        const { Wrapper } = setup();
        vi.mocked(rmStockService.adjust).mockRejectedValue(new Error("Conflict"));

        const { result } = renderHook(() => useFormRMStockAdjust(true), { wrapper: Wrapper });
        const key = result.current.idempotencyKey;

        const payload1: RequestAdjustRMStockDTO = {
            rm_slug: "rm-1",
            location_slug: "wh-1",
            mode: "IN",
            qty: 10,
            reason: "First",
            idempotency_key: key,
        };

        await act(async () => {
            try {
                await result.current.mutateAsync(payload1);
            } catch {
                // expected
            }
        });

        const payload2: RequestAdjustRMStockDTO = {
            ...payload1,
            qty: 15, // changed!
        };

        await act(async () => {
            try {
                await result.current.mutateAsync(payload2);
            } catch {
                // expected
            }
        });

        expect(rmStockService.adjust).toHaveBeenCalledTimes(2);
        const key1 = vi.mocked(rmStockService.adjust).mock.calls[0]?.[0]?.idempotency_key;
        const key2 = vi.mocked(rmStockService.adjust).mock.calls[1]?.[0]?.idempotency_key;
        expect(key1).toBe(key);
        expect(key2).toMatch(UUID_REGEX);
        expect(key2).not.toBe(key1);
    });

    it("generates a new key after a successful adjustment", async () => {
        const { Wrapper } = setup();
        vi.mocked(rmStockService.adjust).mockResolvedValue({} as never);

        const { result } = renderHook(() => useFormRMStockAdjust(true), { wrapper: Wrapper });
        const keyBefore = result.current.idempotencyKey;

        const payload: RequestAdjustRMStockDTO = {
            rm_slug: "rm-1",
            location_slug: "wh-1",
            mode: "IN",
            qty: 5,
            reason: "Success test",
            idempotency_key: keyBefore,
        };

        await act(async () => {
            await result.current.mutateAsync(payload);
        });

        expect(result.current.idempotencyKey).toMatch(UUID_REGEX);
        expect(result.current.idempotencyKey).not.toBe(keyBefore);
    });

    it("invalidates all affected consumer query keys on successful RM adjustment (F13)", async () => {
        const { client, Wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        vi.mocked(rmStockService.adjust).mockResolvedValue({} as never);

        const { result } = renderHook(() => useFormRMStockAdjust(true), { wrapper: Wrapper });
        const key = result.current.idempotencyKey;

        const payload: RequestAdjustRMStockDTO = {
            rm_slug: "rm-1",
            location_slug: "wh-1",
            mode: "IN",
            qty: 5,
            reason: "RM adjust",
            idempotency_key: key,
        };

        await act(async () => {
            await result.current.mutateAsync(payload);
        });

        const expectedKeys = [
            [INVENTORY_RM_STOCK_KEY],
            [INVENTORY_RM_STOCK_SUMMARY_KEY],
            ["outlet-stock"],
            ["forecast"],
            ["forecast-others"],
        ];
        for (const queryKey of expectedKeys) {
            expect(invalidate).toHaveBeenCalledWith({ queryKey, type: "all" });
        }
        for (const queryKey of [["inventory", "rm", "stock", "summary"], ["inventory-rm-stock"]]) {
            expect(invalidate).not.toHaveBeenCalledWith({ queryKey, type: "all" });
        }
    });
});

describe("useFormFGStockAdjust idempotency key lifecycle", () => {
    it("generates a valid UUID and rotates upon open/payload changes/success", async () => {
        const { Wrapper } = setup();
        vi.mocked(fgStockService.adjust).mockResolvedValue({} as never);

        const { result } = renderHook(() => useFormFGStockAdjust(true), { wrapper: Wrapper });
        const key = result.current.idempotencyKey;
        expect(key).toMatch(UUID_REGEX);

        const payload: RequestAdjustFGStockDTO = {
            fg_slug: "fg-1",
            location_slug: "wh-1",
            mode: "IN",
            qty: 3,
            reason: "FG adjust",
            idempotency_key: key,
        };

        await act(async () => {
            await result.current.mutateAsync(payload);
        });

        expect(fgStockService.adjust).toHaveBeenCalledWith(expect.objectContaining({ idempotency_key: key }));
        expect(result.current.idempotencyKey).not.toBe(key);
    });

    it("invalidates all affected consumer query keys on successful FG adjustment (F13)", async () => {
        const { client, Wrapper } = setup();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        vi.mocked(fgStockService.adjust).mockResolvedValue({} as never);

        const { result } = renderHook(() => useFormFGStockAdjust(true), { wrapper: Wrapper });
        const key = result.current.idempotencyKey;

        const payload: RequestAdjustFGStockDTO = {
            fg_slug: "fg-1",
            location_slug: "wh-1",
            mode: "IN",
            qty: 3,
            reason: "FG adjust",
            idempotency_key: key,
        };

        await act(async () => {
            await result.current.mutateAsync(payload);
        });

        const expectedKeys = [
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
