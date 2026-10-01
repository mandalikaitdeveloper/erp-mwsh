import { queryOptions, skipToken } from "@tanstack/react-query";
import * as service from "./import.service";

export const recipeImportQueries = {
    preview: (id: string) => queryOptions({
        queryKey: ["forecast.recipe.import", "preview", id],
        queryFn: id ? () => service.getPreview(id) : skipToken,
        retry: false,
    }),
    status: (id: string) => queryOptions({
        queryKey: ["forecast.recipe.import", "status", id],
        queryFn: id ? () => service.getStatus(id) : skipToken,
        retry: false,
        refetchInterval: query => !id || query.state.data?.state === "completed" || query.state.data?.state === "failed" ? false : 1000,
    }),
};
