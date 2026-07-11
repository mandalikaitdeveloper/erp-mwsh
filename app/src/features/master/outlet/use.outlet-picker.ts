import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDebounce } from "@/shared/hooks";
import { outletMasterQueries } from "./outlet.queries";
import type { OutletTypeDTO } from "@/shared/types";

export function useOutletPicker(opts?: { take?: number; type?: OutletTypeDTO }) {
    const [search, setSearchRaw] = useState("");
    const [page, setPage] = useState(1);
    const debouncedSearch = useDebounce(search, 300);

    const setSearch = (next: string) => {
        setSearchRaw(next);
        setPage(1);
    };

    const query = useQuery(
        outletMasterQueries.list({
            search: debouncedSearch || undefined,
            page,
            take: opts?.take ?? 25,
            type: opts?.type,
        }),
    );

    return {
        options: query.data?.data ?? [],
        total: query.data?.len ?? 0,
        isLoading: query.isLoading,
        isFetching: query.isFetching,
        search,
        setSearch,
        page,
        setPage,
    };
}
