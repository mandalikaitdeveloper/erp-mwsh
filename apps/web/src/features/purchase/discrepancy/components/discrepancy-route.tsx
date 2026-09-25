import { useEffect, useRef, useState } from "react";
import { useDebounce, useQueryParams } from "@/shared/hooks";
import { QueryPurchaseOrderDiscrepancySchema, type QueryPurchaseOrderDiscrepancyDTO } from "@erp/shared/purchase/discrepancy/discrepancy.schema";
import { usePurchaseOrderDiscrepancyQuery } from "../use.discrepancy";
import { PurchaseOrderDiscrepancyFilterBar } from "./discrepancy-filter-bar";
import { PurchaseOrderDiscrepancyTable } from "./discrepancy-table";

export const validatePurchaseOrderDiscrepancySearch = (search: Record<string, unknown>): QueryPurchaseOrderDiscrepancyDTO => QueryPurchaseOrderDiscrepancySchema.strip().parse(search);

export function PurchaseOrderDiscrepancyPage({ search }: { search: QueryPurchaseOrderDiscrepancyDTO }) {
  const { batchSet } = useQueryParams();
  const [input, setInput] = useState(search.search ?? "");
  const debounced = useDebounce(input, 400);
  const last = useRef(search.search);
  const syncingFromRoute = useRef(false);
  useEffect(() => {
    if (search.search !== last.current) {
      syncingFromRoute.current = true;
      setInput(search.search ?? "");
      last.current = search.search;
    }
  }, [search.search]);
  useEffect(() => {
    if (syncingFromRoute.current) {
      syncingFromRoute.current = false;
      return;
    }
    const value = debounced || undefined;
    if (value !== last.current) {
      last.current = value;
      batchSet({ search: value, page: "1" });
    }
  }, [batchSet, debounced]);
  const query = usePurchaseOrderDiscrepancyQuery(search);
  const page = search.page ?? 1;
  const take = search.take ?? 25;
  const total = query.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / take));
  return <div className="flex w-full flex-col gap-5"><div><h1 className="text-2xl font-bold tracking-tight">Laporan Selisih Terima</h1><p className="text-sm text-muted-foreground">Pantau kuantitas dan nilai barang yang belum diterima.</p></div><PurchaseOrderDiscrepancyFilterBar search={input} onSearch={setInput} category={search.category} onCategory={(value) => batchSet({ category: value, page: "1" })} /><PurchaseOrderDiscrepancyTable items={query.data?.items ?? []} isLoading={query.isLoading} page={page} pageCount={pageCount} onPageChange={(nextPage) => batchSet({ page: String(nextPage) })} /></div>;
}
