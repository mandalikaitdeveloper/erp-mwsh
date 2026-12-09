import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as forecastService from "@/features/forecast/forecast.service";
import { buildForecastTableReportRequest } from "@/features/forecast/use.forecast-report";
import type {
    ResponseForecastCountDTO,
    ResponseForecastMutationDTO,
    ResponseForecastResetDTO,
} from "@erp/shared/forecast/forecast.schema";

const apiFetchMock = vi.mocked(apiFetch);
const ITEM_A = "11111111-1111-4111-8111-111111111111";
const ITEM_B = "22222222-2222-4222-8222-222222222222";

afterEach(() => {
    apiFetchMock.mockReset();
    vi.mocked(apiFetchBlob).mockReset();
});

describe("forecastService.list", () => {
    it("forwards the selected CSV column order without pagination scope changes", async () => {
        vi.mocked(apiFetchBlob).mockResolvedValueOnce(new Blob(["csv"]));
        await forecastService.exportCsv({ search: "parfum", horizon: 4, export_columns: "need_produce,fg_name,forecast-values,fg_code" });
        expect(apiFetchBlob).toHaveBeenCalledWith("/forecast/export", {
            searchParams: expect.objectContaining({ search: "parfum", horizon: 4, export_columns: "need_produce,fg_name,forecast-values,fg_code" }),
            headers: { Accept: "text/csv" },
        });
    });
    it("forwards Pure mode alongside filters, period and selected columns", async () => {
        vi.mocked(apiFetchBlob).mockResolvedValueOnce(new Blob(["csv"]));
        await forecastService.exportCsv({ export_mode: "PURE", is_others: true, start_month: 1, start_year: 2026, export_columns: "fg_code,forecast-values" });
        expect(apiFetchBlob).toHaveBeenCalledWith("/forecast/export", expect.objectContaining({ searchParams: expect.objectContaining({ export_mode: "PURE", is_others: true, start_month: 1, start_year: 2026, export_columns: "fg_code,forecast-values" }) }));
    });
    it("serializes the validated shared query contract without forced casts", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} } as never);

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
                is_others: undefined,
            },
        });
    });

    it("forwards the FG Others discriminator through the shared query contract", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: { is_others: true } } as never);

        await forecastService.list({ is_others: true, page: 1, take: 25 });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast", {
            searchParams: expect.objectContaining({ is_others: true }),
        });
    });

    it("forwards the temporary view flag to the list, the CSV export, and the report request", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        vi.mocked(apiFetchBlob).mockResolvedValueOnce(new Blob(["csv"]));

        await forecastService.list({ temporary_view: true, page: 1, take: 25 });
        await forecastService.exportCsv({ temporary_view: true, export_columns: "fg_code" });
        const report = buildForecastTableReportRequest({ scope: "ALL", query: { temporary_view: true }, columnIds: ["fg_code"], selectedIds: [] });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast", { searchParams: expect.objectContaining({ temporary_view: true }) });
        expect(apiFetchBlob).toHaveBeenCalledWith("/forecast/export", expect.objectContaining({ searchParams: expect.objectContaining({ temporary_view: true }) }));
        expect(report.query).toMatchObject({ temporary_view: true });
    });
});

