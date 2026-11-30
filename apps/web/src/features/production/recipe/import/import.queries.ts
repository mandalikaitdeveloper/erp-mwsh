import { queryOptions, skipToken } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import type { ResponseProductionRecipeImportStatusDTO } from "@erp/shared/production/recipe/import/import.schema";
import { PRODUCTION_RECIPE_KEY } from "../recipe.queries";
import * as importService from "./import.service";

export const PRODUCTION_RECIPE_IMPORT_KEY = "import";

const POLL_INTERVAL_MS = 1000;

// Polls while the job is queued or active. Stops at completed and failed, and on 401, 403, and 429 (FS08).
// A 5xx keeps polling, because a transient error can recover.
export function importStatusPollInterval(state: { data?: ResponseProductionRecipeImportStatusDTO; error: unknown }): number | false {
    const jobState = state.data?.state;
    if (jobState === "completed" || jobState === "failed") return false;
    if (state.error instanceof ApiClientError && [401, 403, 429].includes(state.error.status)) return false;
    return POLL_INTERVAL_MS;
}

export const productionRecipeImportQueries = {
    preview: (importId: string) =>
        queryOptions({
            queryKey: [PRODUCTION_RECIPE_KEY, PRODUCTION_RECIPE_IMPORT_KEY, "preview", importId],
            queryFn: importId ? () => importService.getPreview(importId) : skipToken,
            retry: false,
        }),
    status: (importId: string) =>
        queryOptions({
            queryKey: [PRODUCTION_RECIPE_KEY, PRODUCTION_RECIPE_IMPORT_KEY, "status", importId],
            queryFn: importId ? () => importService.getStatus(importId) : skipToken,
            retry: false,
            refetchInterval: (query) => importStatusPollInterval(query.state),
        }),
};
