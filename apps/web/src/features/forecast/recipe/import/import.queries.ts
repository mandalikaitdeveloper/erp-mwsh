import { queryOptions, skipToken } from "@tanstack/react-query";
import * as service from "./import.service";
import { ApiClientError } from "@/lib/api";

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
        refetchInterval: query => {
            if (!id || query.state.data?.state === "completed" || query.state.data?.state === "failed") return false;
            const error = query.state.error;
            if (error instanceof ApiClientError && [401, 403, 429].includes(error.status)) return false;
            return 1000;
        },
    }),
};
