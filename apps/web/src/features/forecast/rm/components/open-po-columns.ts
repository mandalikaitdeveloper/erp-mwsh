import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

export type OpenPoPeriod = { month: number; year: number };

type OpenPoMonthly = ResponseForecastRmDTO["open_po_monthly"];

const periodKey = (period: OpenPoPeriod): number => period.year * 12 + (period.month - 1);

const shift = (period: OpenPoPeriod, delta: number): OpenPoPeriod => {
    const index = periodKey(period) + delta;
    return { month: (index % 12) + 1, year: Math.floor(index / 12) };
};

export function deriveOpenPoPeriods(
    rows: OpenPoMonthly[],
    anchor: OpenPoPeriod,
    poMonths: number,
): OpenPoPeriod[] {
    const horizon = Array.from({ length: poMonths }, (_, index) => shift(anchor, index));
    const anchorKey = periodKey(anchor);
    const historical = new Map<number, OpenPoPeriod>();
    for (const row of rows) {
        for (const entry of row) {
            const key = periodKey(entry);
            if (key >= anchorKey) continue;
            historical.set(key, { month: entry.month, year: entry.year });
        }
    }
    return [
        ...[...historical.entries()].sort(([a], [b]) => a - b).map(([, period]) => period),
        ...horizon,
    ];
}
