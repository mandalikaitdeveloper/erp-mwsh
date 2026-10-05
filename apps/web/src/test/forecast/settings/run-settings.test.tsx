// @vitest-environment jsdom
import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, test, vi } from "vitest";
import { useRunForecastSettings } from "@/features/forecast/settings/use.settings";
import { settingsKeys } from "@/features/forecast/settings/settings.queries";

const getGlobalSettings = vi.hoisted(() => vi.fn());
vi.mock("@/features/forecast/settings/settings.service", () => ({ getGlobalSettings }));

describe("run settings freshness", () => {
    test("refreshes cached method on every open and retains refresh errors", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 900000 } } });
        client.setQueryData(settingsKeys.global(), { forecast_method: "MODEL", fg_forecast_active: true });
        let finish: (value: { forecast_method: string; fg_forecast_active: boolean }) => void = () => undefined;
        getGlobalSettings.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
        function wrapper({ children }: { children: ReactNode }) {
            return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
        }
        const { result, rerender } = renderHook(({ open }) => useRunForecastSettings(open), { initialProps: { open: false }, wrapper });
        expect(getGlobalSettings).not.toHaveBeenCalled();
        rerender({ open: true });
        await waitFor(() => expect(result.current.isFetching).toBe(true));
        finish({ forecast_method: "PERCENTAGE", fg_forecast_active: true });
        await waitFor(() => expect(result.current.data?.forecast_method).toBe("PERCENTAGE"));
        expect(result.current.isFetching).toBe(false);
        rerender({ open: false });
        getGlobalSettings.mockRejectedValueOnce(new Error("refresh failed"));
        rerender({ open: true });
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.data?.forecast_method).toBe("PERCENTAGE");
        expect(getGlobalSettings).toHaveBeenCalledTimes(2);
    });
});
