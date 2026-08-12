import { Search } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import type { PurchaseOrderTableState } from "../use.po";

export function PurchaseOrderFilters({ table }: { table: PurchaseOrderTableState }) {
    return (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <InputGroup className="max-w-sm">
                <InputGroupAddon>
                    <Search className="h-4 w-4" aria-hidden />
                </InputGroupAddon>
                <InputGroupInput
                    placeholder="Cari nomor / RM..."
                    value={table.search}
                    onChange={(e) => table.setSearch(e.target.value)}
                    aria-label="Cari Purchase Order"
                />
            </InputGroup>
            <p className="text-xs text-muted-foreground">
                Menampilkan PO open (Ordered / Sebagian) secara default.
            </p>
        </div>
    );
}