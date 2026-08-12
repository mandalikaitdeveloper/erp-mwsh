import { useMemo, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { useForecastRmWorkOrders } from "@/features/forecast/rm/use.rm";
import type { ResponseForecastRmWorkOrderListItemDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

export type WorkOrderSelection = {
    work_order_id: number;
    approved_qty: number;
    remaining_qty: number;
};

export function WorkOrderPicker({
    onSelectionChange,
}: {
    onSelectionChange: (rows: WorkOrderSelection[]) => void;
}) {
    const [selected, setSelected] = useState<Map<number, WorkOrderSelection>>(new Map());
    const { rows, isLoading, isError } = useForecastRmWorkOrders({
        page: 1,
        take: 100,
        status: "APPROVED",
    });

    const toggle = (row: ResponseForecastRmWorkOrderListItemDTO) => {
        const next = new Map(selected);
        if (next.has(row.work_order_id)) {
            next.delete(row.work_order_id);
        } else {
            next.set(row.work_order_id, {
                work_order_id: row.work_order_id,
                approved_qty: row.approved_qty,
                remaining_qty: row.remaining_qty,
            });
        }
        setSelected(next);
        onSelectionChange(Array.from(next.values()));
    };

    const isSelected = (id: number) => selected.has(id);
    const totalRemaining = useMemo(
        () => Array.from(selected.values()).reduce((sum, row) => sum + row.remaining_qty, 0),
        [selected],
    );

    if (isLoading) return <p className="text-xs text-muted-foreground">Memuat Work Order...</p>;
    if (isError) return <p className="text-xs text-destructive">Gagal memuat Work Order.</p>;
    if (rows.length === 0) return <p className="text-xs text-muted-foreground">Tidak ada Work Order APPROVED.</p>;

    return (
        <div className="flex flex-col gap-2">
            {rows.map((row) => (
                <label
                    key={row.work_order_id}
                    className="flex items-center justify-between gap-3 rounded-md border border-border p-3"
                >
                    <div className="flex items-center gap-2">
                        <Checkbox
                            checked={isSelected(row.work_order_id)}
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
                </label>
            ))}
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