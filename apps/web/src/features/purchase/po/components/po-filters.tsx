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

export function PurchaseOrderFilters({ table, count, itemControls, children }: { table: PurchaseOrderTableState; count?: ReactNode; itemControls?: ReactNode; children?: ReactNode }) {
    const filterActive = purchaseOrderFilterActive(table);
    const reset = () => resetPurchaseOrderFilters(table);

    return (
        <div data-filter-bar className="flex flex-wrap items-center gap-2 bg-card px-3 py-2">
            {count}
            {itemControls}
            <div className={itemControls ? "flex min-w-0 flex-1 basis-[38rem] flex-wrap items-center justify-end gap-2" : "contents"}>
                <InputGroup className="h-9 min-w-full flex-1 border-muted-foreground bg-card max-lg:h-11 sm:min-w-48 sm:max-w-80">
                    <InputGroupAddon>
                        <Search className="h-4 w-4" aria-hidden />
                    </InputGroupAddon>
                    <InputGroupInput
                        placeholder={table.mode === "draft" ? "Cari draf atau bahan baku" : "Cari nomor PO atau bahan baku"}
                        value={table.search}
                        onChange={(e) => table.setSearch(e.target.value)}
                        aria-label={table.mode === "draft" ? "Cari Draf PO" : "Cari Pesanan Pembelian (PO)"}
                        className="h-full max-lg:text-base max-lg:placeholder:text-xs md:text-xs"
                    />
                </InputGroup>
                <MonthPicker
                    value={table.period}
                    onChange={(v) => table.setPoPeriod(v.month, v.year)}
                    placeholder="Pilih bulan"
                    className="h-9 w-auto flex-1 text-xs font-medium max-lg:h-11 sm:w-40 sm:flex-none"
                />
                <POFilterDialog table={table} />
                {filterActive && <Button type="button" variant="ghost" size="sm" className="h-9 text-xs font-medium pointer-coarse:h-11" onClick={reset}>Reset</Button>}
                {children}
            </div>
        </div>
    );
}
