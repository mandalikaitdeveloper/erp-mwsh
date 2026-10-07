import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));
import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as service from "@/features/forecast/history/history.service";
const live = { state: "LIVE", scope: "RM", month: 10, year: 2026 };
beforeEach(() => vi.clearAllMocks());
it("requests list with canonical filters and parses the page", async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
    await service.list({ scope: "RM", page: 1 });
    expect(apiFetch).toHaveBeenCalledWith("/forecast/history", { searchParams: { scope: "RM", page: 1 } });
});
it("requests scope-specific period and parses LIVE", async () => {
    vi.mocked(apiFetch).mockResolvedValue(live);
    expect(await service.period({ scope: "RM", month: 10, year: 2026 })).toEqual(live);
    expect(apiFetch).toHaveBeenCalledWith("/forecast/history/period", { searchParams: { scope: "RM", month: 10, year: 2026 } });
});
it("encodes archive and entity keys independently", async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    await expect(service.row("archive/a", "entity?#")).rejects.toThrow();
    expect(apiFetch).toHaveBeenCalledWith("/forecast/history/archive%2Fa/rows/entity%3F%23");
});
it("rejects unavailable or malformed context rather than falling back", async () => {
    vi.mocked(apiFetch).mockResolvedValue({ state: "COMPLETE" });
    await expect(service.detail("id")).rejects.toThrow();
    expect(apiFetch).toHaveBeenCalledTimes(1);
});
it("exports CSV through the shared SSR/auth blob transport", async () => {
    const blob = new Blob(["code,need\nFG,12"]);
    vi.mocked(apiFetchBlob).mockResolvedValue(blob);
    expect(await service.exportCsv("archive/a", { export_mode: "PURE" })).toBe(blob);
    expect(apiFetchBlob).toHaveBeenCalledWith("/forecast/history/archive%2Fa/export", { searchParams: { export_mode: "PURE" } });
});

it("parses COMPLETE independently of current settings and converts finalization date", async () => {
    const complete = { ...live, state: "COMPLETE", archive_id: "11111111-1111-1111-1111-111111111111", horizon: 5, po_months: 2, source: "RM_ENGINE", captured_settings: { forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, auto_selection_metric: "MAE", auto_mape_threshold: null, use_size_calc_default: null, fg_forecast_active: false }, growth: [], finalized_at: "2026-10-06T14:00:00Z", finalized_by: "admin@test.local", schema_version: 1, calculation_version: "v1" };
    vi.mocked(apiFetch).mockResolvedValue(complete);
    expect(await service.detail(complete.archive_id)).toMatchObject({ ...complete, finalized_at: new Date(complete.finalized_at) });
});
it("keeps LEGACY missing context explicitly null", async () => {
    const legacy = { ...live, state: "LEGACY_INCOMPLETE", archive_id: "11111111-1111-1111-1111-111111111111", horizon: null, po_months: null, source: null, captured_settings: null, growth: null, finalized_at: null, finalized_by: null, schema_version: 0, calculation_version: null, classification_basis: "CURRENT_MASTER_AT_MIGRATION" };
    vi.mocked(apiFetch).mockResolvedValue({ context: legacy, items: [], total: 0, page: 1, take: 25, query: {} });
    expect(await service.rows(legacy.archive_id, { visibility: "ALL" })).toMatchObject({ context: legacy });
    expect(apiFetch).toHaveBeenCalledWith(`/forecast/history/${legacy.archive_id}/rows`, { searchParams: { visibility: "ALL" } });
});
it("propagates transport rejection unchanged without alternate reads", async () => {
    const error = new Error("Unavailable archive");
    vi.mocked(apiFetch).mockRejectedValue(error);
    await expect(service.period({ scope: "RM", month: 10, year: 2026 })).rejects.toBe(error);
    expect(apiFetch).toHaveBeenCalledTimes(1);
});
