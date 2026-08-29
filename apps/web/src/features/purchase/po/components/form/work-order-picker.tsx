import { useEffect, useMemo, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useForecastRmWorkOrders } from "@/features/forecast/rm/use.rm";
import type { ResponseForecastRmWorkOrderListItemDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

/**
 * Full Work Order row selected by the buyer. Kept as the canonical Forecast
 * RM row (not a reduced projection) so the PO editor has enough data
 * (rm_slug, preferred supplier/price) to pre-fill a matching line item with
 * a real `POWorkOrderAllocation` — see spec §7.1 and §8.4.
 */
export type WorkOrderSelection = ResponseForecastRmWorkOrderListItemDTO;

export function WorkOrderPicker({
    onSelectionChange,
    supplierSlug,
}: {
    onSelectionChange: (rows: WorkOrderSelection[]) => void;
    supplierSlug?: string;
}) {
    const [selected, setSelected] = useState<Map<number, WorkOrderSelection>>(new Map());
    const { rows, isLoading, isError } = useForecastRmWorkOrders({
        page: 1,
        take: 100,
        status: "APPROVED",
    });

    useEffect(() => {
        if (!supplierSlug) return;
        const compatible = new Map(
            [...selected].filter(([, row]) => row.preferred_supplier?.slug === supplierSlug),
        );
        if (compatible.size !== selected.size) {
            setSelected(compatible);
            onSelectionChange(Array.from(compatible.values()));
        }
    }, [onSelectionChange, selected, supplierSlug]);

    const toggle = (row: ResponseForecastRmWorkOrderListItemDTO) => {
        const next = new Map(selected);
        if (next.has(row.work_order_id)) {
            next.delete(row.work_order_id);
        } else {
            next.set(row.work_order_id, row);
        }
        setSelected(next);
        onSelectionChange(Array.from(next.values()));
    };

    const isSelected = (id: number) => selected.has(id);
    const selectedSupplierSlug =
        supplierSlug ?? selected.values().next().value?.preferred_supplier?.slug;
    const totalRemaining = useMemo(
        () => Array.from(selected.values()).reduce((sum, row) => sum + row.remaining_qty, 0),
        [selected],
    );

    if (isLoading) return <p className="text-xs text-muted-foreground">Memuat Work Order...</p>;
    if (isError) return <p className="text-xs text-destructive">Gagal memuat Work Order.</p>;
    if (rows.length === 0) return <p className="text-xs text-muted-foreground">Tidak ada Work Order APPROVED.</p>;

    return (
        <div className="flex flex-col gap-2">
            {rows.map((row) => {
                const hasDifferentSupplier =
                    selectedSupplierSlug !== undefined &&
                    row.preferred_supplier?.slug !== selectedSupplierSlug;
                return (
                <Label
                    key={row.work_order_id}
                    className="flex items-center justify-between gap-3 rounded-md border border-border p-3"
                >
                    <div className="flex items-center gap-2">
                        <Checkbox
                            checked={isSelected(row.work_order_id)}
                            disabled={hasDifferentSupplier && !isSelected(row.work_order_id)}
                            onCheckedChange={() => toggle(row)}
                            aria-label={`Pilih Work Order ${row.rm_name} ${row.month}/${row.year}`}
                        />
                        <div>
                            <p className="text-sm font-medium">{row.rm_name}</p>
                            <p className="text-xs text-muted-foreground">
                                {row.month}/{row.year} · Approved {row.approved_qty} · Sisa{" "}
                                {row.remaining_qty}
                            </p>
                        </div>
                    </div>
                    <span className="font-mono text-xs text-muted-foreground">
                        {row.coverage}
                    </span>
                </Label>
                );
            })}
            <p className="text-xs text-muted-foreground">
                Total tersedia: <span className="font-mono font-semibold">{totalRemaining}</span>
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => {
                setSelected(new Map());
                onSelectionChange([]);
            }}>
                Kosongkan pilihan
            </Button>
        </div>
    );
}
