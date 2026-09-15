import { useQuery } from "@tanstack/react-query";
import * as service from "./unit.service";
import type { QueryUnitDTO } from "@erp/shared/master/unit/unit.schema";

// Read-only selector hook. Feeds the RM filter dropdown (filter by `unit_slug`)
// and can seed free-text suggestions in the RM form.
export function useUnitSelector(params: QueryUnitDTO = { take: 100 }) {
    const query = useQuery({
        queryKey: ["master.unit", params],
        queryFn: () => service.list(params),
        staleTime: 5 * 60_000,
    });

    const options = (query.data?.items ?? []).map((u) => ({
        value: u.slug,
        label: u.name,
    }));

    return { ...query, options };
}
