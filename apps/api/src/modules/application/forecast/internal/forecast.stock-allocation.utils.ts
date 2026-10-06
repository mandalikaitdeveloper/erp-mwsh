/**
 * Pure chronological opening-stock allocation shared by Forecast FG and BOM.
 *
 * Consume the full opening stock once, carrying the remainder to the next
 * month. Need Produce is M1's unmet demand; surplus is stock left after M1.
 * Callers apply any domain-specific rounding after allocation.
 */

export type StockPeriod = { month: number; year: number };

export type StockAllocation = {
    /** Operational forecast per period after stock allocation. */
    final: number[];
    /** Need Produce for the first period. */
    needProduce: number;
    /** Stock left after the M1 Need Produce step (0 when production is needed). */
    surplus: number;
    /** Last consecutive period fully covered by opening stock, or null. */
    coveredUntil: StockPeriod | null;
};

export const allocateStock = (
    grossInput: number[],
    openingStock: number,
    periods: StockPeriod[],
): StockAllocation => {
    const gross = grossInput.map((value) => Math.max(0, value));
    const stock = Math.max(0, openingStock);
    const first = gross[0] ?? 0;

    let remaining = stock;

    const final = gross.map((value) => {
        const allocated = Math.min(remaining, value);
        remaining -= allocated;
        return value - allocated;
    });

    const needProduce = final[0] ?? 0;
    const surplus = Math.max(0, stock - first);
    let left = stock;
    let coveredUntil: StockPeriod | null = null;
    for (let index = 0; index < gross.length; index++) {
        if (left < gross[index]!) break;
        left -= gross[index]!;
        coveredUntil = periods[index] ?? null;
    }

    return { final, needProduce, surplus, coveredUntil };
};
