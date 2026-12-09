import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/forecast/rm/rm.service", () => ({
    list: vi.fn(),
    listWorkOrders: vi.fn(),
    listOpenPo: vi.fn(),
    getWorkOrderHistory: vi.fn(),
    getModelHistory: vi.fn(),
}));
vi.mock("@/features/forecast/rm/planning.service", () => ({ report: vi.fn() }));
vi.mock("@/features/forecast/rm/recommendation-settings.service", () => ({ list: vi.fn() }));
import * as planningService from "@/features/forecast/rm/planning.service";
import * as recommendationSettingsService from "@/features/forecast/rm/recommendation-settings.service";

import * as forecastRmService from "@/features/forecast/rm/rm.service";
import { forecastRmQueries, forecastRmKeys, normalizeForecastRmQuery } from "@/features/forecast/rm/rm.queries";

const listMock = vi.mocked(forecastRmService.list);

const params = {
    page: 2,
    take: 50,
    sortBy: "need_produce" as const,
    sortOrder: "desc" as const,
    horizon: 6,
    start_month: 1,
    start_year: 2026,
};

describe("forecastRmKeys", () => {
    it("builds a stable list key with params, isolated from FG's 'forecast' namespace", () => {
        expect(forecastRmKeys.list(params)).toEqual(["forecast-rm", "list", params]);
    });
});

describe("forecastRmQueries", () => {
    it("delegates list to the service through the query client", async () => {
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 50, query: params } as never);

        const queryClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        });
        await queryClient.fetchQuery(forecastRmQueries.list(params));
        expect(listMock).toHaveBeenCalledWith(params);
    });

    it("builds history queryOptions and delegates to getWorkOrderHistory", async () => {
        const query = { month: 8, year: 2026, page: 1, take: 25 };
        expect(forecastRmKeys.history("rm-a", query)).toEqual(["forecast-rm", "history", "rm-a", query]);
        vi.mocked(forecastRmService.getWorkOrderHistory).mockResolvedValueOnce({
            items: [],
            total: 0,
            page: 1,
            take: 25,
            query,
        } as never);
        const queryClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        });
        await queryClient.fetchQuery(forecastRmQueries.history("rm-a", query));
        expect(forecastRmService.getWorkOrderHistory).toHaveBeenCalledWith("rm-a", query);
    });
});

describe("normalizeForecastRmQuery", () => {
    it.each(["FFO", "FP_IMPORT", "FP_LOCAL"] as const)("%s defaults to Sales descending", group => {
        const query = normalizeForecastRmQuery({ group });
        expect(query.sortBy).toBeUndefined();
        expect(query.sortOrder).toBe("desc");
    });
    it("applies defaults from a fixed date without mutating the caller", () => {
        const input = {};
        expect(normalizeForecastRmQuery(input, new Date("2026-07-15T00:00:00Z"))).toEqual({
            page: 1,
            take: 25,
            sortBy: "sku",
            sortOrder: "asc",
            horizon: 4,
            start_month: 7,
            start_year: 2026,
            po_months: 3,
            visibility: "VISIBLE",
        });
        expect(input).toEqual({});
    });

    it("preserves caller-supplied fields over defaults", () => {
        expect(normalizeForecastRmQuery({ page: 3, sortBy: "need_produce", sortOrder: "desc", horizon: 6, start_month: 1, start_year: 2026 }, new Date("2026-07-15T00:00:00Z"))).toEqual({
            page: 3,
            take: 25,
            sortBy: "need_produce",
            sortOrder: "desc",
            horizon: 6,
            start_month: 1,
            start_year: 2026,
            po_months: 3,
            visibility: "VISIBLE",
        });
    });

    it("normalized output carries no recipe params", () => {
        const normalized = normalizeForecastRmQuery({}, new Date("2026-07-15T00:00:00Z"));
        expect(normalized).not.toHaveProperty("recipe_sales_months");
        expect(normalized).not.toHaveProperty("recipe_horizon_months");
    });

    it("defaults po_months to 3", () => {
        const normalized = normalizeForecastRmQuery({}, new Date("2026-09-01T00:00:00.000Z"));
        expect(normalized.po_months).toBe(3);
    });

    it("keeps an explicit po_months", () => {
        const normalized = normalizeForecastRmQuery({ po_months: 6 }, new Date("2026-09-01T00:00:00.000Z"));
        expect(normalized.po_months).toBe(6);
    });
});

const ITEM_ID = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";

describe("forecastRmQueries.openPo", () => {
    it("scopes the query key by item_id and period", () => {
        const options = forecastRmQueries.openPo(ITEM_ID, { month: 7, year: 2026, page: 1, take: 25 });
        expect(options.queryKey).toEqual([
            "forecast-rm",
            "open-po",
            ITEM_ID,
            { month: 7, year: 2026, page: 1, take: 25 },
        ]);
    });
});

