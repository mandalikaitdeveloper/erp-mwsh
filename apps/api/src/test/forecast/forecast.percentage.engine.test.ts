import { describe, expect, test } from "bun:test";
import {
    runPercentageEngine,
    type PercentageGroup,
    type PercentageMember,
    type PercentagePeriod,
} from "../../modules/application/forecast/forecast.percentage.engine.js";

const periods2: PercentagePeriod[] = [
    { month: 1, year: 2026 },
    { month: 2, year: 2026 },
];

const member = (overrides: Partial<PercentageMember> & { item_id: string }): PercentageMember => ({
    role: "SINGLE",
    edar: 0,
    avg: 0,
    opening_stock: 0,
    safety_percentage: 0,
    z_value: 1.65,
    lead_time: 30,
    ...overrides,
});

const group = (members: PercentageMember[], group_id: string | null = "g-1"): PercentageGroup => ({
    group_id,
    members,
});

describe("runPercentageEngine — worked example", () => {
    const items: PercentageMember[] = [
        member({ item_id: "mb-ext", role: "MAIN_BOTTLE", edar: 60, avg: 4500 }),
        member({ item_id: "mb-parfum", role: "MAIN_BOTTLE", edar: 40, avg: 3000 }),
        member({ item_id: "v-ext", role: "VIAL", edar: 70, avg: 200 }),
        member({ item_id: "v-parfum", role: "VIAL", edar: 30, avg: 100 }),
        member({ item_id: "atom", role: "ATOMIZER", edar: 0, avg: 9999 }),
    ];

    test("separate Main Bottle and Vial pools, Atomizer from Main Bottle pool", () => {
        const result = runPercentageEngine({
            groups: [group(items)],
            periods: periods2,
            growth: [-5, 3],
            safety_window_months: 4,
        });
        const pick = (fg: string) =>
            result.rows.filter((r) => r.item_id === fg).map((r) => r.base_forecast);
        expect(pick("mb-ext")).toEqual([4275, 4403.25]);
        expect(pick("mb-parfum")).toEqual([2850, 2935.5]);
        expect(pick("atom")).toEqual([7125, 7338.75]);
        expect(pick("v-ext")).toEqual([199.5, 205.485]);
        expect(pick("v-parfum")).toEqual([85.5, 88.065]);
        expect(result.skipped).toEqual([]);
    });

    test("Atomizer ignores its own sales history (avg 9999 unused)", () => {
        const result = runPercentageEngine({
            groups: [group([items[0]!, items[4]!])],
            periods: [periods2[0]!],
            growth: [0],
            safety_window_months: 4,
        });
        const atom = result.rows.find((r) => r.item_id === "atom")!;
        expect(atom.base_forecast).toBe(4500);
    });

    test("persists gross per FG and derives legacy M1 Need Produce", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "mb-ext", role: "MAIN_BOTTLE", edar: 60, avg: 4500, opening_stock: 5000 }), member({ item_id: "mb-parfum", role: "MAIN_BOTTLE", edar: 40, avg: 3000 })])],
            periods: periods2,
            growth: [-5, 3],
            safety_window_months: 4,
        });
        const ext = result.rows.filter((r) => r.item_id === "mb-ext");
        expect(ext.map((r) => r.final_forecast)).toEqual([4275, 4403.25]);
        expect(ext[0]!.need_produce).toBe(0);
        const parfum = result.rows.filter((r) => r.item_id === "mb-parfum");
        expect(parfum.map((r) => r.final_forecast)).toEqual([2850, 2935.5]);
        expect(parfum[0]!.need_produce).toBe(2850);
    });
});

describe("runPercentageEngine — growth handling", () => {
    test("missing M1 growth skips the whole run with GROWTH_NOT_CONFIGURED", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "s", role: "SINGLE", avg: 100 })])],
            periods: periods2,
            growth: [null, 3],
            safety_window_months: 3,
        });
        expect(result.rows).toEqual([]);
        expect(result.skipped).toEqual([{ item_id: "s", reason: "GROWTH_NOT_CONFIGURED" }]);
    });

    test("configured zero growth is flat and keeps producing rows", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "s", role: "SINGLE", avg: 100 })])],
            periods: periods2,
            growth: [0, 0],
            safety_window_months: 3,
        });
        expect(result.rows.map((r) => r.base_forecast)).toEqual([100, 100]);
    });

    test("a missing later month truncates the horizon and leaves later periods unwritten", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "s", role: "SINGLE", avg: 100 })])],
            periods: periods2,
            growth: [10, null],
            safety_window_months: 3,
        });
        expect(result.rows.map((r) => r.month)).toEqual([1]);
        expect(result.rows[0]!.base_forecast).toBeCloseTo(110, 6);
    });
});

