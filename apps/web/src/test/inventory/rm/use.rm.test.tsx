/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

vi.mock("@/features/inventory/rm/rm.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    restore: vi.fn(),
    hardDelete: vi.fn(),
    clean: vi.fn(),
}));

import * as rmService from "@/features/inventory/rm/rm.service";
import { useActionInventoryRM } from "@/features/inventory/rm/use.rm";
import { notificationAtom, errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";

const softDeleteMock = vi.mocked(rmService.softDelete);
const restoreMock = vi.mocked(rmService.restore);
const cleanMock = vi.mocked(rmService.clean);

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({
        defaultOptions: { mutations: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, qc, wrapper };
}

beforeEach(() => {
    softDeleteMock.mockReset();
    restoreMock.mockReset();
    cleanMock.mockReset();
});

afterEach(() => {
    vi.clearAllMocks();
});

describe("useActionInventoryRM.softDelete", () => {
    it("calls the service with the slug and notifies on success", async () => {
        const { store, wrapper } = makeWrapper();
        softDeleteMock.mockResolvedValueOnce({ deleted: true });
        const { result } = renderHook(() => useActionInventoryRM(), { wrapper });
        await act(async () => {
            await result.current.softDelete.mutateAsync("fo-rose");
        });
        expect(softDeleteMock).toHaveBeenCalledWith("fo-rose");
        expect(store.get(notificationAtom).title).toBe("Hapus RM");
    });

    it("sets errorAtom on failure", async () => {
        const { store, wrapper } = makeWrapper();
        softDeleteMock.mockRejectedValueOnce(
            new ApiClientError(500, "Server error", undefined),
        );
        const { result } = renderHook(() => useActionInventoryRM(), { wrapper });
        await act(async () => {
            try {
                await result.current.softDelete.mutateAsync("fo-rose");
            } catch {
                /* expected */
            }
        });
        expect(store.get(errorAtom).message).toBe("Server error");
    });
});

describe("useActionInventoryRM.restore", () => {
    it("calls the service with the slug", async () => {
        const { wrapper } = makeWrapper();
        restoreMock.mockResolvedValueOnce({ restored: true });
        const { result } = renderHook(() => useActionInventoryRM(), { wrapper });
        await act(async () => {
            await result.current.restore.mutateAsync("fo-rose");
        });
        expect(restoreMock).toHaveBeenCalledWith("fo-rose");
    });
});

describe("useActionInventoryRM.clean", () => {
    it("sets notification with the purged count", async () => {
        const { store, wrapper } = makeWrapper();
        cleanMock.mockResolvedValueOnce({ deleted: 7 });
        const { result } = renderHook(() => useActionInventoryRM(), { wrapper });
        await act(async () => {
            await result.current.clean.mutateAsync();
        });
        expect(store.get(notificationAtom).message).toContain("7");
    });
});

describe("useActionInventoryRM invalidation", () => {
    it("invalidates the forecast-rm cache so Forecast RM refetches", async () => {
        const { qc, wrapper } = makeWrapper();
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        restoreMock.mockResolvedValueOnce({ restored: true });
        const { result } = renderHook(() => useActionInventoryRM(), { wrapper });
        await act(async () => {
            await result.current.restore.mutateAsync("fo-rose");
        });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["forecast-rm"], type: "all" });
    });
});
