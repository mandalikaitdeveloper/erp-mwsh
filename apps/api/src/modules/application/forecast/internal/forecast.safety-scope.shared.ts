import { Prisma } from "@prisma/client";
import { WAREHOUSE_SAFETY_DEFAULTS } from "@erp/shared/forecast/settings/settings.schema";
import type { ForecastReadDb } from "./forecast.db.shared.js";
import type { ForecastRow, SafetyScopeSettings } from "./forecast.mapper.utils.js";
import { DEFAULT_OUTLET_SERVICE_LEVEL, loadForecastItemOutletSafetyStock, loadForecastOutletSafetyStock } from "./forecast.outlet-safety-stock.shared.js";
import { shiftMonth } from "./forecast.period.utils.js";
import type { ForecastPeriod } from "./forecast.types.shared.js";

// Mirrors forecast_settings.sales_history_months @default(3).
const DEFAULT_SALES_HISTORY_MONTHS = 3;
// Mirrors forecast_settings.safety_window_months @default(4).
const DEFAULT_SAFETY_WINDOW_MONTHS = 4;
// A forecast group of rank 1–6 puts its FG in scope Top 6 (percentage-settings BR1).
const TOP_SCOPE_MAX_RANK = 6;

const toScope = (scope: typeof WAREHOUSE_SAFETY_DEFAULTS.top6): SafetyScopeSettings => ({
    percentage: scope.percentage,
    salesWindowMonths: scope.sales_window_months,
    applicationMonths: scope.application_months,
});

/** The settings part of the safety context: one `forecast_settings` read, with no query for ranks or Toko. */
export type ForecastSafetySettings = {
    scopes: { top6: SafetyScopeSettings; others: SafetyScopeSettings };
    outletServiceLevel: number;
    /** Months of Forecast Settings that a report shows by default. */
    salesHistoryMonths: number;
    /** `forecast_settings.fg_forecast_active`: the BOM safety source (FORECAST when true, AVG_SALES when false). */
    fgForecastActive: boolean;
    /** `forecast_settings.safety_window_months`: the AVG_SALES window of the BOM safety line. */
    safetyWindowMonths: number;
};