describe("runPercentageEngine — skips and roles", () => {
    test("grouped FG without a role is skipped with NO_FORECAST_ROLE", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "x", role: null })])],
            periods: [periods2[0]!],
            growth: [0],
            safety_window_months: 3,
        });
        expect(result.skipped).toEqual([{ item_id: "x", reason: "NO_FORECAST_ROLE" }]);
    });

    test("Atomizer in a group with no Main Bottle is skipped with NO_POOL_SOURCE", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "atom", role: "ATOMIZER" })])],
            periods: [periods2[0]!],
            growth: [0],
            safety_window_months: 3,
        });
        expect(result.skipped).toEqual([{ item_id: "atom", reason: "NO_POOL_SOURCE" }]);
    });

    test("zero starting sales skips with NO_SALES_HISTORY", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "s", role: "SINGLE", avg: 0 })])],
            periods: [periods2[0]!],
            growth: [0],
            safety_window_months: 3,
        });
        expect(result.skipped).toEqual([{ item_id: "s", reason: "NO_SALES_HISTORY" }]);
    });

    test("a Vial-only group still calculates from its own pool", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "v", role: "VIAL", edar: 100, avg: 50 })])],
            periods: [periods2[0]!],
            growth: [0],
            safety_window_months: 3,
        });
        expect(result.skipped).toEqual([]);
        expect(result.rows[0]!.base_forecast).toBe(50);
    });

    test("ungrouped FG behaves as Single", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "solo", role: "SINGLE", avg: 200 })], null)],
            periods: periods2,
            growth: [10, 10],
            safety_window_months: 3,
        });
        const bases = result.rows.map((r) => r.base_forecast);
        expect(bases[0]).toBeCloseTo(220, 6);
        expect(bases[1]).toBeCloseTo(242, 6);
    });

    test("multiple Atomizers each receive the full Main Bottle pool", () => {
        const result = runPercentageEngine({
            groups: [group([
                member({ item_id: "mb", role: "MAIN_BOTTLE", edar: 100, avg: 1000 }),
                member({ item_id: "a1", role: "ATOMIZER" }),
                member({ item_id: "a2", role: "ATOMIZER" }),
            ])],
            periods: [periods2[0]!],
            growth: [0],
            safety_window_months: 3,
        });
        expect(result.rows.find((r) => r.item_id === "a1")!.base_forecast).toBe(1000);
        expect(result.rows.find((r) => r.item_id === "a2")!.base_forecast).toBe(1000);
    });

    test("EDAR 0 is legitimate zero, not a skip", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "mb", role: "MAIN_BOTTLE", edar: 0, avg: 500 })])],
            periods: [periods2[0]!],
            growth: [0],
            safety_window_months: 3,
        });
        expect(result.skipped).toEqual([]);
        expect(result.rows[0]!.base_forecast).toBe(0);
    });
});

describe("runPercentageEngine — trend and safety", () => {
    test("safety averages gross demand and ignores opening stock", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "s", avg: 100, opening_stock: 150, safety_percentage: 10 })])],
            periods: periods2, growth: [0, 0], safety_window_months: 2,
        });
        expect(result.rows.map(row => row.final_forecast)).toEqual([100, 100]);
        expect(result.rows[0]!.need_produce).toBe(0);
        expect(result.safety.map(row => row.total_forecast)).toEqual([200, 100]);
        expect(result.safety.map(row => row.avg_forecast)).toEqual([100, 100]);
        expect(result.safety.map(row => row.safety_stock_quantity)).toEqual([10, 10]);
    });
    test("trend follows gross demand and is unaffected by stock", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "s", role: "SINGLE", avg: 100, opening_stock: 10000 })])],
            periods: periods2,
            growth: [10, -10],
            safety_window_months: 3,
        });
        expect(result.rows.map((r) => r.trend)).toEqual(["UP", "DOWN"]);
    });

    test("need_produce is the legacy M1 value while gross is persisted", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "s", role: "SINGLE", avg: 100, opening_stock: 30 })])],
            periods: periods2,
            growth: [0, 0],
            safety_window_months: 3,
        });
        const r0 = result.rows.find((r) => r.month === 1)!;
        const r1 = result.rows.find((r) => r.month === 2)!;
        expect(r0.final_forecast).toBe(100);
        expect(r0.need_produce).toBe(70);
        expect(r0.is_actionable).toBe(true);
        expect(r1.need_produce).toBe(0);
    });

    test("safety uses the forward window of the row's own month", () => {
        const result = runPercentageEngine({
            groups: [group([member({ item_id: "s", role: "SINGLE", avg: 100, safety_percentage: 25 })])],
            periods: periods2,
            growth: [0, 0],
            safety_window_months: 4,
        });
        // Produced months = 2, so W=4 clamps to 2 for row 1 and 1 for row 2.
        const s0 = result.safety.find((r) => r.month === 1)!;
        const s1 = result.safety.find((r) => r.month === 2)!;
        expect(s0.total_forecast).toBe(200);
        expect(s0.avg_forecast).toBe(100);
        expect(s0.safety_stock_quantity).toBe(25);
        expect(s1.total_forecast).toBe(100);
        expect(s1.safety_stock_quantity).toBe(25);
    });
});
