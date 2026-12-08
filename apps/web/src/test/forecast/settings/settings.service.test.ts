import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as settingsService from "@/features/forecast/settings/settings.service";
import type {
    RequestForecastSettingDTO,
} from "@erp/shared/forecast/settings/settings.schema";

const apiFetchMock = apiFetch as unknown as Mock;

afterEach(() => {
    apiFetchMock.mockReset();
});

const warehouseSafety = { top6: { percentage: 30, sales_window_months: 3, application_months: 6 }, others: { percentage: 20, sales_window_months: 3, application_months: 3 } };

describe("settingsService.getGlobalSettings", () => {
    it("GETs /forecast/settings", async () => {
        apiFetchMock.mockResolvedValueOnce({ forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, fg_forecast_active: true, outlet_service_level: 80, warehouse_safety: warehouseSafety, fg_horizon_months: 4, auto_selection_metric: "MAE", auto_mape_threshold: null, updated_by: null, updated_at: new Date() } as never);
        await settingsService.getGlobalSettings();
        expect(apiFetchMock.mock.calls).toEqual([["/forecast/settings"]]);
    });

    it("keeps warehouse_safety of the response", async () => {
        const warehouse_safety = warehouseSafety;
        apiFetchMock.mockResolvedValueOnce({ forecast_method: "PERCENTAGE", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, fg_forecast_active: true, outlet_service_level: 80, warehouse_safety, fg_horizon_months: 4, auto_selection_metric: "MAE", auto_mape_threshold: null, updated_by: null, updated_at: new Date() } as never);
        await expect(settingsService.getGlobalSettings()).resolves.toMatchObject({ warehouse_safety });
        expect(apiFetchMock.mock.calls).toEqual([["/forecast/settings"]]);
    });

    it("rejects a response without warehouse_safety (no lock-window fallback)", async () => {
        apiFetchMock.mockResolvedValueOnce({ forecast_method: "PERCENTAGE", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, fg_forecast_active: true, outlet_service_level: 80, fg_horizon_months: 4, auto_selection_metric: "MAE", auto_mape_threshold: null, updated_by: null, updated_at: new Date() } as never);
        await expect(settingsService.getGlobalSettings()).rejects.toMatchObject({
            issues: [expect.objectContaining({ path: ["warehouse_safety"] })],
        });
        expect(apiFetchMock.mock.calls).toEqual([["/forecast/settings"]]);
    });

    it("rejects a response with an invalid scope month", async () => {
        const warehouse_safety = { top6: { percentage: 30, sales_window_months: 13, application_months: 6 }, others: { percentage: 20, sales_window_months: 3, application_months: 3 } };
        apiFetchMock.mockResolvedValueOnce({ forecast_method: "PERCENTAGE", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, fg_forecast_active: true, outlet_service_level: 80, warehouse_safety, fg_horizon_months: 4, auto_selection_metric: "MAE", auto_mape_threshold: null, updated_by: null, updated_at: new Date() } as never);
        await expect(settingsService.getGlobalSettings()).rejects.toThrow();
    });

    it("rejects a malformed payload with the shared Response schema at the boundary", async () => {
        apiFetchMock.mockResolvedValueOnce({ forecast_method: "MODEL", use_lead_time: false } as never);
        await expect(settingsService.getGlobalSettings()).rejects.toThrow();
    });
});

describe("settingsService.updateGlobalSettings", () => {
    it("PUTs to /forecast/settings with the request body", async () => {
        const body: RequestForecastSettingDTO = { forecast_method: "MODEL", use_lead_time: true, sales_history_months: 6, safety_window_months: 4, fg_forecast_active: true, outlet_service_level: 80, warehouse_safety: warehouseSafety, auto_selection_metric: "MAE", auto_mape_threshold: null };
        apiFetchMock.mockResolvedValueOnce({ ...body, fg_horizon_months: 4, updated_by: "a@b.co", updated_at: new Date() } as never);
        await settingsService.updateGlobalSettings(body);
        expect(apiFetchMock.mock.calls).toEqual([["/forecast/settings", { method: "PUT", json: body }]]);
    });

    it("PUTs warehouse_safety in the body and parses it from the response", async () => {
        const warehouse_safety = warehouseSafety;
        const body: RequestForecastSettingDTO = { forecast_method: "PERCENTAGE", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, fg_forecast_active: true, outlet_service_level: 80, warehouse_safety, auto_selection_metric: "MAE", auto_mape_threshold: null };
        apiFetchMock.mockResolvedValueOnce({ ...body, fg_horizon_months: 4, updated_by: "a@b.co", updated_at: new Date() } as never);
        await expect(settingsService.updateGlobalSettings(body)).resolves.toMatchObject({ warehouse_safety });
        expect(apiFetchMock.mock.calls).toEqual([["/forecast/settings", { method: "PUT", json: body }]]);
    });
});

