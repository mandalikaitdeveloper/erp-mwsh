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

describe("forecastService mutations", () => {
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

    it("sends period deletion params through the shared query parser", async () => {
        apiFetchMock.mockResolvedValueOnce({ forecast: 1, safety_stock: 1 } as never);

        await forecastService.deleteByPeriod({ month: 1, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/period", {
            method: "DELETE",
            searchParams: expect.objectContaining({ month: 1, year: 2026 }),
        });
    });
});
