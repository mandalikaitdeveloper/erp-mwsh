import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as forecastService from "@/features/forecast/forecast.service";
import type {
    ResponseForecastCountDTO,
    ResponseForecastMutationDTO,
    ResponseForecastResetDTO,
} from "@erp/shared/forecast/forecast.schema";
import { type ResponseForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";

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

    it("fetches async run status by encoded job ID", async () => {
        apiFetchMock.mockResolvedValueOnce({
            jobId: "job/1",
            state: "queued",
            progress: { processed_fg_count: 0, processed_record_count: 0 },
        } as never);

        await forecastService.getRunStatus("job/1");

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/run/job%2F1");
    });

    it("sends the manual ratio payload to the manual-update endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "updated" } as never);

        await forecastService.manualUpdate({
            fg_slug: "parfum-a",
            month: 1,
            year: 2026,
            additional_ratio: 5,
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/manual-update", {
            method: "PATCH",
            json: {
                fg_slug: "parfum-a",
                month: 1,
                year: 2026,
                additional_ratio: 5,
            },
        });
    });

    it("sends the direct final_forecast override to the manual-update endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "updated" } as never);

        await forecastService.manualUpdate({
            fg_slug: "parfum-a",
            month: 1,
            year: 2026,
            final_forecast: 150,
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/manual-update", {
            method: "PATCH",
            json: {
                fg_slug: "parfum-a",
                month: 1,
                year: 2026,
                final_forecast: 150,
            },
        });
    });

    it("sends the safety ratio payload to the safety-ratio endpoint", async () => {
        const response = {
            message: "safety ratio updated",
        } satisfies ResponseForecastMutationDTO;
        apiFetchMock.mockResolvedValueOnce(response as never);

        const result = await forecastService.upsertSafetyRatio({
            fg_slug: "parfum-a",
            month: 1,
            year: 2026,
            add_ss_ratio: 7,
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/safety-ratio", {
            method: "PATCH",
            json: {
                fg_slug: "parfum-a",
                month: 1,
                year: 2026,
                add_ss_ratio: 7,
            },
        });
        expect(result).toBe(response);
    });

    it("sends the finalize period to the finalize endpoint", async () => {
        const response = { count: 3 } satisfies ResponseForecastCountDTO;
        apiFetchMock.mockResolvedValueOnce(response as never);

        const result = await forecastService.finalize({ month: 1, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/finalize", {
            method: "PATCH",
            json: { month: 1, year: 2026 },
        });
        expect(result).toBe(response);
    });

    it("sends period deletion params through the shared query parser", async () => {
        apiFetchMock.mockResolvedValueOnce({ forecast: 1, safety_stock: 1 } as never);

        await forecastService.deleteByPeriod({ month: 1, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/period", {
            method: "DELETE",
            searchParams: expect.objectContaining({ month: 1, year: 2026 }),
        });
    });

    it("encodes the FG slug and sends validated reset search params", async () => {
        const response = {
            forecast: 2,
            safety_stock: 1,
            skipped_count: 0,
        } satisfies ResponseForecastResetDTO;
        apiFetchMock.mockResolvedValueOnce(response as never);

        const result = await forecastService.resetByFg("parfum/a", {
            month: 1,
            year: 2026,
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/reset/parfum%2Fa", {
            method: "DELETE",
            searchParams: {
                search: undefined,
                status: undefined,
                sortBy: undefined,
                sortOrder: undefined,
                page: undefined,
                take: undefined,
                horizon: undefined,
                start_month: undefined,
                start_year: undefined,
                month: 1,
                year: 2026,
            },
        });
        expect(result).toBe(response);
    });

    it("forwards the exact bulk reset payload", async () => {
        const response = {
            forecast: 4,
            safety_stock: 2,
            skipped_count: 1,
        } satisfies ResponseForecastResetDTO;
        const body = {
            fg_slugs: ["parfum-a", "parfum-b"],
            month: 1,
            year: 2026,
        };
        apiFetchMock.mockResolvedValueOnce(response as never);

        const result = await forecastService.bulkReset(body);

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/bulk-reset", {
            method: "PATCH",
            json: body,
        });
        expect(result).toBe(response);
    });
});

describe("forecastService settings", () => {
    it("gets settings without request options", async () => {
        const response = {
            forecast_method: "MODEL" as const,
            use_lead_time: true,
            sales_history_months: 3,
            safety_window_months: 4,
            updated_by: "planner@example.com",
            updated_at: new Date("2026-01-01T00:00:00.000Z"),
        } satisfies ResponseForecastSettingDTO;
        apiFetchMock.mockResolvedValueOnce(response as never);

        const result = await forecastService.getSetting();

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings");
        expect(result).toBe(response);
    });

    it("updates settings with the exact request body", async () => {
        const body = { forecast_method: "MODEL" as const, use_lead_time: false, sales_history_months: 3, safety_window_months: 4 };
        const response = {
            forecast_method: "MODEL" as const,
            use_lead_time: false,
            sales_history_months: 3,
            safety_window_months: 4,
            updated_by: "planner@example.com",
            updated_at: new Date("2026-01-02T00:00:00.000Z"),
        } satisfies ResponseForecastSettingDTO;
        apiFetchMock.mockResolvedValueOnce(response as never);

        const result = await forecastService.updateSetting(body);

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings", {
            method: "PUT",
            json: body,
        });
        expect(result).toBe(response);
    });
});