describe("settingsService.updateForecastHorizon", () => {
    it("PUTs the shared horizon to /forecast/settings/horizon and parses the settings response", async () => {
        const response = { forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, fg_forecast_active: true, outlet_service_level: 80, warehouse_safety: warehouseSafety, fg_horizon_months: 6, auto_selection_metric: "MAE", auto_mape_threshold: null, updated_by: "a@b.co", updated_at: new Date() };
        apiFetchMock.mockResolvedValueOnce(response as never);
        await expect(settingsService.updateForecastHorizon({ fg_horizon_months: 6 })).resolves.toMatchObject({ fg_horizon_months: 6 });
        expect(apiFetchMock.mock.calls).toEqual([["/forecast/settings/horizon", { method: "PUT", json: { fg_horizon_months: 6 } }]]);
    });

    it("keeps warehouse_safety of the horizon response", async () => {
        const warehouse_safety = warehouseSafety;
        const response = { forecast_method: "PERCENTAGE", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, fg_forecast_active: true, outlet_service_level: 80, warehouse_safety, fg_horizon_months: 6, auto_selection_metric: "MAE", auto_mape_threshold: null, updated_by: "a@b.co", updated_at: new Date() };
        apiFetchMock.mockResolvedValueOnce(response as never);
        await expect(settingsService.updateForecastHorizon({ fg_horizon_months: 6 })).resolves.toMatchObject({ fg_horizon_months: 6, warehouse_safety });
    });

    it("rejects a response without the horizon", async () => {
        apiFetchMock.mockResolvedValueOnce({ forecast_method: "MODEL" } as never);
        await expect(settingsService.updateForecastHorizon({ fg_horizon_months: 6 })).rejects.toThrow();
    });
});

describe("settingsService.listGroups", () => {
    it("GETs /forecast/settings/groups with searchParams", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: { page: 2, take: 10, search: "g1" } } as never);
        await settingsService.listGroups({ page: 2, take: 10, search: "g1" });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/groups", { searchParams: { page: 2, take: 10, search: "g1" } });
    });

    it("rejects a paginated item that violates the shared summary schema", async () => {
        apiFetchMock.mockResolvedValueOnce({
            items: [{ id: "not-a-guid" }],
            total: 1,
            page: 1,
            take: 25,
            query: {},
        } as never);
        await expect(settingsService.listGroups()).rejects.toThrow();
    });

    it("accepts a response page with take 500", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 500, query: { page: 1, take: 500 } } as never);
        expect((await settingsService.listHistory({ page: 1, take: 500 })).take).toBe(500);
    });

    it.each([
        ["total", -1],
        ["page", 0],
        ["take", 501],
        ["query", { page: 0, take: 25 }],
    ])("rejects malformed paginated %s", async (field, value) => {
        apiFetchMock.mockResolvedValueOnce({
            items: [],
            total: 0,
            page: 1,
            take: 25,
            query: {},
            [field]: value,
        } as never);
        await expect(settingsService.listGroups()).rejects.toThrow();
    });

    it.each([
        ["missing page", { take: 25 }],
        ["missing take", { page: 1 }],
        ["string page", { page: "1", take: 25 }],
        ["string take", { page: 1, take: "25" }],
    ])("rejects response query with %s", async (_case, query) => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query } as never);
        await expect(settingsService.listGroups()).rejects.toThrow();
    });
});

describe("settingsService.getGroup", () => {
    it("GETs /forecast/settings/groups/:id with URL-encoded id", async () => {
        const group = { id: "11111111-1111-4111-8111-111111111111", name: "G1", version: 1, members: [], diagnostics: [], totals: { edar: 0, acuan: 0 }, created_at: new Date(), updated_at: new Date() };
        apiFetchMock.mockResolvedValueOnce(group as never);
        await settingsService.getGroup("abc-123");
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/groups/abc-123");
    });
});

