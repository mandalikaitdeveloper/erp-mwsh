import { formatProductSize } from "@/lib/utils/product-size";
import { useQuery } from "@tanstack/react-query";
import * as service from "./size.service";
import type { QuerySizeDTO } from "./size.schema";

// Read-only selector hook. Feeds the FG size combobox (select existing size or
// create a new one — the FG create/update endpoint getOrCreates by value).
export function useSizeSelector(params: QuerySizeDTO = { take: 100 }) {
    const query = useQuery({
        queryKey: ["master.size", params],
        queryFn: () => service.list(params),
        staleTime: 5 * 60_000,
    });

    const options = (query.data?.items ?? []).map((s) => ({
        value: String(s.size),
        label: formatProductSize(s.size),
    }));

    return { ...query, options };
}
