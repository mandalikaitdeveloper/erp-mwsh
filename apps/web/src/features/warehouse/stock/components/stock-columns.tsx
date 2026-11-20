import type { ColumnDef } from "@tanstack/react-table";
import { SortableHeader } from "@/components/ui/table/sortable";
import { cn, formatNumber, formatQuantity, ParseDate } from "@/lib/utils";
import type { QueryWarehouseStockDTO, ResponseWarehouseStockItemDTO } from "@erp/shared/warehouse/stock/stock.schema";

type SortKey = QueryWarehouseStockDTO["sortBy"];

function qtyColumn(props: {
    format: (value: number) => string;
    id: string;
    label: string;
    sortKey: SortKey;
    sortBy: SortKey;
    sortOrder: QueryWarehouseStockDTO["sortOrder"];
    onSort: (key: string) => void;
    read: (row: ResponseWarehouseStockItemDTO) => number | null;
    strong?: boolean;
}): ColumnDef<ResponseWarehouseStockItemDTO> {
    return {
        id: props.id,
        meta: { label: props.label },
        header: () => (
            <div className="flex justify-end">
                <SortableHeader
                    label={props.label}
                    sortKey={props.sortKey}
                    activeSortBy={props.sortBy}
                    activeSortOrder={props.sortOrder}
                    onSort={props.onSort}
                />
            </div>
        ),
        cell: ({ row }) => {
            const value = props.read(row.original) ?? 0;
            return (
                <div
                    className={cn(
                        "text-right font-mono tabular-nums text-sm",
                        props.strong ? "font-semibold" : "font-medium",
                        value <= 0 && "text-muted-foreground font-normal",
                    )}
                >
                    {props.format(value)}
                </div>
            );
        },
    };
}

// DS-G02: the code is the first column and bold. DS-T02: numbers align right.
// HOLD exists only for RM (`showHold`): FG rows never use it.
export function getWarehouseStockColumns(props: {
    showHold: boolean;
    sortBy: SortKey;
    sortOrder: QueryWarehouseStockDTO["sortOrder"];
    onSort: (key: string) => void;
}): ColumnDef<ResponseWarehouseStockItemDTO>[] {
    // FG quantities are whole pieces; RM quantities keep up to two decimals (FD08).
    const format = props.showHold ? (value: number) => formatQuantity(value) : (value: number) => formatNumber(value);
    const sort = { format, sortBy: props.sortBy, sortOrder: props.sortOrder, onSort: props.onSort };
    const columns: ColumnDef<ResponseWarehouseStockItemDTO>[] = [
        {
            id: "code",
            meta: { label: "KODE" },
            header: () => (
                <SortableHeader
                    label="KODE"
                    sortKey="code"
                    activeSortBy={props.sortBy}
                    activeSortOrder={props.sortOrder}
                    onSort={props.onSort}
                />
            ),
            cell: ({ row }) => <span className="font-mono text-xs font-bold text-foreground">{row.original.code}</span>,
        },
        {
            id: "name",
            meta: { label: "NAMA" },
            header: () => (
                <SortableHeader
                    label="NAMA"
                    sortKey="name"
                    activeSortBy={props.sortBy}
                    activeSortOrder={props.sortOrder}
                    onSort={props.onSort}
                />
            ),
            cell: ({ row }) => <span className="text-sm text-foreground">{row.original.name}</span>,
        },
        qtyColumn({ id: "good_qty", label: "GOOD", sortKey: "good_qty", read: (r) => r.good_qty, ...sort }),
    ];
    if (props.showHold) {
        columns.push(qtyColumn({ id: "hold_qty", label: "HOLD", sortKey: "hold_qty", read: (r) => r.hold_qty, ...sort }));
    }
    columns.push(
        qtyColumn({ id: "reject_qty", label: "REJECT", sortKey: "reject_qty", read: (r) => r.reject_qty, ...sort }),
        qtyColumn({ id: "total_qty", label: "TOTAL", sortKey: "total_qty", read: (r) => r.total_qty, strong: true, ...sort }),
        {
            id: "updated_at",
            meta: { label: "UPDATE TERAKHIR" },
            header: () => (
                <SortableHeader
                    label="UPDATE TERAKHIR"
                    sortKey="updated_at"
                    activeSortBy={props.sortBy}
                    activeSortOrder={props.sortOrder}
                    onSort={props.onSort}
                />
            ),
            cell: ({ row }) => <span className="text-xs text-muted-foreground">{ParseDate(row.original.updated_at)}</span>,
        },
    );
    return columns;
}
