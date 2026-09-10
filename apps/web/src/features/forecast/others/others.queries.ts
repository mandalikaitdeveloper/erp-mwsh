import { queryOptions } from "@tanstack/react-query";
import * as forecastRmService from "@/features/forecast/rm/rm.service";
import { getCurrentPeriod } from "@/features/forecast/rm/rm.queries";
import type { QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

// Namespace sengaja dipisah dari forecastRmKeys agar cache dua halaman tidak
// saling menabrak. Konsekuensinya mutasi harus meng-invalidate KEDUA key —
// lihat useInvalidateForecastOthers di use.others.ts.
export const forecastOthersKeys = {
    all: ["forecast-others"] as const,
    list: (params: QueryForecastRmDTO) => [...forecastOthersKeys.all, "list", params] as const,
};

// Halaman Others SELALU mengirim is_others: true — tidak ada toggle di UI.
export function normalizeForecastOthersQuery(
    params: QueryForecastRmDTO,
    now: Date = new Date(),
): QueryForecastRmDTO {
    const current = getCurrentPeriod(now);
    return {
        ...params,
        is_others: true,
        page: params.page ?? 1,
        take: params.take ?? 25,
        sortBy: params.sortBy ?? "code",
        sortOrder: params.sortOrder ?? "asc",
        horizon: params.horizon ?? 4,
        start_month: params.start_month ?? current.month,
        start_year: params.start_year ?? current.year,
    };
}

export const forecastOthersQueries = {
    list: (params: QueryForecastRmDTO) =>
        queryOptions({
            queryKey: forecastOthersKeys.list(params),
            queryFn: () => forecastRmService.list(params),
        }),
};
