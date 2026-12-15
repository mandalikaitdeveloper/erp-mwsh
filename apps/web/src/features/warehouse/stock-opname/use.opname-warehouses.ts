import { useMemo } from "react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { useWarehouse } from "@/features/warehouse/use.warehouse";

/**
 * The Warehouses an opname can target: every live STANDARD Warehouse and the one QC_INCOMING Warehouse "Gudang QC"
 * (AC63, BR49; ui.md → Stock screens of "Gudang QC"). The Warehouse list takes one `stock_role` per read, so two reads
 * run. Other pickers (adjust, "Saldo Awal", transfer) never use this hook: they keep STANDARD only (AC64, BR50).
 * `enabled` false sends no read (FD10).
 */
export function useOpnameWarehouses(enabled: boolean) {
    const standard = useWarehouse(enabled ? { stock_role: "STANDARD", take: 100, sortBy: "name", sortOrder: "asc" } : undefined);
    const qc = useWarehouse(enabled ? { stock_role: "QC_INCOMING", take: 1, sortBy: "name", sortOrder: "asc" } : undefined);
    const standardItems = standard.warehouses?.items;
    const qcItems = qc.warehouses?.items;
    const warehouses = useMemo<ResponseWarehouseDTO[]>(() => {
        const merged = [...(standardItems ?? []), ...(qcItems ?? [])];
        // A role lookup that answers the same row twice must not show it twice.
        return merged.filter((row, index) => merged.findIndex((other) => other.slug === row.slug) === index);
    }, [standardItems, qcItems]);
    return { warehouses, isLoading: standard.isLoading || qc.isLoading };
}
