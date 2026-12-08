/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";

const getGlobalSettingsMock = vi.fn();
const listGroupsMock = vi.fn();
const getGroupMock = vi.fn();
const listItemOptionsMock = vi.fn();
const getPercentagesMock = vi.fn();
const listHistoryMock = vi.fn();
const updateGlobalSettingsMock = vi.fn();
const updateForecastHorizonMock = vi.fn();
const createGroupMock = vi.fn();
const updateGroupMock = vi.fn();
const deleteGroupMock = vi.fn();
const updatePercentagesMock = vi.fn();
const previewBootstrapMock = vi.fn();
const confirmBootstrapMock = vi.fn();
const clearHistoryMock = vi.fn();

vi.mock("@/features/forecast/settings/settings.service", () => ({
    getGlobalSettings: (...a: unknown[]) => getGlobalSettingsMock(...a),
    listGroups: (...a: unknown[]) => listGroupsMock(...a),
    getGroup: (...a: unknown[]) => getGroupMock(...a),
    listItemOptions: (...a: unknown[]) => listItemOptionsMock(...a),
    getPercentages: (...a: unknown[]) => getPercentagesMock(...a),
    listHistory: (...a: unknown[]) => listHistoryMock(...a),
    updateGlobalSettings: (...a: unknown[]) => updateGlobalSettingsMock(...a),
    updateForecastHorizon: (...a: unknown[]) => updateForecastHorizonMock(...a),
    createGroup: (...a: unknown[]) => createGroupMock(...a),
    updateGroup: (...a: unknown[]) => updateGroupMock(...a),
    deleteGroup: (...a: unknown[]) => deleteGroupMock(...a),
    updatePercentages: (...a: unknown[]) => updatePercentagesMock(...a),
    previewBootstrap: (...a: unknown[]) => previewBootstrapMock(...a),
    confirmBootstrap: (...a: unknown[]) => confirmBootstrapMock(...a),
    clearHistory: (...a: unknown[]) => clearHistoryMock(...a),
}));

const navigateMock = vi.fn();
let searchState: Record<string, unknown> = {};

vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => navigateMock,
    useSearch: () => searchState,
}));

import {
    useActionForecastHorizon,
    useFormSettingsGlobal,
    useFormSettingsGroup,
    useFormSettingsPercentages,
    useActionSettingsBootstrap,
    useActionClearHistory,
    useGlobalSettings,
    useGroups,
    useGroup,
    useGroupsQuery,
    ForecastSettingsSearchSchema,
    useAnchorGroupTableState,
    useGroupTableState,
} from "@/features/forecast/settings/use.settings";
import { settingsKeys } from "@/features/forecast/settings/settings.queries";
import * as authService from "@/features/auth/auth.service";
import { accessTokenAtom, currentUserAtom, rmIssuanceEnabledAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { RM_ISSUANCE_QUERY_ROOT } from "@/features/inventory/issuance/rm/issuance.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { forecastKeys } from "@/features/forecast/forecast.queries";
import { WAREHOUSE_SAFETY_DEFAULTS, type ResponseForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";
import { QueryForecastGroupSchema } from "@erp/shared/forecast/settings/group.schema";
import type { ResponseForecastGroupDTO } from "@erp/shared/forecast/settings/group.schema";

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, qc, wrapper };
}

const settingResponse: ResponseForecastSettingDTO = {
    forecast_method: "MODEL",
    use_lead_time: true,
    sales_history_months: 3,
    safety_window_months: 4,
    warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS,
    fg_horizon_months: 4,
    fg_forecast_active: true,
    outlet_service_level: 80,
    auto_selection_metric: "MAE",
    auto_mape_threshold: null,
    updated_by: "tester@example.com",
    updated_at: new Date("2026-07-30T00:00:00.000Z"),
};

afterEach(() => {
    vi.resetAllMocks();
    searchState = {};
});

