import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { PURCHASE_ORDER_APPROVAL_KIND, type PurchaseOrderApprovalKindDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { PURCHASE_ORDER_APPROVAL_KIND_LABELS } from "../po.labels";

export function PurchaseApprovalFilterBar({
    state
}: {
    state: {
        search: string;
        setSearch: (val: string) => void;
        category?: PurchaseOrderCategoryDTO | null;
        setCategory: (val: PurchaseOrderCategoryDTO | null) => void;
        /** PU3 (ui.md → Approval inbox): the kind lives in the URL; absent = every kind. */
        kind?: PurchaseOrderApprovalKindDTO | null;
        setKind: (val: PurchaseOrderApprovalKindDTO | null) => void;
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
                    <SelectItem value="IMPORT">Impor</SelectItem>
                    <SelectItem value="LOCAL">Lokal</SelectItem>
                </SelectContent>
            </Select>

            <Select
                value={state.kind ?? "ALL"}
                onValueChange={(val) => state.setKind(val === "ALL" ? null : PURCHASE_ORDER_APPROVAL_KIND.find((kind) => kind === val) ?? null)}
            >
                <SelectTrigger className="w-[150px] h-9" aria-label="Jenis">
                    <SelectValue placeholder="Semua Jenis" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="ALL">Semua Jenis</SelectItem>
                    {PURCHASE_ORDER_APPROVAL_KIND.map((kind) => (
                        <SelectItem key={kind} value={kind}>{PURCHASE_ORDER_APPROVAL_KIND_LABELS[kind]}</SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}
