/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider, skipToken } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
vi.mock("@/features/master/unit-conversion/unit-conversion.service", () => ({
    list: vi.fn(), detail: vi.fn(), convert: vi.fn(), create: vi.fn(), update: vi.fn(), deleteUnitConversion: vi.fn(),
}));
import { itemUnitConversionQueries } from "@/features/item/item-unit-conversion.queries";
import * as service from "@/features/master/unit-conversion/unit-conversion.service";
import { unitConversionQueries, UNIT_CONVERSION_KEY } from "@/features/master/unit-conversion/unit-conversion.queries";
import { useFormUnitConversion, useActionUnitConversion } from "@/features/master/unit-conversion/use.unit-conversion";

afterEach(() => vi.clearAllMocks());

it("keys and pages conversion lists and skips inactive reads", () => {
    const query = unitConversionQueries.infiniteList({ search: "absorb" });
    expect(query.queryKey).toEqual([UNIT_CONVERSION_KEY, "list", { search: "absorb" }]);
    expect(query.maxPages).toBe(10);
    expect(query.staleTime).toBe(30_000);
    expect(query.initialPageParam).toBe(1);
    expect(query.getNextPageParam({ page: 1, take: 20, total: 60, items: [], query: {} }, [], 1, [])).toBe(2);
    expect(unitConversionQueries.detail(null).queryFn).toBe(skipToken);
    expect(unitConversionQueries.convert(null, null).queryFn).toBe(skipToken);
});

it("invalidates conversion queries after writes", async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={createStore()}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    const { result } = renderHook(() => ({ form: useFormUnitConversion(), action: useActionUnitConversion() }), { wrapper });
    const body = { name: "Absorb", base_unit_id: 1, levels: [] };
    result.current.form.create.mutate(body);
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: [UNIT_CONVERSION_KEY], type: "all" }));
    result.current.form.update.mutate({ id: 7, body: { ...body, version: 1 } });
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(2));
    result.current.action.deleteUnitConversion.mutate(7);
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(3));
    expect(vi.mocked(service.create).mock.calls).toEqual([[body]]);
    expect(vi.mocked(service.update).mock.calls).toEqual([[7, { ...body, version: 1 }]]);
    expect(vi.mocked(service.deleteUnitConversion).mock.calls).toEqual([[7]]);
});

it("invalidates item conversion list and detail after each master write", async () => {
    const client = new QueryClient();
    const itemListKey = itemUnitConversionQueries.list(1).queryKey;
    const itemDetailKey = itemUnitConversionQueries.detail(7).queryKey;
    expect(itemListKey[0]).toBe(UNIT_CONVERSION_KEY);
    expect(itemDetailKey[0]).toBe(UNIT_CONVERSION_KEY);
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={createStore()}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    const { result } = renderHook(() => ({ form: useFormUnitConversion(), action: useActionUnitConversion() }), { wrapper });
    const body = { name: "Absorb", base_unit_id: 1, levels: [] };
    for (const run of [() => result.current.form.create.mutate(body), () => result.current.form.update.mutate({ id: 7, body: { ...body, version: 1 } }), () => result.current.action.deleteUnitConversion.mutate(7)]) {
        client.setQueryData(itemListKey, { pages: [], pageParams: [] });
        client.setQueryData(itemDetailKey, { id: 7, name: "Absorb", base_unit: { id: 1, name: "KG" }, levels: [], units: [], item_count: 0, version: 1, updated_by: null, updated_at: new Date() });
        run();
        await waitFor(() => expect(client.getQueryState(itemDetailKey)?.isInvalidated).toBe(true));
        expect(client.getQueryState(itemListKey)?.isInvalidated).toBe(true);
    }
});

it("shows the server message without invalidation when deletion is rejected", async () => {
    const { errorAtom } = await import("@/shared/store");
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    vi.mocked(service.deleteUnitConversion).mockRejectedValueOnce(new ApiClientError(409, "Konversi masih digunakan"));
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    const { result } = renderHook(() => useActionUnitConversion(), { wrapper });
    result.current.deleteUnitConversion.mutate(1);
    await waitFor(() => expect(store.get(errorAtom).message).toBe("Konversi masih digunakan"));
    expect(invalidate).not.toHaveBeenCalled();
});

it("hides unexpected deletion errors", async () => {
    const { errorAtom } = await import("@/shared/store");
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    vi.mocked(service.deleteUnitConversion).mockRejectedValueOnce(new Error("internal detail"));
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    const { result } = renderHook(() => useActionUnitConversion(), { wrapper });
    result.current.deleteUnitConversion.mutate(1);
    await waitFor(() => expect(store.get(errorAtom).message).toBe("Gagal menghapus konversi. Coba lagi."));
});
