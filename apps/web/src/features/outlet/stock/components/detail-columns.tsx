import type { ColumnDef } from "@tanstack/react-table";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import type { QueryOutletStockDetailDTO, ResponseOutletStockDetailDTO } from "@erp/shared/outlet/stock/stock.schema";
import { formatQty, formatSize, formatStockDate } from "../format";

export type StockDetailItem = ResponseOutletStockDetailDTO["items"][number];

export const getOutletStockDetailColumns = (props: {
    sortBy: QueryOutletStockDetailDTO["sortBy"];
    sortOrder: QueryOutletStockDetailDTO["sortOrder"];
    onSort: (key: string) => void;
    onReject?: (item: StockDetailItem) => void;
}): ColumnDef<StockDetailItem>[] => [
    {
        id: "fg_code",
        accessorKey: "fg_code",
        header: () => (
            <SortableHeader
                label="KODE FG"
                sortKey="code"
                activeSortBy={props.sortBy}
                activeSortOrder={props.sortOrder}
                onSort={props.onSort}
            />
        ),
        cell: ({ row }) => (
            <span className="font-mono text-[10px] font-bold text-primary bg-primary/5 px-1.5 py-0.5 rounded-sm border border-primary/20">
                {row.original.fg_code}
            </span>
        ),
    },
    {
        id: "fg_name",
        accessorKey: "fg_name",
        header: () => (
            <SortableHeader
                label="NAMA FG"
                sortKey="name"
                activeSortBy={props.sortBy}
                activeSortOrder={props.sortOrder}
                onSort={props.onSort}
            />
        ),
        cell: ({ row }) => (
            <span className="text-sm font-bold text-foreground leading-tight">
                {row.original.fg_name}
            </span>
        ),
    },
    {
        id: "category_name",
        accessorKey: "category_name",
        header: () => <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">KATEGORI</span>,
        cell: ({ row }) => (
            <span className="text-xs text-muted-foreground">
                {row.original.category_name ?? "—"}
            </span>
        ),
    },
    {
        id: "size",
        accessorKey: "size",
        header: () => <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">UKURAN</span>,
        cell: ({ row }) => (
            <span className="text-xs text-muted-foreground">
                {formatSize(row.original.size, row.original.unit_name)}
            </span>
        ),
    },
    {
        id: "good_qty",
        accessorKey: "good_qty",
        header: () => <span className="text-[10px] font-bold uppercase tracking-wider text-success">GOOD</span>,
        cell: ({ row }) => (
            <div className="font-mono tabular-nums text-sm font-semibold text-foreground">
                {formatQty(row.original.good_qty ?? 0)}
            </div>
        ),
    },
    {
        id: "reject_qty",
        accessorKey: "reject_qty",
        header: () => <span className="text-[10px] font-bold uppercase tracking-wider text-destructive">REJECT</span>,
        cell: ({ row }) => (
            <div className="font-mono tabular-nums text-sm font-semibold text-foreground">
                {formatQty(row.original.reject_qty ?? 0)}
            </div>
        ),
    },
    {
        id: "available_qty",
        accessorKey: "available_qty",
        header: () => <span className="text-[10px] font-bold uppercase tracking-wider text-primary">TERSEDIA</span>,
        cell: ({ row }) => (
            <div className="font-mono tabular-nums text-sm font-semibold text-foreground">
                {formatQty(row.original.available_qty ?? 0)}
            </div>
        ),
    },
    {
        id: "qty",
        accessorKey: "qty",
        header: () => (
            <div className="flex justify-end">
                <SortableHeader
                    label="TOTAL FISIK"
                    sortKey="qty"
                    activeSortBy={props.sortBy}
                    activeSortOrder={props.sortOrder}
                    onSort={props.onSort}
                />
            </div>
        ),
        cell: ({ row }) => (
            <div
                className={cn(
                    "text-right font-mono tabular-nums text-sm font-semibold",
                    row.original.qty <= 0 && "text-muted-foreground font-normal",
                )}
            >
                {formatQty(row.original.qty)}
            </div>
        ),
    },
    {
        id: "updated_at",
        accessorKey: "updated_at",
        header: () => (
            <SortableHeader
                label="UPDATE TERAKHIR"
                sortKey="updated_at"
                activeSortBy={props.sortBy}
                activeSortOrder={props.sortOrder}
                onSort={props.onSort}
            />
        ),
        cell: ({ row }) => (
            <span className="text-xs text-muted-foreground">
                {formatStockDate(row.original.updated_at)}
            </span>
        ),
    },
    {
        id: "actions",
        header: () => <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">AKSI</span>,
        cell: ({ row }) =>
            props.onReject ? (
                <Can perm={PERMISSIONS.inventory.fgStockReject}>
                    <Button
                        variant="outline"
                        size="xs"
                        className="font-bold text-destructive hover:bg-destructive/10 border-destructive/25"
                        onClick={() => props.onReject?.(row.original)}
                    >
                        Reject
                    </Button>
                </Can>
            ) : null,
    },
];
