import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDebounce } from "@/shared/hooks";
import { rmMasterQueries } from "./rm-picker.queries";

export function useRMPicker(opts?: { take?: number }) {
    const [search, setSearchRaw] = useState("");
    const [page, setPage] = useState(1);
    const debouncedSearch = useDebounce(search, 300);

    const setSearch = (next: string) => {
        setSearchRaw(next);
        setPage(1);
    };

    const query = useQuery(
        rmMasterQueries.list({
            search: debouncedSearch || undefined,
            page,
            take: opts?.take ?? 25,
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
