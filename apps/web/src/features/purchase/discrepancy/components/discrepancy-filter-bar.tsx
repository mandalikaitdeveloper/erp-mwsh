import type { QueryPurchaseOrderDiscrepancyDTO } from "@erp/shared/purchase/discrepancy/discrepancy.schema";
import { QueryPurchaseOrderDiscrepancySchema } from "@erp/shared/purchase/discrepancy/discrepancy.schema";

export function PurchaseOrderDiscrepancyFilterBar({
  search,
  onSearch,
  category,
  onCategory,
}: {
  search: string;
  onSearch: (value: string) => void;
  category?: QueryPurchaseOrderDiscrepancyDTO["category"];
  onCategory: (value: QueryPurchaseOrderDiscrepancyDTO["category"] | undefined) => void;
}) {
  return <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4">
    <input className="h-9 min-w-64 rounded-md border bg-background px-3 text-sm" placeholder="Cari PO, supplier, atau RM" value={search} onChange={(event) => onSearch(event.target.value)} />
    <select className="h-9 rounded-md border bg-background px-3 text-sm" value={category ?? ""} onChange={(event) => onCategory(QueryPurchaseOrderDiscrepancySchema.shape.category.safeParse(event.target.value || undefined).data)}>
      <option value="">Semua kategori</option><option value="FRAGRANCE">Fragrance</option><option value="IMPORT">Import</option><option value="LOCAL">Local</option>
    </select>
  </div>;
}
