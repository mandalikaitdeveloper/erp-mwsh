import { Prisma } from "@prisma/client";
import { WAREHOUSE_SAFETY_DEFAULTS } from "@erp/shared/forecast/settings/settings.schema";
import type { ForecastReadDb } from "./forecast.db.shared.js";
import type { ForecastRow, SafetyScopeSettings } from "./forecast.mapper.utils.js";
import { DEFAULT_OUTLET_SERVICE_LEVEL, loadForecastOutletSafetyStock } from "./forecast.outlet-safety-stock.shared.js";
import { shiftMonth } from "./forecast.period.utils.js";
import type { ForecastPeriod } from "./forecast.types.shared.js";

// Mirrors forecast_settings.sales_history_months @default(3).
const DEFAULT_SALES_HISTORY_MONTHS = 3;
// A forecast group of rank 1–6 puts its FG in scope Top 6 (percentage-settings BR1).
const TOP_SCOPE_MAX_RANK = 6;

const toScope = (scope: typeof WAREHOUSE_SAFETY_DEFAULTS.top6): SafetyScopeSettings => ({
    percentage: scope.percentage,
    salesWindowMonths: scope.sales_window_months,
    applicationMonths: scope.application_months,
});

/** Everything one read needs to decide Toko and Gudang of its FG, loaded once per request and anchor period. */
export type ForecastSafetyContext = {
    scopes: { top6: SafetyScopeSettings; others: SafetyScopeSettings };
    /** Rank of every forecast group with Sales M−1 above 0. Empty when the caller reads no regular FG. */
    ranks: ReadonlyMap<string, number>;
    /** Safety Stock Toko by FG code, from the weekly Outlet Sales of M−1 only (BR5). */
    outletSafetyStock: ReadonlyMap<string, number>;
    outletServiceLevel: number;
    /** Months of Forecast Settings that a report shows by default. */
    salesHistoryMonths: number;
};

export const groupSalesJoin = (period: ForecastPeriod): Prisma.Sql => Prisma.sql`
    LEFT JOIN (
        SELECT "sales_param"."forecast_group_id" AS "group_id",
               SUM("sales"."qty") AS "total_sales"
        FROM "fg_issuances" AS "sales"
        JOIN "finish_goods" AS "sales_fg" ON "sales_fg"."id" = "sales"."fg_id"
        JOIN "finish_good_forecast_params" AS "sales_param"
          ON "sales_param"."fg_id" = "sales_fg"."id"
        WHERE "sales"."year" = ${period.year}
          AND "sales"."month" = ${period.month}
          AND "sales_fg"."deleted_at" IS NULL
          AND "sales_fg"."is_others" = FALSE
          AND "sales_fg"."status" IN ('ACTIVE', 'FAVOURITE')
          AND "sales_param"."forecast_group_id" IS NOT NULL
        GROUP BY "sales_param"."forecast_group_id"
    ) AS "group_sales" ON "group_sales"."group_id" = "fg_group"."id"
`;

/**
 * Rank of every group with Sales M−1 above zero (group-top6 BR1, BR2) for the anchor period. It covers all groups,
 * so search, status, sort, and paging do not change it (BR3).
 */
export const loadForecastGroupRanks = async (
    db: Pick<ForecastReadDb, "$queryRaw">,
    anchor: ForecastPeriod,
): Promise<Map<string, number>> => {
    const salesJoin = groupSalesJoin(shiftMonth(anchor.year, anchor.month, -1));
    const rows = await db.$queryRaw<Array<{ group_id: string; rank: number }>>`
        SELECT "ranked"."group_id", "ranked"."rank"
        FROM (
            SELECT "fg_group"."id" AS "group_id",
                   CAST(ROW_NUMBER() OVER (
                       ORDER BY "group_sales"."total_sales" DESC, "fg_group"."name_key" ASC, "fg_group"."id" ASC
                   ) AS integer) AS "rank"
            FROM "forecast_groups" AS "fg_group"
            ${salesJoin}
            WHERE COALESCE("group_sales"."total_sales", 0) > 0
        ) AS "ranked"
    `;
    return new Map(rows.map((row) => [row.group_id, Number(row.rank)]));
};

/**
 * One settings read, one rank query (unless `withRanks` is false), and one Toko load for the anchor period.
 * A deployment without a settings row gets the migration defaults.
 */
export const loadForecastSafetyContext = async (
    db: Pick<ForecastReadDb, "forecastSetting" | "outlet" | "$queryRaw">,
    anchor: ForecastPeriod,
    options: { withRanks?: boolean } = {},
): Promise<ForecastSafetyContext> => {
    const setting = await db.forecastSetting.findUnique({
        where: { id: 1 },
        select: {
            sales_history_months: true,
            outlet_service_level: true,
            warehouse_safety_top6_percentage: true,
            warehouse_safety_top6_sales_window_months: true,
            warehouse_safety_top6_application_months: true,
            warehouse_safety_others_percentage: true,
            warehouse_safety_others_sales_window_months: true,
            warehouse_safety_others_application_months: true,
        },
    });
    const outletServiceLevel = setting ? Number(setting.outlet_service_level) : DEFAULT_OUTLET_SERVICE_LEVEL;
    const [ranks, outletSafetyStock] = await Promise.all([
        options.withRanks === false ? new Map<string, number>() : loadForecastGroupRanks(db, anchor),
        loadForecastOutletSafetyStock(db, anchor.year, anchor.month, outletServiceLevel),
    ]);
    return {
        scopes: setting
            ? {
                  top6: {
                      percentage: setting.warehouse_safety_top6_percentage,
                      salesWindowMonths: setting.warehouse_safety_top6_sales_window_months,
                      applicationMonths: setting.warehouse_safety_top6_application_months,
                  },
                  others: {
                      percentage: setting.warehouse_safety_others_percentage,
                      salesWindowMonths: setting.warehouse_safety_others_sales_window_months,
                      applicationMonths: setting.warehouse_safety_others_application_months,
                  },
              }
            : { top6: toScope(WAREHOUSE_SAFETY_DEFAULTS.top6), others: toScope(WAREHOUSE_SAFETY_DEFAULTS.others) },
        ranks,
        outletSafetyStock,
        outletServiceLevel,
        salesHistoryMonths: setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS,
    };
};

/**
 * The classification that gates Toko and Gudang for one period (percentage-settings BR13): the snapshot of a
 * FINALIZED M1 row (the live flag when the snapshot is null), else the live flag.
 */
export const effectiveIsOthers = (
    fg: { is_others: boolean },
    m1Row?: Pick<ForecastRow, "status" | "is_others_snapshot"> | null,
): boolean => (m1Row?.status === "FINALIZED" ? m1Row.is_others_snapshot ?? fg.is_others : fg.is_others);

/** Rank 1–6 → Top 6; every other regular FG (rank above 6, no rank, or no forecast group) → Lainnya (BR1). */
export const resolveSafetyScope = (
    groupId: string | null | undefined,
    context: Pick<ForecastSafetyContext, "scopes" | "ranks">,
): SafetyScopeSettings => {
    const rank = groupId ? context.ranks.get(groupId) : undefined;
    return rank !== undefined && rank <= TOP_SCOPE_MAX_RANK ? context.scopes.top6 : context.scopes.others;
};

/** The longest sales window of the two scopes, so a caller loads enough issuance months. */
export const maxSalesWindow = (context: Pick<ForecastSafetyContext, "scopes">): number =>
    Math.max(context.scopes.top6.salesWindowMonths, context.scopes.others.salesWindowMonths);
