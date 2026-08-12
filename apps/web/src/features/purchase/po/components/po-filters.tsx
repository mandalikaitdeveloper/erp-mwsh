import { Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { SelectFilter } from "@/components/ui/form/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { supplierQueries } from "@/features/suppliers/supplier.queries";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { MONTH_OPTIONS, YEAR_OPTIONS } from "@/features/forecast/components/period-label";
import { PURCHASE_ORDER_STATUS } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderTableState } from "../use.po";

const STATUS_LABELS: Record<(typeof PURCHASE_ORDER_STATUS)[number], string> = {
    DRAFT: "Draft",
    ORDERED: "Ordered",
    PARTIALLY_RECEIVED: "Sebagian Diterima",
    RECEIVED: "Diterima",
    CANCELLED: "Dibatalkan",
};

const STATUS_OPTIONS = PURCHASE_ORDER_STATUS.map((status) => ({ value: status, label: STATUS_LABELS[status] }));

export function PurchaseOrderFilters({ table }: { table: PurchaseOrderTableState }) {
    const { has } = usePermissions();
    const canReadSupplier = has(PERMISSIONS.supplier.read);
    const suppliers = useQuery({
        ...supplierQueries.list({ take: 100, sortBy: "name", sortOrder: "asc" }),
        enabled: canReadSupplier,
    });
    const supplierOptions = (suppliers.data?.items ?? []).map((supplier) => ({
        value: supplier.slug,
        label: supplier.name,
    }));

    return (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4">
            <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
                <InputGroup className="bg-card md:max-w-sm">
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

                <SelectFilter
                    value={table.status}
                    options={STATUS_OPTIONS}
                    placeholder="Semua Status"
                    aria-label="Filter status PO"
                    className="w-full md:w-44"
                    onChange={(value) => table.setStatus(value as PurchaseOrderTableState["status"])}
                    onReset={() => table.setStatus(null)}
                />

                {canReadSupplier && (
                    <SelectFilter
                        value={table.supplierSlug}
                        options={supplierOptions}
                        isLoading={suppliers.isLoading}
                        canSearching
                        placeholder="Semua Supplier"
                        aria-label="Filter supplier"
                        className="w-full md:w-52"
                        onChange={(value) => table.setSupplierSlug(String(value))}
                        onReset={() => table.setSupplierSlug(null)}
                    />
                )}

                <div className="flex items-center gap-2">
                    <SelectFilter
                        value={table.poMonth}
                        options={MONTH_OPTIONS}
                        placeholder="Bulan PO"
                        aria-label="Filter bulan PO"
                        className="w-28"
                        onChange={(value) => table.setPoPeriod(Number(value), table.poYear ?? null)}
                        onReset={() => table.setPoPeriod(null, table.poYear ?? null)}
                    />
                    <SelectFilter
                        value={table.poYear}
                        options={YEAR_OPTIONS}
                        canSearching
                        placeholder="Tahun PO"
                        aria-label="Filter tahun PO"
                        className="w-28"
                        onChange={(value) => table.setPoPeriod(table.poMonth ?? null, Number(value))}
                        onReset={() => table.setPoPeriod(table.poMonth ?? null, null)}
                    />
                </div>

                <Label className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <Checkbox
                        checked={table.openOnly}
                        onCheckedChange={(checked) => table.setOpenOnly(checked === true)}
                        aria-label="Hanya PO open"
                    />
                    Hanya PO Open
                </Label>
            </div>

            <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                {table.openOnly
                    ? "Menampilkan PO open (Ordered / Sebagian) secara default."
                    : "Menampilkan seluruh status PO."}
            </Label>
        </div>
    );
}
