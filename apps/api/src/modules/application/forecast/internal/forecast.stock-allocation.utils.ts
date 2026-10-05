/**
 * Pure Need Produce + remaining-stock allocation, copied from legacy
 * `erp-v0.1.1` `ForecastService.applyOpeningStockToForecastBatch`.
 *
 * Rule: Need Produce consumes M1 first (`max(0, gross M1 − opening stock)`).
 * The stock surplus after M1 is then allocated chronologically starting again
 * at M1 — the deliberate legacy behavior. When Need Produce > 0 the surplus is
 * zero, so M1 becomes the Need Produce and M2..Mn stay gross.
 */

export type StockPeriod = { month: number; year: number };

export type StockAllocation = {
    /** Operational forecast per period after stock allocation. */
    final: number[];
    /** Need Produce for the first period. */
    needProduce: number;
    /** Stock left after the M1 Need Produce step (0 when production is needed). */
    surplus: number;
    /** Last period fully covered by the surplus, or null. */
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

    const needProduce = Math.max(0, first - stock);
    let remaining = Math.max(0, stock - first);

    const final = gross.map((value, index) => {
        if (index === 0 && needProduce > 0) return needProduce;
        const allocated = Math.min(remaining, value);
        remaining -= allocated;
        return value - allocated;
    });

    const surplus = needProduce > 0 ? 0 : stock - first;
    let left = surplus;
    let coveredUntil: StockPeriod | null = null;
    for (let index = 0; index < gross.length; index++) {
        if (left < gross[index]!) break;
        left -= gross[index]!;
        coveredUntil = periods[index] ?? null;
    }

    return { final, needProduce, surplus, coveredUntil };
};
