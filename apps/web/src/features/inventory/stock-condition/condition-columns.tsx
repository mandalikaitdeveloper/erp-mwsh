import type { ColumnDef } from "@tanstack/react-table";
import { cn } from "@/lib/utils";

type QtyReader<TData> = (row: TData) => number | null | undefined;

export const STOCK_CONDITION_GROUP_ID = "stock_condition";

/**
 * One grouped header "KONDISI" over the stock-condition balances (GOOD, HOLD, REJECT).
 * Pass `hold` for raw material and finished goods: a dual-role item held in QC has HOLD stock (AC13).
 * TERSEDIA is not a column: it equals GOOD on an operational location.
 */
export function stockConditionColumnGroup<TData>(options: {
    good: QtyReader<TData>;
    hold?: QtyReader<TData>;
    reject: QtyReader<TData>;
    format?: (value: number) => string;
    align?: "left" | "right";
}): ColumnDef<TData> {
    const format = options.format ?? ((value: number) => String(value));
    const right = options.align === "right";
    const leaf = (id: string, label: string, tone: string, read: QtyReader<TData>): ColumnDef<TData> => ({
        id,
        meta: { label: label },
        header: () => (
            <div className={cn(right && "flex justify-end")}>
                <span className={tone}>{label}</span>
            </div>
        ),
        cell: ({ row }) => (
            <div className={cn("font-mono tabular-nums text-sm font-semibold text-foreground", right && "text-right")}>
                {format(read(row.original) ?? 0)}
            </div>
        ),
    });

    const columns: ColumnDef<TData>[] = [leaf("good_qty", "GOOD", "text-success", options.good)];
    if (options.hold) columns.push(leaf("hold_qty", "HOLD", "text-warning", options.hold));
    columns.push(leaf("reject_qty", "REJECT", "text-destructive", options.reject));

    return {
        id: STOCK_CONDITION_GROUP_ID,
        header: "KONDISI",
        meta: { headerClassName: "text-center" },
        columns,
    };
}
