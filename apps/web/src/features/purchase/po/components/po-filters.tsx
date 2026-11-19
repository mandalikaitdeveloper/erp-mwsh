import { Search } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { MonthPicker } from "@/components/ui/form/month-picker";
import type { PurchaseOrderTableState } from "../use.po";
import { purchaseOrderStatusLabel } from "../po.labels";
import { POFilterDialog } from "./po-filter-dialog";

export function PurchaseOrderFilters({ table, scopeLabel }: { table: PurchaseOrderTableState; scopeLabel?: string }) {
    return (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-end md:gap-6">
            <div className="flex flex-1 flex-col gap-2 md:flex-row md:items-center">
                <InputGroup className="bg-card md:max-w-sm">
                    <InputGroupAddon>
                        <Search className="h-4 w-4" aria-hidden />
                    </InputGroupAddon>
                    <InputGroupInput
                        placeholder={table.mode === "draft" ? "Cari draf / bahan baku..." : "Cari nomor PO / bahan baku..."}
                        value={table.search}
                        onChange={(e) => table.setSearch(e.target.value)}
                        aria-label={table.mode === "draft" ? "Cari Draf PO" : "Cari Pesanan Pembelian (PO)"}
                    />
                </InputGroup>
                <MonthPicker
                    value={table.period}
                    onChange={(v) => table.setPoPeriod(v.month, v.year)}
                    placeholder="Pilih bulan"
                    className="w-40"
                />
                <POFilterDialog table={table} />
            </div>
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                {scopeLabel ?? (table.mode === "draft" ? "Hanya draf" : `Status: ${purchaseOrderStatusLabel(table.status)}`)}
            </p>
        </div>
    );
}
