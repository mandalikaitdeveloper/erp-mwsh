import { useCallback } from "react";
import { usePageTitle } from "@/components/providers/page-title";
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
    usePageTitle("Persetujuan PO");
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
        <div className="flex w-full min-w-0 flex-col gap-5">
            <h1 className="text-2xl font-bold tracking-tight text-primary">Persetujuan PO</h1>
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
                filtered={Boolean(search.search || search.category || search.kind)}
                renderToolbar={(settings) => (
                    <PurchaseApprovalFilterBar
                        state={state}
                        total={query.isError ? undefined : query.meta?.total}
                        columnSettings={settings}
                    />
                )}
            />
        </div>
    );
}
