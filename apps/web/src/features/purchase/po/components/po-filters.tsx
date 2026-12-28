import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { MonthPicker } from "@/components/ui/form/month-picker";
import type { PurchaseOrderTableState } from "../use.po";
import { Button } from "@/components/ui/button";
import { POFilterDialog } from "./po-filter-dialog";

/** A search, supplier, period, or payment filter is on. The tab and the status filter of "Ordered" are not filters here. */
export function purchaseOrderFilterActive(table: PurchaseOrderTableState): boolean {
    return Boolean(table.search || table.supplierSlug || table.poMonth || table.poYear || table.paymentStatus);
}

export function resetPurchaseOrderFilters(table: PurchaseOrderTableState): void {
    table.setSearch("");
    table.applyFilters({
        supplierSlug: null,
        poMonth: null,
        poYear: null,
        ...(table.mode === "draft" ? { paymentStatus: null } : {}),
    });
}

export function PurchaseOrderFilters({ table, children }: { table: PurchaseOrderTableState; children?: ReactNode }) {
    const filterActive = purchaseOrderFilterActive(table);
    const reset = () => resetPurchaseOrderFilters(table);

    return (
        <div data-filter-bar className="flex flex-wrap items-center gap-2">
            <InputGroup className="h-9 min-w-full flex-1 bg-card sm:min-w-64 pointer-coarse:h-11">
                <InputGroupAddon>
                    <Search className="h-4 w-4" aria-hidden />
                </InputGroupAddon>
                <InputGroupInput
                    placeholder={table.mode === "draft" ? "Cari draf / bahan baku..." : "Cari nomor PO / bahan baku..."}
                    value={table.search}
                    onChange={(e) => table.setSearch(e.target.value)}
                    aria-label={table.mode === "draft" ? "Cari Draf PO" : "Cari Pesanan Pembelian (PO)"}
                    className="h-full text-xs font-medium"
                />
            </InputGroup>
            <MonthPicker
                value={table.period}
                onChange={(v) => table.setPoPeriod(v.month, v.year)}
                placeholder="Pilih bulan"
                className="h-9 w-40 text-xs font-medium pointer-coarse:h-11"
            />
            <POFilterDialog table={table} />
            {filterActive && <Button type="button" variant="ghost" size="sm" className="h-9 text-xs font-medium pointer-coarse:h-11" onClick={reset}>Reset</Button>}
            {children && <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>}
        </div>
    );
}
