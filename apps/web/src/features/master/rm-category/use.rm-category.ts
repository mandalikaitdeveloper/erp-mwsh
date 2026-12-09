import { useQuery } from "@tanstack/react-query";
import { rmCategoryPickerQueries } from "./rm-category.queries";
import type { QueryRMCategoryDTO } from "./rm-category.schema";

// Read-only selector hook. Feeds the RM filter dropdown (filter by
// `category_slug`) and can seed free-text suggestions in the RM form.
export function useRMCategorySelector(params: QueryRMCategoryDTO = { take: 100 }) {
    const query = useQuery({
        ...rmCategoryPickerQueries.list(params),
        staleTime: 5 * 60_000,
    });

    const options = (query.data?.items ?? []).map((c) => ({
        value: c.slug,
        label: c.name,
    }));

    return { ...query, options };
}