describe("useActionForecastHorizon", () => {
    it("saves the shared horizon, patches the settings cache, and refetches the Forecast FG list", async () => {
        const saved = { ...settingResponse, fg_horizon_months: 6 };
        updateForecastHorizonMock.mockResolvedValueOnce(saved);
        const { qc, store, wrapper } = makeWrapper();
        qc.setQueryData(settingsKeys.global(), settingResponse);
        const listKey = [...forecastKeys.all, "list", { horizon: 4 }];
        qc.setQueryData(listKey, { items: [], total: 0, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => useActionForecastHorizon(), { wrapper });
        act(() => {
            result.current.mutate({ fg_horizon_months: 6 });
        });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(updateForecastHorizonMock.mock.calls).toEqual([[{ fg_horizon_months: 6 }]]);
        // The select shows the saved value at once, without a settings refetch.
        expect(qc.getQueryData(settingsKeys.global())).toEqual(saved);
        expect(qc.getQueryState(listKey)?.isInvalidated).toBe(true);
        expect(store.get(notificationAtom)?.message).toBe("Horizon disimpan: 6 bulan. Berlaku untuk semua user.");
    });

    it("refreshes warehouse_safety in the settings cache from the horizon response", async () => {
        const warehouse_safety = {
            top6: { percentage: 30, sales_window_months: 3, application_months: 6 },
            others: { percentage: 20, sales_window_months: 2, application_months: 3 },
        };
        const saved: ResponseForecastSettingDTO = { ...settingResponse, fg_horizon_months: 6, warehouse_safety };
        updateForecastHorizonMock.mockResolvedValueOnce(saved);
        const { qc, wrapper } = makeWrapper();
        qc.setQueryData(settingsKeys.global(), settingResponse);
        const { result } = renderHook(() => useActionForecastHorizon(), { wrapper });
        act(() => {
            result.current.mutate({ fg_horizon_months: 6 });
        });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(qc.getQueryData<ResponseForecastSettingDTO>(settingsKeys.global())?.warehouse_safety).toEqual(warehouse_safety);
    });

    it("keeps the cached horizon and writes the API error to errorAtom on failure", async () => {
        updateForecastHorizonMock.mockRejectedValueOnce(new ApiClientError(403, "Tidak punya akses"));
        const { qc, store, wrapper } = makeWrapper();
        qc.setQueryData(settingsKeys.global(), settingResponse);
        const { result } = renderHook(() => useActionForecastHorizon(), { wrapper });
        act(() => {
            result.current.mutate({ fg_horizon_months: 6 });
        });
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(qc.getQueryData(settingsKeys.global())).toEqual(settingResponse);
        expect(store.get(errorAtom)?.message).toBe("Tidak punya akses");
    });
});

describe("useFormSettingsGlobal", () => {
    it("has explicit ApiClientError generic and invalidates global key on success", async () => {
        updateGlobalSettingsMock.mockResolvedValueOnce(settingResponse);
        const { qc, wrapper } = makeWrapper();
        qc.setQueryData(settingsKeys.global(), settingResponse);
        const { result } = renderHook(() => useFormSettingsGlobal(), { wrapper });
        act(() => {
            result.current.mutate({ forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS });
        });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(updateGlobalSettingsMock).toHaveBeenCalled();
        expect(qc.getQueryState(settingsKeys.global())?.isInvalidated).toBe(true);
    });

    it("invalidates the Forecast RM list query on success so recipe_safety_stock_avg refetches", async () => {
        updateGlobalSettingsMock.mockResolvedValueOnce(settingResponse);
        const { qc, wrapper } = makeWrapper();
        const rmKey = forecastRmKeys.list({ start_month: 1, start_year: 2026 });
        qc.setQueryData(rmKey, { items: [], total: 0, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => useFormSettingsGlobal(), { wrapper });
        act(() => {
            result.current.mutate({ forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS });
        });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(qc.getQueryState(rmKey)?.isInvalidated).toBe(true);
    });

    it("writes the API error message to errorAtom on failure", async () => {
        updateGlobalSettingsMock.mockRejectedValueOnce(
            new ApiClientError(403, "Permission required: forecast:settings"),
        );
        const { store, wrapper } = makeWrapper();
        const { result } = renderHook(() => useFormSettingsGlobal(), { wrapper });
        act(() => {
            result.current.mutate({ forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS });
        });
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(store.get(errorAtom)).toEqual({
            message: "Permission required: forecast:settings",
        });
    });
});

describe("useFormSettingsGlobal: warehouse_safety", () => {
    it("sends warehouse_safety in the PUT body", async () => {
        const warehouse_safety = {
            top6: { percentage: 30, sales_window_months: 3, application_months: 6 },
            others: { percentage: 20, sales_window_months: 2, application_months: 3 },
        };
        updateGlobalSettingsMock.mockResolvedValueOnce({ ...settingResponse, warehouse_safety });
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useFormSettingsGlobal(), { wrapper });
        const body = { forecast_method: "PERCENTAGE" as const, use_lead_time: false, sales_history_months: 3, safety_window_months: 4, warehouse_safety };
        act(() => {
            result.current.mutate(body);
        });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(updateGlobalSettingsMock.mock.calls).toEqual([[body]]);
    });
});

// AC27 (BR4, BR5): a saved FG Forecast mode reaches the sidebar without a new login.
describe("useFormSettingsGlobal: the RM Issuance flag after a save", () => {
    const SAVE_BODY = { forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS } as const;
    const adminUser = (flag?: boolean): AuthUser => ({
        id: "admin", email: "admin@example.test", status: "ACTIVE", role: "staff", permissions: ["forecast:settings"],
        profile: { first_name: "Admin", last_name: null, photo: null },
        ...(flag === undefined ? {} : { features: { rm_issuance_enabled: flag } }),
    });
    const meAnswer = (flag: boolean) => ({ account: { ...adminUser(flag), created_at: "x" } });
    afterEach(() => vi.restoreAllMocks());
    function signedInWrapper(flag: boolean) {
        const made = makeWrapper();
        made.store.set(accessTokenAtom, "ADMIN-TOKEN");
        made.store.set(currentUserAtom, adminUser(flag));
        return made;
    }

    it("reads /me again with the live token and hides the RM Issuance menu when FG Forecast becomes active", async () => {
        updateGlobalSettingsMock.mockResolvedValueOnce({ ...settingResponse, fg_forecast_active: true });
        const me = vi.spyOn(authService, "me").mockResolvedValueOnce(meAnswer(false) as never);
        const { store, wrapper } = signedInWrapper(true);
        const { result } = renderHook(() => useFormSettingsGlobal(), { wrapper });
        expect(store.get(rmIssuanceEnabledAtom)).toBe(true);

        act(() => result.current.mutate({ ...SAVE_BODY, fg_forecast_active: true }));

        await waitFor(() => expect(store.get(rmIssuanceEnabledAtom)).toBe(false));
        expect(me.mock.calls).toEqual([["ADMIN-TOKEN"]]);
    });

    it("brings the RM Issuance menu back when FG Forecast becomes inactive again", async () => {
        updateGlobalSettingsMock.mockResolvedValueOnce({ ...settingResponse, fg_forecast_active: false });
        vi.spyOn(authService, "me").mockResolvedValueOnce(meAnswer(true) as never);
        const { store, wrapper } = signedInWrapper(false);
        const { result } = renderHook(() => useFormSettingsGlobal(), { wrapper });

        act(() => result.current.mutate({ ...SAVE_BODY, fg_forecast_active: false }));

        await waitFor(() => expect(store.get(rmIssuanceEnabledAtom)).toBe(true));
    });

    it("invalidates the RM Issuance list and rekap queries so a stale list never shows", async () => {
        updateGlobalSettingsMock.mockResolvedValueOnce(settingResponse);
        vi.spyOn(authService, "me").mockResolvedValueOnce(meAnswer(false) as never);
        const { qc, wrapper } = signedInWrapper(true);
        const listKey = [...RM_ISSUANCE_QUERY_ROOT, "list", { take: 50 }];
        const rekapKey = [...RM_ISSUANCE_QUERY_ROOT, "rekap", { year: 2026 }];
        qc.setQueryData(listKey, { items: [] });
        qc.setQueryData(rekapKey, { items: [] });
        const { result } = renderHook(() => useFormSettingsGlobal(), { wrapper });

        act(() => result.current.mutate({ ...SAVE_BODY, fg_forecast_active: true }));

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(qc.getQueryState(listKey)?.isInvalidated).toBe(true);
        expect(qc.getQueryState(rekapKey)?.isInvalidated).toBe(true);
    });

    it("keeps the success toast and shows no error toast when the /me refresh fails after a confirmed save", async () => {
        updateGlobalSettingsMock.mockResolvedValueOnce(settingResponse);
        vi.spyOn(authService, "me").mockRejectedValueOnce(new ApiClientError(500, "boom"));
        const { store, wrapper } = signedInWrapper(true);
        const { result } = renderHook(() => useFormSettingsGlobal(), { wrapper });
        expect(result.current.menuRefreshFailed).toBe(false);

        act(() => result.current.mutate({ ...SAVE_BODY, fg_forecast_active: true }));

        await waitFor(() => expect(result.current.menuRefreshFailed).toBe(true));
        expect(store.get(notificationAtom)).toEqual({ title: "Pengaturan Forecast", message: "Pengaturan global berhasil disimpan" });
        expect(store.get(errorAtom).message).toBe("");
        expect(store.get(rmIssuanceEnabledAtom)).toBe(true);
    });

    it("Muat Ulang reads /me again and clears the failed state", async () => {
        updateGlobalSettingsMock.mockResolvedValueOnce(settingResponse);
        const me = vi.spyOn(authService, "me")
            .mockRejectedValueOnce(new ApiClientError(500, "boom"))
            .mockResolvedValueOnce(meAnswer(false) as never);
        const { store, wrapper } = signedInWrapper(true);
        const { result } = renderHook(() => useFormSettingsGlobal(), { wrapper });
        act(() => result.current.mutate({ ...SAVE_BODY, fg_forecast_active: true }));
        await waitFor(() => expect(result.current.menuRefreshFailed).toBe(true));

        await act(() => result.current.reloadMenu());

        expect(result.current.menuRefreshFailed).toBe(false);
        expect(store.get(rmIssuanceEnabledAtom)).toBe(false);
        expect(me).toHaveBeenCalledTimes(2);
    });

    it("Muat Ulang that fails again keeps the failed state", async () => {
        const me = vi.spyOn(authService, "me").mockRejectedValue(new ApiClientError(500, "boom"));
        const { wrapper } = signedInWrapper(true);
        const { result } = renderHook(() => useFormSettingsGlobal(), { wrapper });

        await act(() => result.current.reloadMenu());

        expect(result.current.menuRefreshFailed).toBe(true);
        expect(me).toHaveBeenCalledTimes(1);
    });

    it("does not read /me after a failed save", async () => {
        updateGlobalSettingsMock.mockRejectedValueOnce(new ApiClientError(403, "Permission required: forecast:settings"));
        const me = vi.spyOn(authService, "me");
        const { wrapper } = signedInWrapper(true);
        const { result } = renderHook(() => useFormSettingsGlobal(), { wrapper });

        act(() => result.current.mutate({ ...SAVE_BODY, fg_forecast_active: true }));

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(me).not.toHaveBeenCalled();
        expect(result.current.menuRefreshFailed).toBe(false);
    });
});

describe("useFormSettingsGroup", () => {
    it("create uses explicit ResponseForecastGroupDTO generic and invalidates groups key", async () => {
        const groupResponse = { id: "g-1", name: "G", version: 1, members: [], diagnostics: [], totals: { edar: 0, acuan: 0 }, created_at: new Date(), updated_at: new Date() } as ResponseForecastGroupDTO;
        createGroupMock.mockResolvedValueOnce(groupResponse);
        const { qc, wrapper } = makeWrapper();
        qc.setQueryData(settingsKeys.groups({ page: 1, take: 25 }), { items: [], total: 0, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => useFormSettingsGroup(), { wrapper });
        act(() => {
            result.current.create.mutate({ name: "G", members: [] });
        });
        await waitFor(() => expect(result.current.create.isSuccess).toBe(true));
        expect(createGroupMock).toHaveBeenCalledWith({ name: "G", members: [] });
        expect(qc.getQueryState(settingsKeys.groups({ page: 1, take: 25 }))?.isInvalidated).toBe(true);
    });

    it("update passes id and version-bearing body and invalidates group detail", async () => {
        const groupResponse = { id: "g-1", name: "G", version: 2, members: [], diagnostics: [], totals: { edar: 0, acuan: 0 }, created_at: new Date(), updated_at: new Date() } as ResponseForecastGroupDTO;
        updateGroupMock.mockResolvedValueOnce(groupResponse);
        const { qc, wrapper } = makeWrapper();
        qc.setQueryData(settingsKeys.group("g-1"), groupResponse);
        const { result } = renderHook(() => useFormSettingsGroup(), { wrapper });
        act(() => {
            result.current.update.mutate({ id: "g-1", body: { name: "G", version: 2, members: [] } });
        });
        await waitFor(() => expect(result.current.update.isSuccess).toBe(true));
        expect(updateGroupMock).toHaveBeenCalledWith("g-1", { name: "G", version: 2, members: [] });
        expect(qc.getQueryState(settingsKeys.group("g-1"))?.isInvalidated).toBe(true);
    });

    it("update suppresses the global error toast for a 409 conflict", async () => {
        updateGroupMock.mockRejectedValueOnce(new ApiClientError(409, "Forecast group version sudah berubah"));
        const { store, wrapper } = makeWrapper();
        const { result } = renderHook(() => useFormSettingsGroup(), { wrapper });
        act(() => {
            result.current.update.mutate({ id: "g-1", body: { name: "G", version: 1, members: [] } });
        });
        await waitFor(() => expect(result.current.update.isError).toBe(true));
        expect(store.get(errorAtom)).toEqual({ message: "", details: [] });
    });

    it("update writes non-409 API errors to errorAtom", async () => {
        updateGroupMock.mockRejectedValueOnce(
            new ApiClientError(403, "Permission required: forecast:settings"),
        );
        const { store, wrapper } = makeWrapper();
        const { result } = renderHook(() => useFormSettingsGroup(), { wrapper });
        act(() => {
            result.current.update.mutate({ id: "g-1", body: { name: "G", version: 1, members: [] } });
        });
        await waitFor(() => expect(result.current.update.isError).toBe(true));
        expect(store.get(errorAtom)).toEqual({
            message: "Permission required: forecast:settings",
        });
    });

    it("delete invalidates groups list on success", async () => {
        deleteGroupMock.mockResolvedValueOnce({ message: "ok" });
        const { qc, wrapper } = makeWrapper();
        qc.setQueryData(settingsKeys.groups({ page: 1, take: 25 }), { items: [], total: 0, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => useFormSettingsGroup(), { wrapper });
        act(() => {
            result.current.remove.mutate({ id: "g-1" });
        });
        await waitFor(() => expect(result.current.remove.isSuccess).toBe(true));
        expect(deleteGroupMock).toHaveBeenCalledWith("g-1");
        expect(qc.getQueryState(settingsKeys.groups({ page: 1, take: 25 }))?.isInvalidated).toBe(true);
    });
});

describe("useFormSettingsPercentages", () => {
    it("invalidates percentages key on success", async () => {
        updatePercentagesMock.mockResolvedValueOnce([]);
        const { qc, wrapper } = makeWrapper();
        qc.setQueryData(settingsKeys.percentages({ year: 2026 }), []);
        const { result } = renderHook(() => useFormSettingsPercentages(), { wrapper });
        act(() => {
            result.current.mutate({ year: 2026, values: [{ month: 1, value: 5 }] });
        });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(qc.getQueryState(settingsKeys.percentages({ year: 2026 }))?.isInvalidated).toBe(true);
    });
});

describe("useActionSettingsBootstrap", () => {
    it("confirm invalidates groups key on success", async () => {
        confirmBootstrapMock.mockResolvedValueOnce({ groups: [], diagnostics: [] });
        const { qc, wrapper } = makeWrapper();
        qc.setQueryData(settingsKeys.groups({ page: 1, take: 25 }), { items: [], total: 0, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => useActionSettingsBootstrap(), { wrapper });
        act(() => {
            result.current.confirm.mutate({ groups: [{ name: "G", members: [] }] });
        });
        await waitFor(() => expect(result.current.confirm.isSuccess).toBe(true));
        expect(qc.getQueryState(settingsKeys.groups({ page: 1, take: 25 }))?.isInvalidated).toBe(true);
    });
});

describe("useActionClearHistory", () => {
    it("invalidates the history key on success", async () => {
        clearHistoryMock.mockResolvedValueOnce({ count: 2 });
        const { qc, wrapper } = makeWrapper();
        qc.setQueryData(settingsKeys.history({ page: 1, take: 25 }), { items: [], total: 0, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => useActionClearHistory(), { wrapper });
        act(() => {
            result.current.mutate({ mode: "all" });
        });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(clearHistoryMock).toHaveBeenCalledWith({ mode: "all" });
        expect(qc.getQueryState(settingsKeys.history({ page: 1, take: 25 }))?.isInvalidated).toBe(true);
    });
});

describe("useGlobalSettings / useGroups / useGroup query key scoping", () => {
    it("does not fetch global settings for a navigation actor without RM permission", async () => {
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useGlobalSettings(false), { wrapper });
        await act(async () => { await result.current.refetch(); });
        expect(getGlobalSettingsMock).not.toHaveBeenCalled();
    });
    it("useGlobalSettings reads the global key", async () => {
        getGlobalSettingsMock.mockResolvedValueOnce(settingResponse);
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useGlobalSettings(), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(getGlobalSettingsMock).toHaveBeenCalled();
    });

    it("useGroups reads the scoped groups key", async () => {
        listGroupsMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} });
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useGroups({ page: 1, take: 25 }), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(listGroupsMock).toHaveBeenCalledWith({ page: 1, take: 25 });
    });

    it("useGroup with undefined id uses skipToken and reads no detail", async () => {
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useGroup(undefined), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(getGroupMock).not.toHaveBeenCalled();
    });

    it("useGroup with id reads the detail key", async () => {
        getGroupMock.mockResolvedValueOnce({ id: "g-1", name: "G", version: 1, members: [], diagnostics: [], totals: { edar: 0, acuan: 0 }, created_at: new Date(), updated_at: new Date() } as ResponseForecastGroupDTO);
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useGroup("g-1"), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(getGroupMock).toHaveBeenCalledWith("g-1");
    });
});

describe("useGroupsQuery wrapper", () => {
    it("flattens items into data and exposes meta", async () => {
        listGroupsMock.mockResolvedValueOnce({ items: [{ id: "g-1", name: "G", version: 1, member_count: 0, warning_count: 0, totals: { edar: 0, acuan: 0 }, updated_at: new Date() }], total: 1, page: 1, take: 25, query: {} });
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useGroupsQuery({ page: 1, take: 25 }), { wrapper });
        await waitFor(() => expect(result.current.data).toHaveLength(1));
        expect(result.current.meta?.total).toBe(1);
    });
});

