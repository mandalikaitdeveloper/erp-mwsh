import { describe, test, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as forecastRmService from "@/features/forecast/rm/rm.service";

const apiFetchMock = vi.mocked(apiFetch);

describe("forecastRmService", () => {
    beforeEach(() => apiFetchMock.mockReset());

    test("list() calls GET /forecast/rm with normalized params", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await forecastRmService.list({ page: 1, take: 25 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm", expect.objectContaining({ searchParams: expect.any(Object) }));
    });

    test("list() forwards recipe_sales_months and recipe_horizon_months to the query string", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await forecastRmService.list({ page: 1, take: 25, recipe_sales_months: 6, recipe_horizon_months: 2 });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/forecast/rm",
            expect.objectContaining({ searchParams: expect.objectContaining({ recipe_sales_months: 6, recipe_horizon_months: 2 }) }),
        );
    });

    test("run() POSTs to /forecast/rm/run", async () => {
        apiFetchMock.mockResolvedValue({ jobId: "job-1", state: "queued" } as never);
        await forecastRmService.run({ start_month: 1, start_year: 2026 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm/run", expect.objectContaining({ method: "POST" }));
    });

    test("resetByRm() DELETEs /forecast/rm/reset/:rm_slug", async () => {
        apiFetchMock.mockResolvedValue({ forecast: 0, safety_stock: 0, skipped_count: 0 } as never);
        await forecastRmService.resetByRm("kain-katun", { month: 1, year: 2026 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm/reset/kain-katun", expect.objectContaining({ method: "DELETE" }));
    });
});