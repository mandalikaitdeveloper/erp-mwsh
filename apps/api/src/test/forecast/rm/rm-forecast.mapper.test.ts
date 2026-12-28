import { describe, test, expect } from "bun:test";
import { Prisma } from "@prisma/client";
import {
    buildSalesHistoryMap,
    buildForecastRmResponse,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.mapper.utils.js";
import { makeZeroSalesHistory, type SelectedPlanItem } from "../../../modules/application/forecast/rm/internal/rm-forecast.types.shared.js";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

describe("buildSalesHistoryMap", () => {
    const periods: [
        { month: number; year: number },
        { month: number; year: number },
        { month: number; year: number },
    ] = [
        { month: 11, year: 2025 },
        { month: 12, year: 2025 },
        { month: 1, year: 2026 },
    ];

    test("fills zeros for periods with no usage, with both usage parts", () => {
        const map = buildSalesHistoryMap(["rm-1"], periods, new Map());
        expect(map.get("rm-1")).toEqual([
            { month: 11, year: 2025, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
            { month: 12, year: 2025, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
            { month: 1, year: 2026, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
        ]);
    });

    test("keeps the RM Issuance and BOM parts and shows their sum as the total (BR10)", () => {
        const usage = new Map([["rm-1|2025|12", { rm_issuance: 40, bom_usage: 60 }]]);
        const map = buildSalesHistoryMap(["rm-1"], periods, usage);
        expect(map.get("rm-1")?.[1]).toEqual({ month: 12, year: 2025, actual_sales: 100, rm_issuance: 40, bom_usage: 60 });
    });
});

describe("makeZeroSalesHistory", () => {
    test("every zero month carries both usage parts, as the API always fills them", () => {
        expect(makeZeroSalesHistory(2)).toEqual([
            { month: 0, year: 0, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
            { month: 0, year: 0, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
        ]);
    });
});

describe("buildForecastRmResponse", () => {
    test("falls back to z_value 1.65 when no forecast_param row exists", () => {
        const rm: SelectedPlanItem = {
            id: "rm-1",
            sku: "kain-katun",
            type: "RM",
            plan_purchase: false,
            name: "Kain Katun",
            is_others: false,
            unit: { name: "KG" },
            forecast_param: null,
        };
        const response = buildForecastRmResponse(
            rm,
            [{ month: 1, year: 2026 }],
            [],
            new Map(),
            [
                { month: 11, year: 2025, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
                { month: 12, year: 2025, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
                { month: 1, year: 2026, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
            ],
            0,
            null,
            0,
            30,
        );
        expect(response.z_value).toBe(1.65);
        expect(response.lead_time).toBeNull();
        expect(response.recipe_safety_stock_avg).toBe(30);
        expect(response.mape).toBeNull();
        expect(response.total_need).toBe(0);
        expect(response.net_stock).toBe(-30);
        expect(response.recommendation_quantity).toBe(30);
    });

    test("carries the recipe_safety_stock_avg (BOM 4-month avg) into the response", () => {
        const rm: SelectedPlanItem = {
            id: "rm-2",
            sku: "kain-linen",
            type: "RM",
            plan_purchase: false,
            name: "Kain Linen",
            is_others: false,
            unit: { name: "KG" },
            forecast_param: null,
        };
        const response = buildForecastRmResponse(
            rm,
            [{ month: 1, year: 2026 }],
            [],
            new Map(),
            [
                { month: 11, year: 2025, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
                { month: 12, year: 2025, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
                { month: 1, year: 2026, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
            ],
            500,
            null,
            0,
            55.5,
        );
        expect(response.recipe_safety_stock_avg).toBe(55.5);
        expect(response.effective_safety_stock).toBe(55.5);
        expect(response.net_stock).toBe(444.5);
    });

    test("maps anchor forecast MAPE into the row-level response", () => {
        const rm: SelectedPlanItem = {
            id: "rm-3",
            sku: "RM-MAPE",
            type: "RM",
            plan_purchase: false,
            name: "Kain MAPE",
            is_others: false,
            unit: { name: "KG" },
            forecast_param: null,
        };
        const response = buildForecastRmResponse(
            rm,
            [{ month: 1, year: 2026 }],
            [
                {
                    id: 1,
                    rm_id: "rm-3", item_id: null, item_type: null,
                    month: 1,
                    year: 2026,
                    trend: "STABLE",
                    model_used: "LINEAR_REGRESSION",
                    status: "DRAFT",
                    base_forecast: new Prisma.Decimal(100),
                    final_forecast: new Prisma.Decimal(100),
                    system_ratio: new Prisma.Decimal(0),
                    additional_ratio: new Prisma.Decimal(0),
                    absolute_error: new Prisma.Decimal(5),
                    mape: new Prisma.Decimal("12.3456"),
                    need_produce: new Prisma.Decimal(0),
                    buffer_percentage_snapshot: null,
                    is_actionable: true,
                    forecast_for: new Date("2026-01-01T00:00:00.000Z"),
                    generated_in: new Date("2026-01-01T00:00:00.000Z"),
                    adjusted_at: null,
                    updated_by: null,
                    created_at: new Date("2026-01-01T00:00:00.000Z"),
                    updated_at: new Date("2026-01-01T00:00:00.000Z"),
                },
            ],
            new Map(),
            [{ month: 12, year: 2025, actual_sales: 100, rm_issuance: 100, bom_usage: 0 }],
            0,
            null,
            0,
            0,
        );
        expect(response.mape).toBe(12.3456);
    });

    test("returns backend-owned total need, net stock, recommendation, and period shortage", () => {
        const rm: SelectedPlanItem = {
            id: "rm-4",
            sku: "RM-REC",
            type: "RM",
            plan_purchase: false,
            name: "Kain Recommendation",
            is_others: false,
            unit: { name: "KG" },
            forecast_param: { z_value: null, total_need_horizon: 2, safety_percentage: new Prisma.Decimal(0) },
        };
        const forecast = (month: number, finalForecast: number) => ({
            id: month,
            rm_id: "rm-4", item_id: null, item_type: null,
            month,
            year: 2026,
            trend: "STABLE" as const,
            model_used: "MA3" as const,
            status: "DRAFT" as const,
            base_forecast: new Prisma.Decimal(finalForecast),
            final_forecast: new Prisma.Decimal(finalForecast),
            system_ratio: new Prisma.Decimal(0),
            additional_ratio: new Prisma.Decimal(0),
            absolute_error: new Prisma.Decimal(0),
            mape: null,
            need_produce: new Prisma.Decimal(0),
            buffer_percentage_snapshot: null,
            is_actionable: month === 1,
            forecast_for: new Date(`2026-0${month}-01T00:00:00.000Z`),
            generated_in: new Date("2026-01-01T00:00:00.000Z"),
            adjusted_at: null,
            updated_by: null,
            created_at: new Date("2026-01-01T00:00:00.000Z"),
            updated_at: new Date("2026-01-01T00:00:00.000Z"),
        });
        const response = buildForecastRmResponse(
            rm,
            [{ month: 1, year: 2026 }, { month: 2, year: 2026 }, { month: 3, year: 2026 }],
            [forecast(1, 40), forecast(2, 30), forecast(3, 20)],
            new Map(),
            [{ month: 12, year: 2025, actual_sales: 0, rm_issuance: 0, bom_usage: 0 }],
            50,
            null,
            0,
            10,
            null,
            false,
        );
        expect(response.total_need_horizon_effective).toBe(2);
        expect(response.total_need).toBe(70);
        expect(response.effective_safety_stock).toBe(10);
        expect(response.net_stock).toBe(40);
        expect(response.recommendation_quantity).toBe(30);
        expect(response.monthly_data.map((month) => month.need_buy)).toEqual([false, true, true]);
    });

    test("keeps open_po_quantity at zero when not supplied", () => {
        const rm: SelectedPlanItem = {
            id: "rm-zero-open",
            sku: "rm-zero-open",
            type: "RM",
            plan_purchase: false,
            name: "RM Zero Open",
            is_others: false,
            unit: { name: "KG" },
            forecast_param: null,
        };
        const base = buildForecastRmResponse(
            rm,
            [{ month: 8, year: 2026 }],
            [],
            new Map(),
            [{ month: 7, year: 2026, actual_sales: 0, rm_issuance: 0, bom_usage: 0 }],
            50,
            null,
            0,
            0,
            null,
            false,
        );
        expect(base.open_po_quantity).toBe(0);
        expect(base.available_stock).toBe(base.net_stock);
        expect(base.recommendation_quantity).toBe(
            Math.max(0, base.total_need - base.net_stock),
        );

        const withOpen = buildForecastRmResponse(
            rm,
            [{ month: 8, year: 2026 }],
            [],
            new Map(),
            [{ month: 7, year: 2026, actual_sales: 0, rm_issuance: 0, bom_usage: 0 }],
            50,
            null,
            0,
            0,
            null,
            false,
            35,
        );
        expect(withOpen.open_po_quantity).toBe(35);
        expect(withOpen.available_stock).toBe(withOpen.net_stock + 35);
        expect(withOpen.recommendation_quantity).toBe(
            Math.max(0, withOpen.total_need - withOpen.net_stock - 35),
        );
    });

    test("passes open_po_monthly through and defaults it to an empty array", () => {
        const rm: SelectedPlanItem = {
            id: "rm-monthly",
            sku: "rm-monthly",
            type: "RM",
            plan_purchase: false,
            name: "RM Monthly",
            is_others: false,
            unit: { name: "KG" },
            forecast_param: null,
        };
        const build = (
            openPoQuantity: number,
            openPoMonthly?: ResponseForecastRmDTO["open_po_monthly"],
        ) =>
            buildForecastRmResponse(
                rm,
                [{ month: 8, year: 2026 }],
                [],
                new Map(),
                [{ month: 7, year: 2026, actual_sales: 0, rm_issuance: 0, bom_usage: 0 }],
                50,
                null,
                0,
                0,
                null,
                false,
                openPoQuantity,
                ...(openPoMonthly === undefined ? [] : [openPoMonthly] as const),
            );

        const withoutMonthly = build(35);
        expect(withoutMonthly.open_po_monthly).toEqual([]);
        expect(withoutMonthly.open_po_quantity).toBe(35);

        const monthly = [
            { month: 5, year: 2026, quantity: 20 },
            { month: 7, year: 2026, quantity: 15 },
        ];
        const withMonthly = build(35, monthly);
        expect(withMonthly.open_po_monthly).toEqual(monthly);
        expect(withMonthly.available_stock).toBe(withMonthly.net_stock + 35);
    });
});

describe("buildForecastRmResponse — item identity (BR19)", () => {
    test("names the item with item_id, sku, name, item_type, and the item unit", () => {
        const item: SelectedPlanItem = {
            id: "11111111-1111-4111-8111-111111111111", sku: "KA-0.6MM", type: "RM", plan_purchase: false,
            name: "Kertas 0.6", is_others: false, unit: { name: "KG" }, forecast_param: null,
        };
        const response = buildForecastRmResponse(
            item, [{ month: 1, year: 2026 }], [], new Map(),
            [{ month: 12, year: 2025, actual_sales: 0, rm_issuance: 0, bom_usage: 0 }], 0, null, 0, 0,
        );
        expect(response).toMatchObject({ item_id: item.id, sku: "KA-0.6MM", name: "Kertas 0.6", item_type: "RM", uom: "KG" });
        expect(response).not.toHaveProperty("rm_slug");
        expect(response).not.toHaveProperty("rm_code");
        expect(response).not.toHaveProperty("rm_name");
    });
});

describe("buildForecastRmResponse — work order PO gaps", () => {
    test("passes work_order_po_gaps through and defaults it to an empty array", () => {
        const rm: SelectedPlanItem = {
            id: "rm-gap", sku: "rm-gap", type: "RM", plan_purchase: false, name: "RM Gap",
            is_others: false, unit: { name: "KG" }, forecast_param: null,
        };
        const build = (gaps?: NonNullable<ResponseForecastRmDTO["work_order_po_gaps"]>) =>
            buildForecastRmResponse(
                rm, [{ month: 8, year: 2026 }], [], new Map(),
                [{ month: 7, year: 2026, actual_sales: 0, rm_issuance: 0, bom_usage: 0 }],
                50, null, 0, 0, null, false, 0, [], null, undefined, gaps,
            );

        expect(build().work_order_po_gaps).toEqual([]);
        const gaps = [{ month: 7, year: 2026, work_order_quantity: 100, po_quantity: 40 }];
        expect(build(gaps).work_order_po_gaps).toEqual(gaps);
    });
});

describe("buildForecastRmResponse — work order unbought (PU2 BR25, BR26)", () => {
    const rm: SelectedPlanItem = {
        id: "rm-unbought", sku: "rm-unbought", type: "RM", plan_purchase: false, name: "RM Unbought",
        is_others: false, unit: { name: "KG" }, forecast_param: null,
    };
    const build = (unbought?: NonNullable<ResponseForecastRmDTO["work_order_unbought"]>) =>
        buildForecastRmResponse(
            rm, [{ month: 8, year: 2026 }], [], new Map(),
            [{ month: 7, year: 2026, actual_sales: 0, rm_issuance: 0, bom_usage: 0 }],
            50, null, 0, 0, null, false, 0, [], null, undefined, [], unbought,
        );

    test("passes work_order_unbought through and defaults it to an empty array", () => {
        const entries = [{ month: 7, year: 2026, work_order_quantity: 100, po_quantity: 0 }];

        expect(build().work_order_unbought).toEqual([]);
        expect(build(entries).work_order_unbought).toEqual(entries);
    });
});

describe("buildForecastRmResponse — is_others (BR15)", () => {
    const build = (isOthers: boolean) =>
        buildForecastRmResponse(
            {
                id: "rm-flag", sku: "rm-flag", type: "RM", plan_purchase: false, name: "RM Flag",
                is_others: isOthers, unit: { name: "KG" }, forecast_param: null,
            },
            [{ month: 8, year: 2026 }], [], new Map(),
            [{ month: 7, year: 2026, actual_sales: 0, rm_issuance: 0, bom_usage: 0 }],
            0, null, 0, 0,
        );

    test("fills is_others from the RM", () => {
        expect(build(true).is_others).toBe(true);
        expect(build(false).is_others).toBe(false);
    });
});

describe("buildForecastRmResponse — safety stock Others", () => {
    const othersRm = (safetyPercentage: number | null) => ({
        id: "rm-others-1",
        sku: "box-kemasan",
        type: "RM",
        plan_purchase: false,
        name: "Box Kemasan",
        is_others: true,
        forecast_param: safetyPercentage === null
            ? null
            : {
                  z_value: null,
                  total_need_horizon: null,
                  safety_percentage: new Prisma.Decimal(safetyPercentage),
              },
    }) as unknown as SelectedPlanItem;

    const emptyHistory = [
        { month: 11, year: 2025, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
        { month: 12, year: 2025, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
        { month: 1, year: 2026, actual_sales: 0, rm_issuance: 0, bom_usage: 0 },
    ];

    test("computes SS = avgUsage x safety_percentage / 100", () => {
        const response = buildForecastRmResponse(
            othersRm(25), [{ month: 1, year: 2026 }], [], new Map(), emptyHistory,
            0, null, 0, 100,
        );
        expect(response.effective_safety_stock).toBe(25);
        expect(response.safety_percentage).toBe(25);
    });

    test("yields zero safety stock when safety_percentage is unset", () => {
        const response = buildForecastRmResponse(
            othersRm(null), [{ month: 1, year: 2026 }], [], new Map(), emptyHistory,
            0, null, 0, 100,
        );
        expect(response.effective_safety_stock).toBe(0);
        expect(response.safety_percentage).toBe(0);
    });

    test("flows Others safety stock into net_stock and available_stock", () => {
        const response = buildForecastRmResponse(
            othersRm(25), [{ month: 1, year: 2026 }], [], new Map(), emptyHistory,
            200, null, 0, 100,
        );
        expect(response.net_stock).toBe(175);
        expect(response.available_stock).toBe(175);
    });

    test("regular RM ignores safety_percentage in the Others formula", () => {
        const regularRm = {
            id: "rm-1",
            sku: "kain-katun",
            type: "RM",
            plan_purchase: false,
            name: "Kain Katun",
            is_others: false,
            forecast_param: {
                z_value: null,
                total_need_horizon: null,
                safety_percentage: new Prisma.Decimal(25),
            },
        } as unknown as SelectedPlanItem;
        const response = buildForecastRmResponse(
            regularRm, [{ month: 1, year: 2026 }], [], new Map(), emptyHistory,
            0, null, 0, 30, null, false,
        );
        expect(response.effective_safety_stock).toBe(30);
        expect(response.safety_percentage).toBe(25);
    });
});