/** Everything one read needs to decide Toko and Gudang of its FG, loaded once per request and anchor period. */
export type ForecastSafetyContext = ForecastSafetySettings & {
    /** Rank of every forecast group with Sales M−1 above 0. Empty when the caller reads no regular FG. */
    ranks: ReadonlyMap<string, number>;
    /** Safety Stock Toko by FG code, from the weekly Outlet Sales of M−1 only (BR5). */
    outletSafetyStock: ReadonlyMap<string, number>;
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
 * Item variant of `groupSalesJoin` (S8 BR2, BR5): item issuance of live ACTIVE FG items with an item parameter row.
 * `mainBottleOnly` sums only Main Bottle members (PP/PW/PU): it orders the list, never the rank.
 */
export const itemGroupSalesJoin = (period: ForecastPeriod, mainBottleOnly = false): Prisma.Sql => Prisma.sql`
    LEFT JOIN (
        SELECT "sales_param"."forecast_group_id" AS "group_id",
               SUM("sales"."qty") AS "total_sales"
        FROM "item_issuances" AS "sales"
        JOIN "items" AS "sales_item" ON "sales_item"."id" = "sales"."item_id"
        JOIN "finish_good_forecast_params" AS "sales_param"
          ON "sales_param"."item_id" = "sales_item"."id"
        WHERE "sales"."item_type" = 'FG'
          AND "sales"."year" = ${period.year}
          AND "sales"."month" = ${period.month}
          AND "sales_item"."deleted_at" IS NULL
          AND "sales_item"."is_others" = FALSE
          AND "sales_item"."status" = 'ACTIVE'
          AND "sales_param"."forecast_group_id" IS NOT NULL
          ${mainBottleOnly ? Prisma.sql`AND "sales_param"."forecast_role" = 'MAIN_BOTTLE'` : Prisma.empty}
        GROUP BY "sales_param"."forecast_group_id"
    ) AS "group_sales" ON "group_sales"."group_id" = "fg_group"."id"
`;

const rankQuery = async (
    db: Pick<ForecastReadDb, "$queryRaw">,
    salesJoin: Prisma.Sql,
): Promise<Map<string, number>> => {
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

/** Item variant of `loadForecastGroupRanks`: the sales of the groups come from item issuance. */
export const loadForecastItemGroupRanks = (
    db: Pick<ForecastReadDb, "$queryRaw">,
    anchor: ForecastPeriod,
): Promise<Map<string, number>> => rankQuery(db, itemGroupSalesJoin(shiftMonth(anchor.year, anchor.month, -1)));

/**
 * Rank of every group with Sales M−1 above zero (group-top6 BR1, BR2) for the anchor period. It covers all groups,
 * so search, status, sort, and paging do not change it (BR3).
 */
export const loadForecastGroupRanks = (
    db: Pick<ForecastReadDb, "$queryRaw">,
    anchor: ForecastPeriod,
): Promise<Map<string, number>> => rankQuery(db, groupSalesJoin(shiftMonth(anchor.year, anchor.month, -1)));

const SAFETY_SETTING_SELECT = {
    sales_history_months: true,
    outlet_service_level: true,
    fg_forecast_active: true,
    safety_window_months: true,
    warehouse_safety_top6_percentage: true,
    warehouse_safety_top6_sales_window_months: true,
    warehouse_safety_top6_application_months: true,
    warehouse_safety_others_percentage: true,
    warehouse_safety_others_sales_window_months: true,
    warehouse_safety_others_application_months: true,
} as const;

/** The settings row, or any wider row of the same table, as the safety settings. No row gives the migration defaults. */
export const toForecastSafetySettings = (
    setting: Prisma.ForecastSettingGetPayload<{ select: typeof SAFETY_SETTING_SELECT }> | null,
): ForecastSafetySettings => ({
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
    outletServiceLevel: setting ? Number(setting.outlet_service_level) : DEFAULT_OUTLET_SERVICE_LEVEL,
    salesHistoryMonths: setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS,
    fgForecastActive: setting?.fg_forecast_active ?? true,
    safetyWindowMonths: setting?.safety_window_months ?? DEFAULT_SAFETY_WINDOW_MONTHS,
});

/** One settings read. A deployment without a settings row gets the migration defaults. */
export const loadForecastSafetySettings = async (
    db: Pick<ForecastReadDb, "forecastSetting">,
): Promise<ForecastSafetySettings> =>
    toForecastSafetySettings(await db.forecastSetting.findUnique({ where: { id: 1 }, select: SAFETY_SETTING_SELECT }));

export type ForecastSafetyContextOptions = {
    /** False skips the rank query (a caller that reads no regular FG). */
    withRanks?: boolean;
    /** Settings the caller already read: the context then reads none. */
    settings?: ForecastSafetySettings;
    /** Toko the caller already holds (a BOM caller that passes its own map): the context then loads none. */
    outletSafetyStock?: ReadonlyMap<string, number>;
};

/**
 * One settings read (none when `settings` is given), one rank query (unless `withRanks` is false), and one Toko load
 * (none when `outletSafetyStock` is given) for the anchor period.
 */
export const loadForecastSafetyContext = async (
    db: Pick<ForecastReadDb, "forecastSetting" | "outlet" | "$queryRaw">,
    anchor: ForecastPeriod,
    options: ForecastSafetyContextOptions = {},
): Promise<ForecastSafetyContext> => {
    const settings = options.settings ?? await loadForecastSafetySettings(db);
    const [ranks, outletSafetyStock] = await Promise.all([
        options.withRanks === false ? new Map<string, number>() : loadForecastGroupRanks(db, anchor),
        options.outletSafetyStock ?? loadForecastOutletSafetyStock(db, anchor.year, anchor.month, settings.outletServiceLevel),
    ]);
    return { ...settings, ranks, outletSafetyStock };
};

/**
 * Item variant of `loadForecastSafetyContext` (S8): ranks from item issuance, Toko from the outlet sales codes that match
 * the SKUs given. `outletSafetyStock` is keyed by SKU.
 */
export const loadForecastItemSafetyContext = async (
    db: Pick<ForecastReadDb, "forecastSetting" | "outlet" | "$queryRaw">,
    anchor: ForecastPeriod,
    skus: readonly string[],
    options: ForecastSafetyContextOptions = {},
): Promise<ForecastSafetyContext> => {
    const settings = options.settings ?? await loadForecastSafetySettings(db);
    const [ranks, outletSafetyStock] = await Promise.all([
        options.withRanks === false ? new Map<string, number>() : loadForecastItemGroupRanks(db, anchor),
        options.outletSafetyStock ?? loadForecastItemOutletSafetyStock(db, anchor.year, anchor.month, settings.outletServiceLevel, skus),
    ]);
    return { ...settings, ranks, outletSafetyStock };
};

/** The same context for every caller of one request, loaded on the first call only. */
export const lazyForecastSafetyContext = (
    db: Pick<ForecastReadDb, "forecastSetting" | "outlet" | "$queryRaw">,
    anchor: ForecastPeriod,
    options: ForecastSafetyContextOptions = {},
): (() => Promise<ForecastSafetyContext>) => {
    let loaded: Promise<ForecastSafetyContext> | undefined;
    return () => (loaded ??= loadForecastSafetyContext(db, anchor, options));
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

// Forecast Sementara (docs/plans/2026-12-08-forecast-fg-tmp.md): the roles that get the Top 6 safety boost.
const TEMPORARY_BOOST_ROLES: ReadonlySet<string> = new Set(["MAIN_BOTTLE", "VIAL", "ATOMIZER"]);

/** True for an FG of a Top 6 group (current rank) with role Main Bottle, Vial, or Atomizer. */
export const hasTemporarySafetyBoost = (
    groupId: string | null | undefined,
    role: string | null | undefined,
    ranks: ReadonlyMap<string, number>,
): boolean => {
    const rank = groupId ? ranks.get(groupId) : undefined;
    return rank !== undefined && rank <= TOP_SCOPE_MAX_RANK && role != null && TEMPORARY_BOOST_ROLES.has(role);
};

/** The longest sales window of the two scopes, so a caller loads enough issuance months. */
export const maxSalesWindow = (context: Pick<ForecastSafetySettings, "scopes">): number =>
    Math.max(context.scopes.top6.salesWindowMonths, context.scopes.others.salesWindowMonths);
