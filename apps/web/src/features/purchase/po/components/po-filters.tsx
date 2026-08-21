import { Search } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { MonthPicker } from "@/components/ui/form/month-picker";
import type { PurchaseOrderTableState } from "../use.po";
import { POFilterDialog } from "./po-filter-dialog";

export function PurchaseOrderFilters({ table }: { table: PurchaseOrderTableState }) {
    const monthPickerValue =
        table.poMonth !== undefined && table.poYear !== undefined
            ? { month: table.poMonth, year: table.poYear }
            : undefined;

    return (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-end md:gap-6">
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
                <MonthPicker
                    value={monthPickerValue}
                    onChange={(v) => table.setPoPeriod(v.month, v.year)}
                    placeholder="Pilih bulan"
                    className="w-40"
                />
                <POFilterDialog table={table} />
            </div>
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                {table.mode === "draft" ? "Hanya draft" : "Hanya PO open (Ordered / Sebagian)"}
            </p>
        </div>
    );
}

