import { useCallback } from "react";
import { parseListSearch } from "@/lib/list-search";
import { PurchaseOrderApprovalTable } from "./po-approval-table";
import { usePurchaseOrderApprovalQuery } from "../use.po";
import { PurchaseApprovalFilterBar } from "./po-approval-filter-bar";
import {
    QueryPurchaseOrderApprovalSchema,
    type QueryPurchaseOrderApprovalDTO,
} from "@erp/shared/purchase/po/po.schema";
import { useQueryParams, useDebouncedUrlInput } from "@/shared/hooks";

export function validatePurchaseOrderApprovalSearch(search: Record<string, unknown>): QueryPurchaseOrderApprovalDTO {
    return parseListSearch(QueryPurchaseOrderApprovalSchema, search);
}

export function PurchaseOrderApprovalPage({ search }: { search: QueryPurchaseOrderApprovalDTO }) {
    const { batchSet } = useQueryParams();
    
    const commitSearch = useCallback(
        (value: string) => {
            batchSet({ search: value || undefined, page: "1" });
        },
        [batchSet],
    );
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const state = {
        search: searchInput,
        setSearch: setSearchInput,
        category: search.category,
        setCategory: (c: string | null) => batchSet({ category: c ?? undefined, page: "1" }),
        kind: search.kind,
        setKind: (k: string | null) => batchSet({ kind: k ?? undefined, page: "1" }),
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
                        Persetujuan PO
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
                    isError={query.isError}
                    onRetry={() => void query.refetch()}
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
