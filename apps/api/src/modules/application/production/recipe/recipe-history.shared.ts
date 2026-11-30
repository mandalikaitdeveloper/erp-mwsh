import type { Prisma } from "@prisma/client";
import type {
    ProductionRecipeAmountDTO,
    ProductionRecipeMonthlyDTO,
    ResponseProductionRecipeCalculationDTO,
} from "@erp/shared/production/recipe/recipe.schema";

// "Sales" history of FG items (docs/modules/production/recipe/README.md BR28, flow.md → Reads).
// The anchor month is the BOM period; the history is the four months before it.

export type RecipePeriod = ResponseProductionRecipeCalculationDTO["period"];
export type PeriodQuery = { start_month?: number; start_year?: number; horizon?: number };

// Forecast and Safety Stock have no source on items yet (BR28, api.md).
export const UNAVAILABLE: ProductionRecipeAmountDTO = { available: false, value: null };

const HISTORY_MONTHS = 4;
const DEFAULT_HORIZON = 4;

/** The BOM period of a read. Without a query value: the current UTC month and a horizon of 4 (api.md). */
export function resolvePeriod(query: PeriodQuery, now: Date = new Date()): RecipePeriod {
    return {
        start_month: query.start_month ?? now.getUTCMonth() + 1,
        start_year: query.start_year ?? now.getUTCFullYear(),
        horizon: query.horizon ?? DEFAULT_HORIZON,
    };
}

/** The four history months, oldest first (BR28: the months before the anchor month). */
export function historyMonths(period: RecipePeriod): Array<{ year: number; month: number }> {
    const months: Array<{ year: number; month: number }> = [];
    let year = period.start_year;
    let month = period.start_month;
    for (let step = 0; step < HISTORY_MONTHS; step += 1) {
        month -= 1;
        if (month === 0) {
            month = 12;
            year -= 1;
        }
        months.unshift({ year, month });
    }
    return months;
}

const monthKey = (year: number, month: number): string => `${year}-${month}`;

/** Issuance quantity of each FG item per "year-month", summed over the channels. */
export type IssuanceSums = Map<string, Map<string, number>>;

type ReadDb = Pick<Prisma.TransactionClient, "$queryRaw">;

/** One grouped query for all ids in the history window (D09). Items without rows are absent. */
export async function loadIssuanceSums(db: ReadDb, itemIds: string[], period: RecipePeriod): Promise<IssuanceSums> {
    const sums: IssuanceSums = new Map();
    if (itemIds.length === 0) return sums;
    const months = historyMonths(period);
    const firstYear = months[0]?.year ?? period.start_year;
    const lastYear = months[months.length - 1]?.year ?? period.start_year;
    const rows = await db.$queryRaw<Array<{ item_id: string; year: number; month: number; qty: number }>>`
        SELECT item_id, year, month, SUM(qty)::float8 AS qty
        FROM item_issuances
        WHERE item_type = 'FG'
          AND item_id = ANY(${itemIds}::text[])
          AND year BETWEEN ${firstYear} AND ${lastYear}
        GROUP BY item_id, year, month`;
    for (const row of rows) {
        const perMonth = sums.get(row.item_id) ?? new Map<string, number>();
        perMonth.set(monthKey(row.year, row.month), row.qty);
        sums.set(row.item_id, perMonth);
    }
    return sums;
}

/** Sums the given per-month quantities into one map (the totals of the component detail). */
export function addSums(target: Map<string, number>, source: Map<string, number> | undefined): void {
    for (const [key, qty] of source ?? []) target.set(key, (target.get(key) ?? 0) + qty);
}

/**
 * The four "Sales" months. A month without rows shows 0. When `available` is false, every month
 * shows the unavailable amount (a non-ACTIVE FG item, or the Tab "Belum Ada Resep", BR28).
 */
export function salesHistory(period: RecipePeriod, sums: Map<string, number> | undefined, available: boolean): ProductionRecipeMonthlyDTO[] {
    return historyMonths(period).map(({ year, month }): ProductionRecipeMonthlyDTO => ({
        month,
        year,
        amount: available ? { available: true, value: sums?.get(monthKey(year, month)) ?? 0 } : UNAVAILABLE,
    }));
}
