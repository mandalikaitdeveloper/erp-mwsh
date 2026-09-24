import { useState, useEffect, useRef } from "react";
import { PurchaseOrderApprovalTable } from "./po-approval-table";
import { usePurchaseOrderApprovalQuery } from "../use.po";
import { PurchaseApprovalFilterBar } from "./po-approval-filter-bar";
import {
    QueryPurchaseOrderApprovalSchema,
    type QueryPurchaseOrderApprovalDTO,
} from "@erp/shared/purchase/po/po.schema";
import { useQueryParams, useDebounce } from "@/shared/hooks";

export function validatePurchaseOrderApprovalSearch(search: Record<string, unknown>): QueryPurchaseOrderApprovalDTO {
    return QueryPurchaseOrderApprovalSchema.parse(search);
}

export function PurchaseOrderApprovalPage({ search }: { search: QueryPurchaseOrderApprovalDTO }) {
    const { batchSet } = useQueryParams();
    
    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    const lastCommittedSearch = useRef(search.search);

    useEffect(() => {
        const committedSearch = debouncedSearch || undefined;
        if (committedSearch !== lastCommittedSearch.current) {
            lastCommittedSearch.current = committedSearch;
            batchSet({ search: committedSearch, page: "1" });
        }
    }, [debouncedSearch, batchSet]);

    useEffect(() => {
        if (search.search !== lastCommittedSearch.current) {
            lastCommittedSearch.current = search.search;
            setSearchInput(search.search ?? "");
        }
    }, [search.search]);

    const state = {
        search: searchInput,
        setSearch: setSearchInput,
        category: search.category,
        setCategory: (c: string | null) => batchSet({ category: c ?? undefined, page: "1" }),
        page: search.page ?? 1,
        setPage: (p: number) => batchSet({ page: String(p) }),
        take: search.take ?? 25,
        setTake: (t: number) => batchSet({ take: String(t), page: "1" }),
    };

    const query = usePurchaseOrderApprovalQuery(search);

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Approval Purchase Order
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Daftar PO yang menunggu keputusan Anda
                    </p>
                </div>
            </div>
            <div className="flex flex-col gap-4">
                <PurchaseApprovalFilterBar state={state} />
                <PurchaseOrderApprovalTable 
                    data={query.data} 
                    isLoading={query.isLoading}
                    total={query.meta?.total ?? 0}
                    page={state.page}
                    pageSize={state.take}
                    onPageChange={state.setPage}
                    onPageSizeChange={state.setTake}
                />
            </div>
        </div>
    );
}