describe("ForecastSettingsSearchSchema & useAnchorGroupTableState (C1)", () => {
    it("parses deep link ?section=anchor&search=kertas&page=2 into typed search params", () => {
        const parsed = ForecastSettingsSearchSchema.parse({
            section: "anchor",
            search: "kertas",
            page: "2",
        });
        expect(parsed.section).toBe("anchor");
        expect(parsed.search).toBe("kertas");
        expect(parsed.page).toBe(2);
    });

    it("parses ?section=anchor and TableState consumes default take 25 (C1)", () => {
        const parsed = ForecastSettingsSearchSchema.parse({
            section: "anchor",
        });
        expect(parsed.take).toBeUndefined();

        searchState = parsed;
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useAnchorGroupTableState(), { wrapper });

        expect(result.current.queryParams.take).toBe(25);
    });

    it("useAnchorGroupTableState initializes from search state and updates URL on page change", () => {
        searchState = { section: "anchor", search: "kertas", page: 2 };
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useAnchorGroupTableState(), { wrapper });

        expect(result.current.search).toBe("kertas");
        expect(result.current.queryParams).toEqual({
            page: 2,
            take: 25,
            search: "kertas",
        });

        act(() => {
            result.current.setPage(3);
        });
        expect(navigateMock).toHaveBeenCalled();
    });

    it("useGroupTableState sends a take left by Anchor (250, 500) that the group query schema accepts", () => {
        for (const take of [250, 500]) {
            searchState = ForecastSettingsSearchSchema.parse({ section: "groups", take: String(take) });
            const { wrapper } = makeWrapper();
            const { result } = renderHook(() => useGroupTableState(), { wrapper });
            expect(result.current.queryParams.take).toBe(take);
            expect(QueryForecastGroupSchema.safeParse(result.current.queryParams).success).toBe(true);
        }
    });

    it("B2: validates search per section (rejects 101 chars for groups, accepts for anchor)", () => {
        const query101 = "a".repeat(101);

        // section=groups rejects 101 characters
        const groupsResult = ForecastSettingsSearchSchema.safeParse({
            section: "groups",
            search: query101,
        });
        expect(groupsResult.success).toBe(false);

        // section=anchor accepts 101 characters (up to 150)
        const anchorResult = ForecastSettingsSearchSchema.safeParse({
            section: "anchor",
            search: query101,
        });
        expect(anchorResult.success).toBe(true);
        if (anchorResult.success) {
            expect(anchorResult.data.search).toBe(query101);
        }

        // section=groups accepts 100 characters
        const groups100 = ForecastSettingsSearchSchema.safeParse({
            section: "groups",
            search: "a".repeat(100),
        });
        expect(groups100.success).toBe(true);

        // section=groups accepts 101 characters if trimmed to <= 100
        const groupsTrimmed = ForecastSettingsSearchSchema.safeParse({
            section: "groups",
            search: "   " + "a".repeat(98) + "   ",
        });
        expect(groupsTrimmed.success).toBe(true);
    });
});
