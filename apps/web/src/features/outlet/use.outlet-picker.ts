import { useQuery } from "@tanstack/react-query";
import { outletQueries } from "./outlet.queries";
import type { QueryOutletDTO } from "@erp/shared/outlet/outlet.schema";

export function useOutletSelector(params: QueryOutletDTO = { take: 500, sortBy: "name", sortOrder: "asc" }) {
    const query = useQuery({
        ...outletQueries.list(params),
        staleTime: 5 * 60_000,
    });

    const options = (query.data?.items ?? []).map((o) => ({
        value: o.code ?? o.slug, // Fallback to slug if no code
        label: o.code ? `${o.code} - ${o.name}` : o.name,
    }));

    return { ...query, options };
}
