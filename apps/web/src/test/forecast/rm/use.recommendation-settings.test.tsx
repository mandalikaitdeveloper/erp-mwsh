/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

const listSettingsMock = vi.fn();
const updateSettingsMock = vi.fn();
vi.mock("@/features/forecast/rm/recommendation-settings.service", () => ({
    list: (...a: unknown[]) => listSettingsMock(...a),
    update: (...a: unknown[]) => updateSettingsMock(...a),
}));
vi.mock("@/features/forecast/rm/rm.service", () => ({ list: vi.fn() }));
vi.mock("@/features/forecast/rm/planning.service", () => ({ report: vi.fn() }));

const navigateMock = vi.fn();
let searchState: Record<string, unknown> = {};
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => navigateMock,
    useSearch: () => searchState,
}));

import { useForecastRmTableState } from "@/features/forecast/rm/use.rm";
import { useActionRmRecommendationSetting } from "@/features/forecast/rm/use.recommendation-settings";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { notificationAtom } from "@/shared/store";

const SETTINGS = [
    { group: "FFO" as const, need_horizon: 6, open_po_months: 4, updated_by: null, updated_at: new Date() },
    { group: "FP_IMPORT" as const, need_horizon: 2, open_po_months: 1, updated_by: null, updated_at: new Date() },
    { group: "FP_LOCAL" as const, need_horizon: 4, open_po_months: 3, updated_by: null, updated_at: new Date() },
];

let client: QueryClient;
let store: ReturnType<typeof createStore>;
function wrapper({ children }: { children: ReactNode }) {
    return <JotaiProvider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></JotaiProvider>;
}

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    store = createStore();
    listSettingsMock.mockResolvedValue(SETTINGS);
    searchState = {};
});
afterEach(() => { vi.clearAllMocks(); client.clear(); });

describe("useForecastRmTableState horizon source", () => {
    it("takes horizon and po_months from the saved group settings, ignoring URL values", async () => {
        searchState = { group: "FFO", horizon: 2, po_months: 1, start_month: 1, start_year: 2026 };
        const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
        await waitFor(() => expect(result.current.horizon).toBe(6));
        expect(result.current.po_months).toBe(4);
        expect(result.current.queryParams.horizon).toBe(6);
        expect(result.current.queryParams.po_months).toBe(4);
    });

    it("keeps URL horizon for Master RM (no group) and never loads settings", async () => {
        searchState = { horizon: 2, po_months: 1 };
        const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
        expect(result.current.horizon).toBe(2);
        expect(result.current.po_months).toBe(1);
        expect(result.current.queryParams.horizon).toBe(2);
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(listSettingsMock).not.toHaveBeenCalled();
    });

    it("follows the settings cache so a save by another hook moves the table to the new horizon", async () => {
        searchState = { group: "FP_IMPORT" };
        const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
        await waitFor(() => expect(result.current.horizon).toBe(2));
        act(() => {
            client.setQueryData(forecastRmKeys.recommendationSettings(), SETTINGS.map((row) => row.group === "FP_IMPORT" ? { ...row, need_horizon: 11 } : row));
        });
        await waitFor(() => expect(result.current.horizon).toBe(11));
        expect(result.current.queryParams.horizon).toBe(11);
    });
});

describe("useActionRmRecommendationSetting", () => {
    it("PUTs the group, patches the settings cache at once, invalidates RM lists, and notifies", async () => {
        const saved = { ...SETTINGS[0], need_horizon: 8, updated_by: "a@b.c" };
        updateSettingsMock.mockResolvedValueOnce(saved);
        client.setQueryData(forecastRmKeys.recommendationSettings(), SETTINGS);
        client.setQueryData(forecastRmKeys.list({ group: "FFO", horizon: 6 }), { items: [], total: 0, page: 1, take: 25, query: {} });
        client.setQueryData(forecastRmKeys.runStatus("job-1"), { state: "completed" });

        const { result } = renderHook(() => useActionRmRecommendationSetting(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ group: "FFO", need_horizon: 8, open_po_months: 4 }); });

        expect(updateSettingsMock).toHaveBeenCalledWith("FFO", { need_horizon: 8, open_po_months: 4 });
        const cached = client.getQueryData<typeof SETTINGS>(forecastRmKeys.recommendationSettings());
        expect(cached?.find((row) => row.group === "FFO")).toEqual(saved);
        expect(cached?.find((row) => row.group === "FP_IMPORT")).toEqual(SETTINGS[1]);
        expect(client.getQueryState(forecastRmKeys.list({ group: "FFO", horizon: 6 }))?.isInvalidated).toBe(true);
        expect(client.getQueryState(forecastRmKeys.runStatus("job-1"))?.isInvalidated).toBe(false);
        expect(store.get(notificationAtom)?.message).toContain("FFO");
    });
});
