import type { ColumnDef } from "@tanstack/react-table";
import { stockConditionColumnGroup } from "@/features/inventory/stock-condition/condition-columns";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { SortableHeader } from "@/components/ui/table/sortable";
import { cn } from "@/lib/utils";
import { OUTLET_TYPE_LABELS, OUTLET_TYPE_STYLES } from "@/features/outlet/outlet.schema";
import type { QueryOutletStockDTO, ResponseOutletStockDTO } from "@erp/shared/outlet/stock/stock.schema";
import { formatQty, formatStockDate } from "../format";

export const getOutletStockSummaryColumns = (props: {
    sortBy: QueryOutletStockDTO["sortBy"];
    sortOrder: QueryOutletStockDTO["sortOrder"];
    onSort: (key: string) => void;
    periodMonth: string | undefined;
}): ColumnDef<ResponseOutletStockDTO>[] => [
    {
        id: "code",
        accessorKey: "code",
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
        cell: ({ row }) => (
            <Link
                to="/outlet/$slug"
                params={{ slug: row.original.slug }}
                search={{ period_month: props.periodMonth }}
                className="font-mono text-[10px] font-bold text-primary bg-primary/5 px-1.5 py-0.5 rounded-sm border border-primary/20 hover:underline"
            >
                {row.original.code}
            </Link>
        ),
    },
    {
        id: "name",
        accessorKey: "name",
        meta: { label: "NAMA OUTLET" },
        header: () => (
            <SortableHeader
                label="NAMA OUTLET"
                sortKey="name"
                activeSortBy={props.sortBy}
                activeSortOrder={props.sortOrder}
                onSort={props.onSort}
            />
        ),
        cell: ({ row }) => (
            <span className="text-sm font-bold text-foreground leading-tight">
                {row.original.name}
            </span>
        ),
    },
    {
        id: "type",
        accessorKey: "type",
        meta: { label: "TIPE" },
        header: () => <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">TIPE</span>,
        cell: ({ row }) => (
            <span
                className={cn(
                    "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase border",
                    OUTLET_TYPE_STYLES[row.original.type] ?? "bg-muted text-foreground border-border",
                )}
            >
                {OUTLET_TYPE_LABELS[row.original.type] ?? row.original.type}
            </span>
        ),
    },
    {
        id: "sku_count",
        accessorKey: "sku_count",
        meta: { label: "SKU BERSTOK" },
        header: () => (
            <div className="flex justify-end">
                <SortableHeader
                    label="SKU BERSTOK"
                    sortKey="sku_count"
                    activeSortBy={props.sortBy}
                    activeSortOrder={props.sortOrder}
                    onSort={props.onSort}
                />
            </div>
        ),
        cell: ({ row }) => (
            <div className="text-right font-mono tabular-nums text-sm">
                {formatQty(row.original.sku_count)}
            </div>
        ),
    },
    stockConditionColumnGroup<ResponseOutletStockDTO>({
        good: (row) => row.good_qty,
        reject: (row) => row.reject_qty,
        format: formatQty,
        align: "right",
    }),
    {
        id: "total_qty",
        accessorKey: "total_qty",
        meta: { label: "TOTAL FISIK" },
        header: () => (
            <div className="flex justify-end">
                <SortableHeader
                    label="TOTAL FISIK"
                    sortKey="total_qty"
                    activeSortBy={props.sortBy}
                    activeSortOrder={props.sortOrder}
                    onSort={props.onSort}
                />
            </div>
        ),
        cell: ({ row }) => (
            <div className="text-right font-mono tabular-nums text-sm font-bold">
                {formatQty(row.original.total_qty)}
            </div>
        ),
    },
    {
        id: "last_updated_at",
        accessorKey: "last_updated_at",
        meta: { label: "UPDATE TERAKHIR" },
        header: () => (
            <SortableHeader
                label="UPDATE TERAKHIR"
                sortKey="last_updated_at"
                activeSortBy={props.sortBy}
                activeSortOrder={props.sortOrder}
                onSort={props.onSort}
            />
        ),
        cell: ({ row }) => (
            <span className="text-xs text-muted-foreground">
                {formatStockDate(row.original.last_updated_at)}
            </span>
        ),
    },
    {
        id: "actions",
        meta: { label: "AKSI" },
        header: () => <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">AKSI</span>,
        cell: ({ row }) => (
            <Button asChild variant="ghost" size="xs">
                <Link
                    to="/outlet/$slug"
                    params={{ slug: row.original.slug }}
                    search={{ period_month: props.periodMonth }}
                    className="font-medium text-primary hover:underline"
                >
                    Detail →
                </Link>
            </Button>
        ),
    },
];
