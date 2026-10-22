import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

const rmQuantityFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

/** RM overrides and stock quantities retain their canonical two decimal places. */
export function formatRmQuantity(value: number): string {
    return rmQuantityFormatter.format(value);
}

export function planningNeedCells(
    monthly: NonNullable<ResponseForecastRmDTO["planning"]>["monthly"],
    periods: readonly { month: number; year: number }[],
    horizon: number,
    netStock: number,
) {
    // Canonical RM quantities have two decimals. Compare exact hundredths so
    // 0.1 + 0.2 does not falsely exceed stock 0.3 through floating-point error.
    const hundredths = (value: number) => BigInt(value.toFixed(2).replace(".", ""));
    let cumulative = 0n;
    const stock = hundredths(netStock);
    return periods.map((period, index) => {
        const need = monthly.find(item => item.month === period.month && item.year === period.year);
        if (need) cumulative += hundredths(need.effective_need);
        return { ...period, amount: need?.effective_need, source: need?.source_need,
            overridden: need !== undefined && need.override_need !== null,
            locked: need?.locked ?? true, inHorizon: index < horizon,
            insufficient: need !== undefined && cumulative > stock };
    });
}

export type AnchorPackSuggestion = { packs: number; wholePacks: number; quantity: number };

/**
 * Audit #5: an anchor is bought in whole packs. Converts a stock quantity (for example KG) to packs,
 * rounds up to whole packs, and returns that amount in the stock unit (2 decimals, the Work Order scale).
 */
export function anchorPackSuggestion(quantity: number, stockPerPack: number | null | undefined): AnchorPackSuggestion | null {
    if (!(quantity > 0) || stockPerPack == null || !(stockPerPack > 0)) return null;
    const packs = quantity / stockPerPack;
    // A float leftover (2.0000000001) must not add a pack.
    const wholePacks = Math.ceil(Number(packs.toFixed(6)));
    return {
        packs: Math.round(packs * 100) / 100,
        wholePacks,
        quantity: Math.round(wholePacks * stockPerPack * 100) / 100,
    };
}
