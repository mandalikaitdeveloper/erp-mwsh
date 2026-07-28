import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as forecastService from "@/features/forecast/forecast.service";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
    apiFetchMock.mockReset();
});

describe("forecastService.list", () => {
    it("serializes the validated shared query contract without forced casts", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);

        await forecastService.list({
            search: "parfum",
            status: "DRAFT",
            sortBy: "need_produce",
            sortOrder: "desc",
            page: 2,
            take: 50,
            horizon: 6,
            start_month: 1,
            start_year: 2026,
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast", {
            searchParams: {
                search: "parfum",
                status: "DRAFT",
                sortBy: "need_produce",
                sortOrder: "desc",
                page: 2,
                take: 50,
                horizon: 6,
                start_month: 1,
                start_year: 2026,
                month: undefined,
                year: undefined,
            },
        });
    });
});

describe("forecastService.list — shared schema boundary", () => {
    it("rejects an out-of-range horizon through the shared QueryForecastSchema", () => {
        expect(() =>
            forecastService.list({ start_month: 1, start_year: 2026, horizon: 13 }),
        ).toThrow();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    it("rejects an invalid status enum through the shared QueryForecastSchema", () => {
        expect(() =>
            forecastService.list({ status: "BOGUS" as never }),
        ).toThrow();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });
});

describe("forecastService mutations", () => {
    it("sends the run payload with required start period", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "ok", processed_fg_count: 1, processed_record_count: 1, skipped_fg_count: 0, skipped_fgs: [] } as never);

        await forecastService.run({ start_month: 1, start_year: 2026, model_used: "AUTO" });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/run", {
            method: "POST",
            json: { start_month: 1, start_year: 2026, model_used: "AUTO" },
        });
    });

    it("sends the manual ratio payload to the manual-update endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "updated" } as never);

        await forecastService.manualUpdate({
            fg_id: "11111111-1111-4111-8111-111111111111",
            month: 1,
            year: 2026,
            additional_ratio: 5,
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/manual-update", {
            method: "PATCH",
            json: {
                fg_id: "11111111-1111-4111-8111-111111111111",
                month: 1,
                year: 2026,
                additional_ratio: 5,
            },
        });
    });

    it("sends the direct final_forecast override to the manual-update endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "updated" } as never);

        await forecastService.manualUpdate({
            fg_id: "11111111-1111-4111-8111-111111111111",
            month: 1,
            year: 2026,
            final_forecast: 150,
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/manual-update", {
            method: "PATCH",
            json: {
                fg_id: "11111111-1111-4111-8111-111111111111",
                month: 1,
                year: 2026,
                final_forecast: 150,
            },
        });
    });

    it("sends period deletion params through the shared query parser", async () => {
        apiFetchMock.mockResolvedValueOnce({ forecast: 1, safety_stock: 1 } as never);

        await forecastService.deleteByPeriod({ month: 1, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/period", {
            method: "DELETE",
            searchParams: expect.objectContaining({ month: 1, year: 2026 }),
        });
    });
});