describe("forecastService.list — shared schema boundary", () => {
    it("rejects list items that violate the shared response schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [{ item_id: "invalid" }], total: 1, page: 1, take: 25, query: {} } as never);
        await expect(forecastService.list({ page: 1, take: 25 })).rejects.toThrow();
    });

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
        apiFetchMock.mockResolvedValueOnce({ jobId: "job-1", state: "queued" } as never);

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
            item_id: ITEM_A,
            month: 1,
            year: 2026,
            additional_ratio: 5,
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/manual-update", {
            method: "PATCH",
            json: {
                item_id: ITEM_A,
                month: 1,
                year: 2026,
                additional_ratio: 5,
            },
        });
    });

    it("sends the direct final_forecast override to the manual-update endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "updated" } as never);

        await forecastService.manualUpdate({
            item_id: ITEM_A,
            month: 1,
            year: 2026,
            final_forecast: 150,
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/manual-update", {
            method: "PATCH",
            json: {
                item_id: ITEM_A,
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
            item_id: ITEM_A,
            month: 1,
            year: 2026,
            add_ss_ratio: 7,
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/safety-ratio", {
            method: "PATCH",
            json: {
                item_id: ITEM_A,
                month: 1,
                year: 2026,
                add_ss_ratio: 7,
            },
        });
        expect(result).toEqual(response);
    });

    it("sends the finalize period to the finalize endpoint", async () => {
        const response = { count: 3 } satisfies ResponseForecastCountDTO;
        apiFetchMock.mockResolvedValueOnce(response as never);

        const result = await forecastService.finalize({ month: 1, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/finalize", {
            method: "PATCH",
            json: { month: 1, year: 2026 },
        });
        expect(result).toEqual(response);
    });

    it("sends Others finalization to its isolated endpoint", async () => {
        const response = { count: 2 } satisfies ResponseForecastCountDTO;
        apiFetchMock.mockResolvedValueOnce(response as never);

        const result = await forecastService.finalizeOthers({ month: 1, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/others/finalize", {
            method: "PATCH",
            json: { month: 1, year: 2026 },
        });
        expect(result).toEqual(response);
    });

    it.each([
        ["unfinalize", "/forecast/unfinalize"],
        ["unfinalizeOthers", "/forecast/others/unfinalize"],
    ] as const)("sends %s to %s", async (fn, path) => {
        const response = { count: 4 } satisfies ResponseForecastCountDTO;
        apiFetchMock.mockResolvedValueOnce(response as never);

        const result = await forecastService[fn]({ month: 1, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith(path, {
            method: "PATCH",
            json: { month: 1, year: 2026 },
        });
        expect(result).toEqual(response);
    });

    it("sends period deletion params through the shared query parser", async () => {
        apiFetchMock.mockResolvedValueOnce({ forecast: 1, safety_stock: 1, skipped_count: 0 } as never);

        await forecastService.deleteByPeriod({ month: 1, year: 2026 });

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/period", {
            method: "DELETE",
            searchParams: expect.objectContaining({ month: 1, year: 2026 }),
        });
    });

    it("puts the item id in the path and sends validated reset search params", async () => {
        const response = {
            forecast: 2,
            safety_stock: 1,
            skipped_count: 0,
        } satisfies ResponseForecastResetDTO;
        apiFetchMock.mockResolvedValueOnce(response as never);

        const result = await forecastService.resetByFg(ITEM_A, {
            month: 1,
            year: 2026,
        });

        expect(apiFetchMock).toHaveBeenCalledWith(`/forecast/reset/${ITEM_A}`, {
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
        expect(result).toEqual(response);
    });

    it("forwards the exact bulk reset payload", async () => {
        const response = {
            forecast: 4,
            safety_stock: 2,
            skipped_count: 1,
        } satisfies ResponseForecastResetDTO;
        const body = {
            item_ids: [ITEM_A, ITEM_B],
            month: 1,
            year: 2026,
        };
        apiFetchMock.mockResolvedValueOnce(response as never);

        const result = await forecastService.bulkReset(body);

        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/bulk-reset", {
            method: "PATCH",
            json: body,
        });
        expect(result).toEqual(response);
    });
});

describe("product filters", () => {
    it("forwards category_slug, size and gender to the list and export endpoints", async () => {
        const { apiFetch, apiFetchBlob } = await import("@/lib/api");
        vi.mocked(apiFetch).mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} });
        vi.mocked(apiFetchBlob).mockResolvedValueOnce(new Blob());
        const { list, exportCsv } = await import("@/features/forecast/forecast.service");
        await list({ category_slug: "edp", size: 100, gender: "WOMEN", start_month: 1, start_year: 2026 });
        expect(vi.mocked(apiFetch).mock.calls.at(-1)?.[1]).toMatchObject({ searchParams: expect.objectContaining({ category_slug: "edp", size: 100, gender: "WOMEN" }) });
        await exportCsv({ category_slug: "edp", size: 100, gender: "WOMEN", start_month: 1, start_year: 2026 });
        expect(vi.mocked(apiFetchBlob).mock.calls.at(-1)?.[1]).toMatchObject({ searchParams: expect.objectContaining({ category_slug: "edp", size: 100, gender: "WOMEN" }) });
    });
});
