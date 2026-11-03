/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";

const listMock = vi.fn();
const activeMock = vi.fn();
const createMock = vi.fn();
const updateMock = vi.fn();
const removeMock = vi.fn();

vi.mock("@/features/forecast/rm/buffer.service", () => ({
    list: (...args: unknown[]) => listMock(...args),
    active: (...args: unknown[]) => activeMock(...args),
    create: (...args: unknown[]) => createMock(...args),
    update: (...args: unknown[]) => updateMock(...args),
    remove: (...args: unknown[]) => removeMock(...args),
}));

import {
    useActionForecastBuffer,
    useFormForecastBuffer,
    useForecastBufferActive,
    useForecastBuffers,
} from "@/features/forecast/rm/use.buffer";
import { BUFFER_KEY } from "@/features/forecast/rm/buffer.queries";

function createTestWrapper() {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        </JotaiProvider>
    );
    return { wrapper, queryClient, store };
}

const expectInvalidatedListAndActive = (spy: ReturnType<typeof vi.spyOn>) => {
    expect(spy).toHaveBeenCalledWith({ queryKey: [BUFFER_KEY, "list"], type: "all" });
    expect(spy).toHaveBeenCalledWith({ queryKey: [BUFFER_KEY, "active"], type: "all" });
};

afterEach(() => {
    vi.clearAllMocks();
});

describe("read hooks", () => {
    it("useForecastBuffers fetches the list with the params", async () => {
        const { wrapper } = createTestWrapper();
        const data = { items: [{ id: 1, name: "Normal" }], total: 1, page: 1, take: 20, query: {} };
        listMock.mockResolvedValueOnce(data);

        const { result } = renderHook(() => useForecastBuffers({ page: 1, take: 20 }), { wrapper });

        await waitFor(() => expect(result.current.data).toEqual(data));
        expect(listMock).toHaveBeenCalledWith({ page: 1, take: 20 });
    });

    it("useForecastBufferActive fetches the active buffer", async () => {
        const { wrapper } = createTestWrapper();
        activeMock.mockResolvedValueOnce({ id: 3, name: "Normal", percentage: 10, is_active: true });

        const { result } = renderHook(() => useForecastBufferActive(), { wrapper });

        await waitFor(() => expect(result.current.data?.id).toBe(3));
        expect(activeMock).toHaveBeenCalledTimes(1);
    });
});

describe("useFormForecastBuffer (WRITE hook)", () => {
    it("create invalidates the list and active keys and emits a notification", async () => {
        const { wrapper, queryClient, store } = createTestWrapper();
        const spy = vi.spyOn(queryClient, "invalidateQueries");
        createMock.mockResolvedValueOnce({ id: 1 });

        const { result } = renderHook(() => useFormForecastBuffer(), { wrapper });
        await act(async () => {
            await result.current.create.mutateAsync({ name: "Lebaran", percentage: 25, is_active: false });
        });

        expect(createMock).toHaveBeenCalledWith({ name: "Lebaran", percentage: 25, is_active: false });
        expectInvalidatedListAndActive(spy);
        expect(store.get(notificationAtom)).toEqual({
            title: "Buffer RM",
            message: "Buffer berhasil ditambahkan",
        });
    });

    it("update invalidates the list and active keys and emits a notification", async () => {
        const { wrapper, queryClient, store } = createTestWrapper();
        const spy = vi.spyOn(queryClient, "invalidateQueries");
        updateMock.mockResolvedValueOnce({ id: 4 });

        const { result } = renderHook(() => useFormForecastBuffer(), { wrapper });
        await act(async () => {
            await result.current.update.mutateAsync({ id: 4, body: { name: "Baru", percentage: 12.5 } });
        });

        expect(updateMock).toHaveBeenCalledWith(4, { name: "Baru", percentage: 12.5 });
        expectInvalidatedListAndActive(spy);
        expect(store.get(notificationAtom)).toEqual({
            title: "Buffer RM",
            message: "Buffer berhasil diperbarui",
        });
    });
});

describe("useActionForecastBuffer (ACTION hook)", () => {
    it("activate sends is_active true and invalidates the list and active keys", async () => {
        const { wrapper, queryClient } = createTestWrapper();
        const spy = vi.spyOn(queryClient, "invalidateQueries");
        updateMock.mockResolvedValueOnce({ id: 2 });

        const { result } = renderHook(() => useActionForecastBuffer(), { wrapper });
        await act(async () => {
            await result.current.activate.mutateAsync(2);
        });

        expect(updateMock).toHaveBeenCalledWith(2, { is_active: true });
        expectInvalidatedListAndActive(spy);
    });

    it("deactivate sends is_active false and invalidates the list and active keys", async () => {
        const { wrapper, queryClient } = createTestWrapper();
        const spy = vi.spyOn(queryClient, "invalidateQueries");
        updateMock.mockResolvedValueOnce({ id: 2 });

        const { result } = renderHook(() => useActionForecastBuffer(), { wrapper });
        await act(async () => {
            await result.current.deactivate.mutateAsync(2);
        });

        expect(updateMock).toHaveBeenCalledWith(2, { is_active: false });
        expectInvalidatedListAndActive(spy);
    });

    it("remove deletes, invalidates the list and active keys, and emits a notification", async () => {
        const { wrapper, queryClient, store } = createTestWrapper();
        const spy = vi.spyOn(queryClient, "invalidateQueries");
        removeMock.mockResolvedValueOnce(undefined);

        const { result } = renderHook(() => useActionForecastBuffer(), { wrapper });
        await act(async () => {
            await result.current.remove.mutateAsync(9);
        });

        expect(removeMock).toHaveBeenCalledWith(9);
        expectInvalidatedListAndActive(spy);
        expect(store.get(notificationAtom)).toEqual({
            title: "Buffer RM",
            message: "Buffer berhasil dihapus",
        });
    });

    it("remove error sets errorAtom", async () => {
        const { wrapper, store } = createTestWrapper();
        removeMock.mockRejectedValueOnce(new ApiClientError(404, "Buffer tidak ditemukan"));

        const { result } = renderHook(() => useActionForecastBuffer(), { wrapper });
        await act(async () => {
            try {
                await result.current.remove.mutateAsync(9);
            } catch {
                // expected
            }
        });

        expect(store.get(errorAtom)).toEqual({ message: "Buffer tidak ditemukan" });
    });
});
