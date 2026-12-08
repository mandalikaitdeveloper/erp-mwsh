import { describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/forecast/settings/settings.service", () => ({
    getGlobalSettings: vi.fn(),
    listGroups: vi.fn(),
    getGroup: vi.fn(),
    listItemOptions: vi.fn(),
    getPercentages: vi.fn(),
    listHistory: vi.fn(),
}));

import * as settingsService from "@/features/forecast/settings/settings.service";
import { settingsQueries, settingsKeys } from "@/features/forecast/settings/settings.queries";

const getGlobalMock = settingsService.getGlobalSettings as unknown as Mock;
const listGroupsMock = settingsService.listGroups as unknown as Mock;
const getGroupMock = settingsService.getGroup as unknown as Mock;
const listItemOptionsMock = settingsService.listItemOptions as unknown as Mock;
const getPercentagesMock = settingsService.getPercentages as unknown as Mock;
const listHistoryMock = settingsService.listHistory as unknown as Mock;

describe("settingsKeys", () => {
    it("builds stable scoped keys", () => {
        expect(settingsKeys.global()).toEqual(["forecast", "settings", "global"]);
        expect(settingsKeys.groups({ page: 1, take: 25 })).toEqual(["forecast", "settings", "groups", { page: 1, take: 25 }]);
        expect(settingsKeys.group("gid")).toEqual(["forecast", "settings", "group", "gid"]);
        expect(settingsKeys.itemOptions({ page: 1, take: 25 })).toEqual(["forecast", "settings", "itemOptions", { page: 1, take: 25 }]);
        expect(settingsKeys.percentages({ year: 2026 })).toEqual(["forecast", "settings", "percentages", { year: 2026 }]);
        expect(settingsKeys.history({ page: 1, take: 25 })).toEqual(["forecast", "settings", "history", { page: 1, take: 25 }]);
    });
});

describe("settingsQueries", () => {
    it("delegates global to service", async () => {
        getGlobalMock.mockResolvedValueOnce({ forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, updated_by: null, updated_at: new Date() } as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(settingsQueries.global());
        expect(getGlobalMock).toHaveBeenCalled();
    });

    it("global is always stale: a page load re-reads the shared horizon another user saved, not a 15-minute cache", async () => {
        expect(settingsQueries.global().staleTime).toBe(0);
        const setting = (horizon: number) => ({ forecast_method: "MODEL", fg_horizon_months: horizon }) as never;
        getGlobalMock.mockReset();
        getGlobalMock.mockResolvedValueOnce(setting(4)).mockResolvedValueOnce(setting(6));
        // The application client keeps other queries fresh for 15 minutes (lib/query.ts).
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15 * 60 * 1000 } } });
        // What the Forecast FG route loader runs on every page load.
        await expect(qc.query(settingsQueries.global())).resolves.toMatchObject({ fg_horizon_months: 4 });
        await expect(qc.query(settingsQueries.global())).resolves.toMatchObject({ fg_horizon_months: 6 });
        expect(getGlobalMock).toHaveBeenCalledTimes(2);
        qc.clear();
    });

    it("delegates groups to service with params", async () => {
        const params = { page: 2, take: 10 };
        listGroupsMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 10, query: params } as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(settingsQueries.groups(params));
        expect(listGroupsMock).toHaveBeenCalledWith(params);
    });

    it("delegates group detail to service with id", async () => {
        getGroupMock.mockResolvedValueOnce({} as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(settingsQueries.group("gid"));
        expect(getGroupMock).toHaveBeenCalledWith("gid");
    });

    it("delegates itemOptions to service", async () => {
        listItemOptionsMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(settingsQueries.itemOptions({ page: 1, take: 25 }));
        expect(listItemOptionsMock).toHaveBeenCalled();
    });

    it("delegates percentages to service", async () => {
        getPercentagesMock.mockResolvedValueOnce([] as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(settingsQueries.percentages({ year: 2026 }));
        expect(getPercentagesMock).toHaveBeenCalledWith({ year: 2026 });
    });

    it("delegates history to service", async () => {
        listHistoryMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(settingsQueries.history({ page: 1, take: 25 }));
        expect(listHistoryMock).toHaveBeenCalled();
    });
});
