/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ResponseForecastSettingSchema, WAREHOUSE_SAFETY_DEFAULTS, type ResponseForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";
import { useFGUngroupedLabelVisible } from "@/features/inventory/fg/use.fg-ungrouped-label";

const getGlobalSettings = vi.hoisted(() => vi.fn());
const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/forecast/settings/settings.service", () => ({ getGlobalSettings }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => permissionState.permissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => permissionState.permissions.has(permission)),
    }),
}));

function setting(overrides: Partial<ResponseForecastSettingDTO>): ResponseForecastSettingDTO {
    return ResponseForecastSettingSchema.parse({
        forecast_method: "PERCENTAGE",
        use_lead_time: true,
        sales_history_months: 3,
        safety_window_months: 4,
        fg_forecast_active: true,
        outlet_service_level: 80,
        warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS,
        fg_horizon_months: 4,
        auto_selection_metric: "MAE",
        auto_mape_threshold: null,
        updated_by: "tester@example.com",
        updated_at: "2026-11-26T00:00:00.000Z",
        ...overrides,
    });
}

function renderVisible() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    function wrapper({ children }: { children: ReactNode }) {
        return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    }
    return renderHook(() => useFGUngroupedLabelVisible(), { wrapper });
}

describe("useFGUngroupedLabelVisible", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:read"]);
    });

    test.each(["forecast:read", "forecast:rm:read"])(
        "is true for Percentage with FG Forecast active, read through %s",
        async (permission) => {
            permissionState.permissions = new Set([permission]);
            getGlobalSettings.mockResolvedValueOnce(setting({}));

            const { result } = renderVisible();

            await waitFor(() => expect(result.current).toBe(true));
            expect(getGlobalSettings.mock.calls).toEqual([[]]);
        },
    );

    test("is false for Model with FG Forecast active", async () => {
        getGlobalSettings.mockResolvedValueOnce(setting({ forecast_method: "MODEL" }));

        const { result } = renderVisible();

        await waitFor(() => expect(getGlobalSettings).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(result.current).toBe(false));
    });

    test("is false for Percentage with FG Forecast inactive", async () => {
        getGlobalSettings.mockResolvedValueOnce(setting({ fg_forecast_active: false }));

        const { result } = renderVisible();

        await waitFor(() => expect(getGlobalSettings).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(result.current).toBe(false));
    });

    test("is false and sends no settings request without a forecast read permission", () => {
        permissionState.permissions = new Set(["inventory:fg:read"]);

        const { result } = renderVisible();

        expect(result.current).toBe(false);
        expect(getGlobalSettings).not.toHaveBeenCalled();
    });

    test("is false while the settings load and after a load error", async () => {
        let fail: (error: Error) => void = () => undefined;
        getGlobalSettings.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));

        const { result } = renderVisible();

        expect(result.current).toBe(false);
        await waitFor(() => expect(getGlobalSettings).toHaveBeenCalledTimes(1));
        fail(new Error("settings failed"));
        await waitFor(() => expect(result.current).toBe(false));
    });
});
