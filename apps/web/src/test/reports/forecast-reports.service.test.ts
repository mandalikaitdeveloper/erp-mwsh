import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));
import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as forecast from "@/features/forecast/forecast.service";
import * as others from "@/features/forecast/forecast.service";
import * as rm from "@/features/forecast/rm/rm.service";
import * as recipe from "@/features/forecast/recipe/recipe.service";
// S8 BR18: the selected ids of the FG and Others reports are item ids (UUIDs).
const ITEM_ONE = "11111111-1111-4111-8111-111111111111";
beforeEach(() => vi.resetAllMocks());
describe("/forecast report transport", () => {
    const query = {};
    it("POSTs canonical selected CSV and parses print metadata", async () => {
        const blob = new Blob(["csv"]);
        vi.mocked(apiFetchBlob).mockResolvedValue(blob);
        const body = { scope: "SELECTED" as const, selected_ids: [ITEM_ONE], query };
        expect(await forecast.exportReportCsv(body)).toBe(blob);
        expect(apiFetchBlob).toHaveBeenCalledWith("/forecast/report/csv", { method: "POST", json: body });
        const response = { title: "Report", columns: [{ key: "fg_name", label: "Name" }], rows: [{ fg_name: "Example" }], total: 1, ...{ periods: [], history_periods: [] } };
        vi.mocked(apiFetch).mockResolvedValueOnce(response).mockResolvedValueOnce({ ...response, total: 2 });
        expect(await forecast.report({ scope: "ALL", query })).toEqual(response);
        expect(apiFetch).toHaveBeenCalledWith("/forecast/report/print", { method: "POST", json: { scope: "ALL", query } });
        await expect(forecast.report({ scope: "ALL", query })).rejects.toThrow();
    });
    it("rejects invalid selection and ALL mixed with selected IDs before transport", async () => {
        await expect(forecast.exportReportCsv({ scope: "SELECTED", selected_ids: [], query })).rejects.toThrow();
        const mixed = { scope: "ALL" as const, selected_ids: [ITEM_ONE], query };
        await expect(forecast.exportReportCsv(mixed)).rejects.toThrow();
        expect(apiFetchBlob).not.toHaveBeenCalled();
    });
});
describe("/forecast/others report transport", () => {
    const query = {};
    it("POSTs canonical selected CSV and parses print metadata", async () => {
        const blob = new Blob(["csv"]);
        vi.mocked(apiFetchBlob).mockResolvedValue(blob);
        const body = { scope: "SELECTED" as const, selected_ids: [ITEM_ONE], query };
        expect(await others.exportOthersReportCsv(body)).toBe(blob);
        expect(apiFetchBlob).toHaveBeenCalledWith("/forecast/others/report/csv", { method: "POST", json: body });
        const response = { title: "Report", columns: [{ key: "fg_name", label: "Name" }], rows: [{ fg_name: "Example" }], total: 1, ...{ periods: [], history_periods: [] } };
        vi.mocked(apiFetch).mockResolvedValueOnce(response).mockResolvedValueOnce({ ...response, total: 2 });
        expect(await others.othersReport({ scope: "ALL", query })).toEqual(response);
        expect(apiFetch).toHaveBeenCalledWith("/forecast/others/report/print", { method: "POST", json: { scope: "ALL", query } });
        await expect(others.othersReport({ scope: "ALL", query })).rejects.toThrow();
    });
    it("rejects invalid selection and ALL mixed with selected IDs before transport", async () => {
        await expect(others.exportOthersReportCsv({ scope: "SELECTED", selected_ids: [], query })).rejects.toThrow();
        const mixed = { scope: "ALL" as const, selected_ids: [ITEM_ONE], query };
        await expect(others.exportOthersReportCsv(mixed)).rejects.toThrow();
        expect(apiFetchBlob).not.toHaveBeenCalled();
    });
});
describe("/forecast/rm report transport", () => {
    const query = {};
    it("POSTs canonical selected CSV and parses print metadata", async () => {
        const blob = new Blob(["csv"]);
        vi.mocked(apiFetchBlob).mockResolvedValue(blob);
        const body = { scope: "SELECTED" as const, selected_ids: ["rm-one"], query };
        expect(await rm.exportReportCsv(body)).toBe(blob);
        expect(apiFetchBlob).toHaveBeenCalledWith("/forecast/rm/report/csv", { method: "POST", json: body });
        const response = { title: "Report", columns: [{ key: "rm_name", label: "Name" }], rows: [{ rm_name: "Example" }], total: 1, ...{ periods: [], history_periods: [], po_periods: [] } };
        vi.mocked(apiFetch).mockResolvedValueOnce(response).mockResolvedValueOnce({ ...response, total: 2 });
        expect(await rm.report({ scope: "ALL", query })).toEqual(response);
        expect(apiFetch).toHaveBeenCalledWith("/forecast/rm/report/print", { method: "POST", json: { scope: "ALL", query } });
        await expect(rm.report({ scope: "ALL", query })).rejects.toThrow();
    });
    it("rejects invalid selection and ALL mixed with selected IDs before transport", async () => {
        await expect(rm.exportReportCsv({ scope: "SELECTED", selected_ids: [], query })).rejects.toThrow();
        const mixed = { scope: "ALL" as const, selected_ids: ["rm-one"], query };
        await expect(rm.exportReportCsv(mixed)).rejects.toThrow();
        expect(apiFetchBlob).not.toHaveBeenCalled();
    });
});
describe("/forecast/recipe report transport", () => {
    const query = { recipe_state: "all" as const, sortBy: "updated_at" as const, sortOrder: "desc" as const };
    it("POSTs canonical selected CSV and parses print metadata", async () => {
        const blob = new Blob(["csv"]);
        vi.mocked(apiFetchBlob).mockResolvedValue(blob);
        const body = { scope: "SELECTED" as const, selected_ids: [ITEM_ONE], query };
        expect(await recipe.exportReportCsv(body)).toBe(blob);
        expect(apiFetchBlob).toHaveBeenCalledWith("/forecast/recipe/report/csv", { method: "POST", json: body });
        const response = { title: "Report", columns: [{ key: "fg_name", label: "Name" }], rows: [{ fg_name: "Example" }], total: 1, ...{} };
        vi.mocked(apiFetch).mockResolvedValueOnce(response).mockResolvedValueOnce({ ...response, total: 2 });
        expect(await recipe.report({ scope: "ALL", query })).toEqual(response);
        expect(apiFetch).toHaveBeenCalledWith("/forecast/recipe/report/print", { method: "POST", json: { scope: "ALL", query } });
        await expect(recipe.report({ scope: "ALL", query })).rejects.toThrow();
    });
    it("rejects invalid selection and ALL mixed with selected IDs before transport", async () => {
        await expect(recipe.exportReportCsv({ scope: "SELECTED", selected_ids: [], query })).rejects.toThrow();
        const mixed = { scope: "ALL" as const, selected_ids: [ITEM_ONE], query };
        await expect(recipe.exportReportCsv(mixed)).rejects.toThrow();
        expect(apiFetchBlob).not.toHaveBeenCalled();
    });
});

