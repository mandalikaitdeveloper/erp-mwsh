import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";

export function PurchaseApprovalFilterBar({
    state
}: {
    state: {
        search: string;
        setSearch: (val: string) => void;
        category?: PurchaseOrderCategoryDTO | null;
        setCategory: (val: PurchaseOrderCategoryDTO | null) => void;
    }
}) {
    return (
        <div className="flex flex-wrap items-center gap-3 bg-card p-3 rounded-md border border-border">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                    placeholder="Cari nomor PO, nama supplier..."
                    className="pl-9 h-9"
                    value={state.search}
                    onChange={(e) => state.setSearch(e.target.value)}
                />
            </div>
            
            <Select 
                value={state.category ?? "ALL"} 
                onValueChange={(val) => state.setCategory(val === "ALL" ? null : val as PurchaseOrderCategoryDTO)}
            >
                <SelectTrigger className="w-[150px] h-9">
                    <SelectValue placeholder="Semua Kategori" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="ALL">Semua Kategori</SelectItem>
                    <SelectItem value="FRAGRANCE">Fragrance</SelectItem>
                    <SelectItem value="IMPORT">Import</SelectItem>
                    <SelectItem value="LOCAL">Local</SelectItem>
                </SelectContent>
            </Select>
        </div>
    );
}
