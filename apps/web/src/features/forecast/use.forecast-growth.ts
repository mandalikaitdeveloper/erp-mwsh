import { useQueries } from "@tanstack/react-query";
import { settingsQueries } from "./settings/settings.queries";

/** Current Growth settings for the visible horizon, fetched once per year. */
export function useForecastGrowth(periods: Array<{ year: number; month: number }>, enabled: boolean) {
    const years = enabled ? [...new Set(periods.map((period) => period.year))] : [];
    const queries = useQueries({
        queries: years.map((year) => settingsQueries.percentages({ year })),
    });
    const growthByPeriod = new Map<string, number | null>();
    for (const query of queries) {
        if (!query.isSuccess) continue;
        for (const row of query.data) {
            growthByPeriod.set(`${row.year}-${row.month}`, row.value);
        }
    }
    return {
        growthByPeriod,
        isLoading: queries.some((query) => query.isPending),
        isError: queries.some((query) => query.isError),
    };
}