it("requests model data only for FG and RM print requests with a name column", async () => {
    vi.mocked(apiFetch).mockResolvedValue({
        title: "Forecast", columns: [{ key: "fg_name", label: "Nama FG" }, { key: "model_used", label: "Model" }, { key: "forecast_group_id", label: "Group ID" }, { key: "forecast_group_name", label: "Group" }, { key: "forecast_group_rank", label: "Rank" }],
        rows: [{ fg_name: "FG", model_used: "HOLT_WINTERS", forecast_group_id: "g1", forecast_group_name: "Group", forecast_group_rank: 1 }], total: 1, periods: [], history_periods: [],
    });
    await forecast.report({ scope: "ALL", columns: ["fg_name"] });
    expect(apiFetch).toHaveBeenLastCalledWith("/forecast/report/print", { method: "POST", json: { scope: "ALL", columns: ["fg_name", "model_used", "forecast_group_id", "forecast_group_name", "forecast_group_rank"] } });
    await forecast.report({ scope: "ALL", query: { is_others: true }, columns: ["fg_name"] });
    expect(apiFetch).toHaveBeenLastCalledWith("/forecast/report/print", { method: "POST", json: { scope: "ALL", query: { is_others: true }, columns: ["fg_name"] } });
    await forecast.report({ scope: "ALL", columns: ["fg_code"] });
    expect(apiFetch).toHaveBeenLastCalledWith("/forecast/report/print", { method: "POST", json: { scope: "ALL", columns: ["fg_code"] } });
    vi.mocked(apiFetch).mockResolvedValue({
        title: "Forecast", columns: [{ key: "rm_name", label: "Nama RM" }, { key: "model_used", label: "Model" }],
        rows: [{ rm_name: "RM", model_used: "LINEAR_REGRESSION" }], total: 1, periods: [], history_periods: [], po_periods: [],
    });
    await rm.report({ scope: "SELECTED", selected_ids: ["rm"], columns: ["rm_name"] });
    expect(apiFetch).toHaveBeenLastCalledWith("/forecast/rm/report/print", { method: "POST", json: { scope: "SELECTED", selected_ids: ["rm"], columns: ["rm_name", "model_used"] } });

    vi.mocked(apiFetch).mockResolvedValue({ title: "Forecast", columns: [{ key: "rm_code", label: "Kode" }], rows: [], total: 0, periods: [], history_periods: [], po_periods: [] });
    await rm.report({ scope: "ALL", columns: ["rm_code"] });
    expect(apiFetch).toHaveBeenLastCalledWith("/forecast/rm/report/print", { method: "POST", json: { scope: "ALL", columns: ["rm_code"] } });

    vi.mocked(apiFetchBlob).mockResolvedValue(new Blob(["csv"]));
    await forecast.exportReportCsv({ scope: "ALL", columns: ["fg_name"] });
    expect(apiFetchBlob).toHaveBeenLastCalledWith("/forecast/report/csv", { method: "POST", json: { scope: "ALL", columns: ["fg_name"] } });
    await rm.exportReportCsv({ scope: "ALL", columns: ["rm_name"] });
    expect(apiFetchBlob).toHaveBeenLastCalledWith("/forecast/rm/report/csv", { method: "POST", json: { scope: "ALL", columns: ["rm_name"] } });
});