describe("forecastRmQueries.modelHistory", () => {
    it("keys the query under forecastRmKeys.all so a run invalidation refreshes it (N5)", () => {
        const key = forecastRmQueries.modelHistory(ITEM_ID).queryKey;
        expect(key).toEqual(["forecast-rm", "model-history", ITEM_ID]);
        expect(key.slice(0, forecastRmKeys.all.length)).toEqual([...forecastRmKeys.all]);
        expect(forecastRmKeys.modelHistory(ITEM_ID)).toEqual(key);
    });

    it("stays fresh for 30 seconds (ui.md list loading mode)", () => {
        expect(forecastRmQueries.modelHistory(ITEM_ID).staleTime).toBe(30_000);
    });

    it("keeps one key per RM", () => {
        expect(forecastRmQueries.modelHistory(ITEM_ID).queryKey).not.toEqual(forecastRmQueries.modelHistory("1a7b6d3f-9c2e-4d4b-8f80-2b3c4d5e6f70").queryKey);
    });

    it("delegates the fetch to forecastRmService.getModelHistory", async () => {
        const mocked = vi.mocked(forecastRmService.getModelHistory);
        mocked.mockResolvedValue({ item_id: ITEM_ID, sku: "KK", name: "Kain Katun", item_type: "RM", items: [] });
        const qc = new QueryClient();
        await qc.query(forecastRmQueries.modelHistory(ITEM_ID));
        expect(mocked).toHaveBeenCalledWith(ITEM_ID);
    });
});

describe("forecastRmQueries.workOrders", () => {
    it("builds a workorders key under the forecast-rm root and delegates once", async () => {
        const workOrderQuery = { page: 1, take: 25, status: "APPROVED" as const };
        expect(forecastRmQueries.workOrders(workOrderQuery).queryKey).toEqual([
            "forecast-rm",
            "workorders",
            workOrderQuery,
        ]);
const listWorkOrdersMock = vi.mocked(forecastRmService.listWorkOrders).mockResolvedValue({
            items: [], total: 0, page: 1, take: 25, query: workOrderQuery,
        } as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(forecastRmQueries.workOrders(workOrderQuery));
        expect(listWorkOrdersMock).toHaveBeenCalledTimes(1);
    });
});

describe("planning queries", () => {
    it("bulk materials use the entire filtered scope, independent of table pagination and selection", async () => {
        const params = { group: "FP_IMPORT" as const, search: "box", start_month: 10, start_year: 2026, visibility: "VISIBLE" as const, page: 3, take: 25, selected_item_ids: "page-only" };
        const first = forecastRmQueries.bulkMaterials(params);
        const second = forecastRmQueries.bulkMaterials({ ...params, page: 1, take: 100 });
        expect(first.queryKey).toEqual(second.queryKey);
        vi.mocked(planningService.report).mockResolvedValue([]);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await client.fetchQuery(first);
        expect(planningService.report).toHaveBeenCalledWith(expect.objectContaining({ group: "FP_IMPORT", search: "box", start_month: 10, start_year: 2026, visibility: "VISIBLE" }));
        expect(planningService.report).toHaveBeenCalledWith(expect.not.objectContaining({ page: expect.anything(), take: expect.anything(), selected_item_ids: expect.anything() }));
        client.clear();
    });
    it("defaults RM visibility but preserves Others behavior", () => {
        expect(normalizeForecastRmQuery({}).visibility).toBe("VISIBLE");
        expect(normalizeForecastRmQuery({ visibility: "HIDDEN" }).visibility).toBe("HIDDEN");
        expect(normalizeForecastRmQuery({ is_others: true })).not.toHaveProperty("visibility");
    });
    it("isolates list cache by grouping, visibility and period", () => {
        const params = { group: "FFO" as const, visibility: "ALL" as const, start_month: 12, start_year: 2026 };
        expect(forecastRmQueries.list(params).queryKey).toEqual(["forecast-rm", "list", params]);
        expect(forecastRmQueries.list(params).queryKey).not.toEqual(forecastRmQueries.list({ ...params, group: "FP_LOCAL" }).queryKey);
        expect(forecastRmQueries.list(params).queryKey).not.toEqual(forecastRmQueries.list({ ...params, visibility: "HIDDEN" }).queryKey);
        expect(forecastRmQueries.list(params).queryKey).not.toEqual(forecastRmQueries.list({ ...params, start_year: 2027 }).queryKey);
    });
});

describe("forecastRmQueries.recommendationSettings", () => {
    it("uses a stable key under the forecast-rm namespace, outside the 'run' branch", () => {
        expect(forecastRmKeys.recommendationSettings()).toEqual(["forecast-rm", "settings"]);
        expect(forecastRmQueries.recommendationSettings().queryKey).toEqual(["forecast-rm", "settings"]);
    });

    it("is always stale so every page load re-reads the shared horizons instead of a 15-minute cache", () => {
        expect(forecastRmQueries.recommendationSettings().staleTime).toBe(0);
    });

    it("delegates to the settings service through the query client", async () => {
        const rows = [{ group: "FFO" as const, need_horizon: 4, open_po_months: 3, updated_by: null, updated_at: new Date() }];
        vi.mocked(recommendationSettingsService.list).mockResolvedValueOnce(rows);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await expect(client.fetchQuery(forecastRmQueries.recommendationSettings())).resolves.toEqual(rows);
        expect(recommendationSettingsService.list).toHaveBeenCalledTimes(1);
        client.clear();
    });

    // rm-category-filter AC5: Bulk horizon, hide, and show pick materials from the filtered scope.
    it("bulk materials pass the category filter to the planning report", async () => {
        const params = { group: "FFO" as const, start_month: 10, start_year: 2026, category_slugs: "botol" };
        vi.mocked(planningService.report).mockResolvedValue([]);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await client.fetchQuery(forecastRmQueries.bulkMaterials(params));
        expect(planningService.report).toHaveBeenCalledWith(expect.objectContaining({ category_slugs: "botol" }));
        client.clear();
    });
});
