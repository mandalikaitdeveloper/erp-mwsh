// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { notificationAtom, errorAtom } from "@/shared/store";
import { useActionUnfinalizeForecastOthers } from "@/features/forecast/others/use.others";
import { useActionUnfinalizeForecastRm } from "@/features/forecast/rm/use.rm";

const mocks = vi.hoisted(() => ({ others: vi.fn(), rm: vi.fn() }));
vi.mock("@/features/forecast/forecast.service", () => ({ unfinalizeOthers: mocks.others }));
vi.mock("@/features/forecast/rm/rm.service", () => ({ unfinalize: mocks.rm }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(), useSearch: () => ({}) }));

describe.each([
    { name: "Others", hook: useActionUnfinalizeForecastOthers, mock: mocks.others, keys: ["forecast-others", "forecast", "forecast.recipe.bom"] },
    { name: "RM", hook: useActionUnfinalizeForecastRm, mock: mocks.rm, keys: ["forecast-rm", "forecast-others"] },
])("Unfinalize $name", ({ hook, mock, keys }) => {
    function setup() {
        mock.mockReset();
        const store = createStore();
        const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
        for (const key of keys) qc.setQueryData([key, "list"], []);
        const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={qc}>{children}</QueryClientProvider></Provider>;
        return { ...renderHook(hook, { wrapper }), store, qc };
    }
    it.each([0, 2])("handles count %s and invalidates related caches", async count => {
        const { result, store, qc } = setup();
        mock.mockResolvedValueOnce({ count });
        act(() => result.current.mutate({ month: 9, year: 2026 }));
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(mock).toHaveBeenCalledWith({ month: 9, year: 2026 });
        expect(store.get(notificationAtom)?.message).toContain(count ? "dibuka kembali" : "Tidak ada");
        for (const key of keys) expect(qc.getQueryState([key, "list"])?.isInvalidated).toBe(true);
    });
    it("surfaces errors without success notification or cache invalidation", async () => {
        const { result, store, qc } = setup();
        const before = store.get(notificationAtom);
        mock.mockRejectedValueOnce(new Error("Tidak diizinkan"));
        act(() => result.current.mutate({ month: 9, year: 2026 }));
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(store.get(errorAtom)?.message).toBe("Tidak diizinkan");
        expect(store.get(notificationAtom)).toEqual(before);
        for (const key of keys) expect(qc.getQueryState([key, "list"])?.isInvalidated).toBe(false);
    });
});
