import { useQuery } from "@tanstack/react-query";
import * as service from "./fg-category.service";
import type { QueryFGCategoryDTO } from "./fg-category.schema";

// Read-only selector hook. Feeds the FG category combobox (select existing
// category or create a new one — the FG create/update endpoint getOrCreates
// by name).
export function useFGCategorySelector(params: QueryFGCategoryDTO = { take: 100 }) {
    const query = useQuery({
        queryKey: ["master.fg-category", params],
        queryFn: () => service.list(params),
        staleTime: 5 * 60_000,
    });

    const options = (query.data?.items ?? []).map((c) => ({
        value: c.slug,
        label: c.name,
    }));

    return { ...query, options };
}