describe("settingsService.createGroup", () => {
    it("POSTs to /forecast/settings/groups without version", async () => {
        const body = { name: "G1", members: [] };
        const group = { id: "11111111-1111-4111-8111-111111111111", name: "G1", version: 1, members: [], diagnostics: [], totals: { edar: 0, acuan: 0 }, created_at: new Date(), updated_at: new Date() };
        apiFetchMock.mockResolvedValueOnce(group as never);
        await settingsService.createGroup(body);
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/groups", { method: "POST", json: body });
    });
});

describe("settingsService.updateGroup", () => {
    it("PUTs to /forecast/settings/groups/:id with version", async () => {
        const body = { name: "G1", version: 2, members: [] };
        const group = { id: "11111111-1111-4111-8111-111111111111", name: "G1", version: 2, members: [], diagnostics: [], totals: { edar: 0, acuan: 0 }, created_at: new Date(), updated_at: new Date() };
        apiFetchMock.mockResolvedValueOnce(group as never);
        await settingsService.updateGroup("gid", body);
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/groups/gid", { method: "PUT", json: body });
    });
});

describe("settingsService.deleteGroup", () => {
    it("DELETEs /forecast/settings/groups/:id", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "ok" } as never);
        await settingsService.deleteGroup("gid");
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/groups/gid", { method: "DELETE" });
    });
});

describe("settingsService.listItemOptions", () => {
    it("GETs /forecast/settings/item-options", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: { page: 1, take: 25, search: "parfum" } } as never);
        await settingsService.listItemOptions({ search: "parfum" });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/item-options", {
            searchParams: { page: 1, take: 25, search: "parfum" },
        });
    });

    it("rejects malformed pagination query metadata", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: { take: 0 } } as never);
        await expect(settingsService.listItemOptions()).rejects.toThrow();
    });
});

describe("settingsService.previewBootstrap", () => {
    it("POSTs to /forecast/settings/groups/bootstrap-preview", async () => {
        apiFetchMock.mockResolvedValueOnce({ groups: [], diagnostics: [] } as never);
        await settingsService.previewBootstrap({ search: "x" });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/groups/bootstrap-preview", { method: "POST", json: { search: "x" } });
    });
});

describe("settingsService.confirmBootstrap", () => {
    it("POSTs to /forecast/settings/groups/bootstrap-confirm", async () => {
        const body = { groups: [{ name: "G1", members: [] }], reason: "init" };
        apiFetchMock.mockResolvedValueOnce({ groups: [], diagnostics: [] } as never);
        await settingsService.confirmBootstrap(body);
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/groups/bootstrap-confirm", { method: "POST", json: body });
    });
});

describe("settingsService.getPercentages", () => {
    it("GETs /forecast/settings/percentages with year", async () => {
        apiFetchMock.mockResolvedValueOnce([] as never);
        await settingsService.getPercentages({ year: 2026 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/percentages", { searchParams: { year: 2026 } });
    });
});

describe("settingsService.updatePercentages", () => {
    it("PUTs to /forecast/settings/percentages", async () => {
        const body = { year: 2026, values: [{ month: 1, value: 5 }] };
        apiFetchMock.mockResolvedValueOnce([] as never);
        await settingsService.updatePercentages(body);
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/percentages", { method: "PUT", json: body });
    });
});

describe("settingsService.listHistory", () => {
    it("GETs /forecast/settings/history with searchParams", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: { page: 1, take: 25, entity_type: "GROUP" } } as never);
        await settingsService.listHistory({ page: 1, take: 25, entity_type: "GROUP" });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/history", { searchParams: { page: 1, take: 25, entity_type: "GROUP" } });
    });

    it("rejects malformed pagination metadata", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: "0", page: 1, take: 25, query: {} } as never);
        await expect(settingsService.listHistory()).rejects.toThrow();
    });
});

describe("settingsService.clearHistory", () => {
    it("POSTs to /forecast/settings/history/clear with the mode payload", async () => {
        apiFetchMock.mockResolvedValueOnce({ count: 3 } as never);
        const result = await settingsService.clearHistory({ mode: "olderThan", days: 30 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/history/clear", {
            method: "POST",
            json: { mode: "olderThan", days: 30 },
        });
        expect(result.count).toBe(3);
    });

    it("rejects a malformed count response", async () => {
        apiFetchMock.mockResolvedValueOnce({ count: "3" } as never);
        await expect(settingsService.clearHistory({ mode: "all" })).rejects.toThrow();
    });
});
