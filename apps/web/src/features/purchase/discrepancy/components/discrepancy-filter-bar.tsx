import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  return (
    <div className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between">
      <div className="flex flex-1 flex-col gap-3 md:flex-row md:items-center">
        <Input
          aria-label="Cari PO, supplier, atau RM"
          className="h-9 w-full bg-card text-xs md:min-w-64"
          placeholder="Cari PO, supplier, atau RM"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
        <Select
          value={category ?? "ALL"}
          onValueChange={(value) =>
            onCategory(value === "ALL" ? undefined : QueryPurchaseOrderDiscrepancySchema.shape.category.safeParse(value).data)
          }
        >
          <SelectTrigger aria-label="Kategori" className="h-9 w-full bg-card text-xs md:w-[180px]">
            <SelectValue placeholder="Semua kategori" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem className="text-xs" value="ALL">Semua kategori</SelectItem>
            <SelectItem className="text-xs" value="FRAGRANCE">Fragrance</SelectItem>
            <SelectItem className="text-xs" value="IMPORT">Import</SelectItem>
            <SelectItem className="text-xs" value="LOCAL">Local</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
