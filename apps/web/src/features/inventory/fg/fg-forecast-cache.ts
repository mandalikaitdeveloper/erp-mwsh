import type { QueryClient } from "@tanstack/react-query";
import { forecastKeys } from "@/features/forecast/forecast.queries";
import { forecastOthersKeys } from "@/features/forecast/others/others.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";

export function invalidateFGForecast(qc: QueryClient) {
    // Includes Settings group lists, details, and history under the forecast namespace.
    void qc.invalidateQueries({ queryKey: forecastKeys.all, type: "all" });
    void qc.invalidateQueries({ queryKey: forecastOthersKeys.all, type: "all" });
    void qc.invalidateQueries({ predicate: query => query.queryKey[0] === forecastRmKeys.all[0] && query.queryKey[1] !== "run", type: "all" });
}
