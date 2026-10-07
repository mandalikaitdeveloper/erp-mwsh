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
