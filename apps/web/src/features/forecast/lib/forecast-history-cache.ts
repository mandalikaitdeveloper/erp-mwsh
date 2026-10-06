import type { QueryClient } from "@tanstack/react-query";
import { forecastKeys } from "../forecast.queries";
import { forecastOthersKeys } from "../others/others.queries";
import { historyKeys } from "../history/history.queries";
import { invalidateRecipeBom } from "@/lib/recipe-bom-cache";

export async function invalidateFinalizedForecast(client: QueryClient): Promise<void> {
    await Promise.all([
        client.invalidateQueries({ queryKey: historyKeys.all, type: "all" }),
        invalidateRecipeBom(client),
        client.invalidateQueries({
            predicate: (query) =>
                [forecastKeys.all[0], forecastOthersKeys.all[0]].some((key) => key === query.queryKey[0]) &&
                query.queryKey[1] !== "run",
            type: "all",
        }),
    ]);
}
