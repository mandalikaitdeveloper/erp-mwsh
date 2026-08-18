import { Search } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import type { PurchaseOrderTableState } from "../use.po";
import { POFilterDialog } from "./po-filter-dialog";

export function PurchaseOrderFilters({ table }: { table: PurchaseOrderTableState }) {
    return (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-1 flex-col gap-2 md:flex-row md:items-center">
                <InputGroup className="bg-card md:max-w-sm">
                    <InputGroupAddon>
                        <Search className="h-4 w-4" aria-hidden />
                    </InputGroupAddon>
                    <InputGroupInput
                        placeholder={table.mode === "draft" ? "Cari draft / RM..." : "Cari nomor / RM..."}
                        value={table.search}
                        onChange={(e) => table.setSearch(e.target.value)}
                        aria-label={table.mode === "draft" ? "Cari Draft Purchase Order" : "Cari Purchase Order"}
                    />
                </InputGroup>
                <POFilterDialog table={table} />
            </div>
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                {table.mode === "draft" ? "Hanya draft" : "Hanya PO open (Ordered / Sebagian)"}
            </p>
        </div>
    );
}
