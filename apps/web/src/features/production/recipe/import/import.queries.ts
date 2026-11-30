import { queryOptions, skipToken } from "@tanstack/react-query";
import { importStatusPollInterval } from "@/lib/import-status-poll";
import { PRODUCTION_RECIPE_KEY } from "../recipe.queries";
import * as importService from "./import.service";

export const PRODUCTION_RECIPE_IMPORT_KEY = "import";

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
