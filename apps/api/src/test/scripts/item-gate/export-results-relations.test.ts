import { describe, expect, test } from "bun:test";
import { createGateApiClient } from "../../../../scripts/item-gate/api-client.js";
import { exportResults, type FetchLike } from "../../../../scripts/item-gate/export-results.js";

const ok = (data: unknown, status = 200): Response => new Response(JSON.stringify({ status: "success", data }), { status });
const month = { month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11, model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: null, other: 1 };

/** A fake API that serves the Others list apart from the main list, and RM rows with the planning inputs of the slice rules. */
function fakeApi(rmRow: unknown) {
    const reads: string[] = [];
    const fetchFake: FetchLike = async (input, init) => {
        const url = new URL(String(input));
        const path = url.pathname.replace(/^\/api\/app/, "");
        if ((init?.method ?? "GET") === "POST") return ok({ jobId: path.includes("/rm/") ? "rm-job" : "fg-job", state: "queued" }, 202);
        if (/^\/forecast\/(rm\/)?run\//.test(path)) return ok({ jobId: "j", state: "completed", progress: {} });
        if (path === "/forecast/settings") return ok({ forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 3, use_lead_time: false });
        reads.push(`${path}?${url.searchParams.toString()}`);
        const isOthers = url.searchParams.get("is_others") === "true";
        const items = path === "/forecast/rm" ? [rmRow] : [{ sku: isOthers ? "OTHERS-1" : "FG-1", monthly_data: [month] }];
        return ok({ items: url.searchParams.get("page") === "1" ? items : [], total: 1, page: 1, take: 200 });
    };
    return { fetchFake, reads };
}

const RUN = { startMonth: 1, startYear: 2027, horizon: 1, sleep: async () => {} };
const client = (fetchFake: FetchLike) => createGateApiClient({ baseUrl: "http://localhost:3101", token: "t", fetch: fetchFake });

describe("exportResults: inputs of the slice rules (T8)", () => {
    test("reads the Others FG rows through GET /forecast with is_others=true, apart from the FG rows", async () => {
        const { fetchFake, reads } = fakeApi({ sku: "R1", planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.fg.map((row) => row.sku)).toEqual(["FG-1"]);
        expect(result.fg_others?.map((row) => row.sku)).toEqual(["OTHERS-1"]);
        expect(reads.filter((read) => read.startsWith("/forecast?") && read.includes("is_others=true"))).toHaveLength(1);
    });

    test("an anchor member row gives safety stock, the paired FG stock, the member Base, and the yield", async () => {
        const { fetchFake } = fakeApi({
            sku: "KTB-1", current_stock: 12259,
            planning: {
                total_need: 1, recommendation_quantity: 74160, safety_stock: 5938, monthly: [],
                anchor: { paired_fg_stock: 3099, yield_per_anchor_unit: 144, base_recommendation_quantity: 74089 },
            },
        });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.rm[0]).toMatchObject({ sku: "KTB-1", safety_stock: 5938, stock: 3099, anchor_base: 74089, anchor_yield: 144 });
    });

    test("the effective total horizon of the row is exported; a row without it leaves the key out", async () => {
        const withHorizon = fakeApi({ sku: "FO-1", total_need_horizon_effective: 3, planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        expect((await exportResults(client(withHorizon.fetchFake), RUN)).rm[0]).toMatchObject({ total_horizon: 3 });
        const without = fakeApi({ sku: "FO-2", planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        expect(Object.keys((await exportResults(client(without.fetchFake), RUN)).rm[0]!)).not.toContain("total_horizon");
    });

    test("Q32: the anchor stock (current_stock) is reported apart from the paired FG stock", async () => {
        const { fetchFake } = fakeApi({
            sku: "KA-0.4MM", current_stock: 250,
            planning: { total_need: 1, recommendation_quantity: 1, monthly: [], anchor: { paired_fg_stock: 3772.43, yield_per_anchor_unit: null, base_recommendation_quantity: null } },
        });
        const row = (await exportResults(client(fetchFake), RUN)).rm[0]!;
        expect(row).toMatchObject({ anchor_stock: 250, paired_fg_stock: 3772.43 });
    });

    test("Q32: a row without an anchor has no paired FG stock key; a missing current stock leaves anchor_stock out", async () => {
        const { fetchFake } = fakeApi({ sku: "R3", planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        const row = (await exportResults(client(fetchFake), RUN)).rm[0]!;
        expect(Object.keys(row)).not.toContain("paired_fg_stock");
        expect(Object.keys(row)).not.toContain("anchor_stock");
    });

    test("a row without an anchor reads the current stock; a missing planning input is left out, never 0", async () => {
        const { fetchFake } = fakeApi({ sku: "R2", current_stock: 40, planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        const row = (await exportResults(client(fetchFake), RUN)).rm[0]!;
        expect(row.stock).toBe(40);
        expect(Object.keys(row)).not.toContain("safety_stock");
        expect(Object.keys(row)).not.toContain("anchor_base");
        expect(Object.keys(row)).not.toContain("anchor_yield");
    });

    test("T24: the M1 read inputs of each FG month are exported; a missing one is left out", async () => {
        const { fetchFake } = fakeApi({ sku: "RM-1", planning: { total_need: 0, recommendation_quantity: 0, monthly: [] } });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.fg[0]!.monthly[0]).toEqual({
            month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11, model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: null,
        });
    });

    test("T24: the forecast settings of the build are exported after the runs (mode and safety window)", async () => {
        const { fetchFake } = fakeApi({ sku: "RM-1", planning: { total_need: 0, recommendation_quantity: 0, monthly: [] } });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.settings).toEqual({ forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 3 });
    });

    test("T24 r1: the Di QC of a side A row (in_qc_quantity) is exported as in_qc; a row without it leaves the key out", async () => {
        const withQc = await exportResults(client(fakeApi({ sku: "RM-1", in_qc_quantity: 1000000, planning: { total_need: 0, recommendation_quantity: 0, monthly: [] } }).fetchFake), RUN);
        expect(withQc.rm[0]!.in_qc).toBe(1000000);
        const without = await exportResults(client(fakeApi({ sku: "RM-1", planning: { total_need: 0, recommendation_quantity: 0, monthly: [] } }).fetchFake), RUN);
        expect("in_qc" in without.rm[0]!).toBe(false);
    });
});
