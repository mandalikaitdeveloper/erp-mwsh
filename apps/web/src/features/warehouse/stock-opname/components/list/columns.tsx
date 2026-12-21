import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { StatusPill } from "@/components/ui/status-pill";
import { SortableHeader } from "@/components/ui/table/sortable";
import { cn, formatQuantity, formatWib } from "@/lib/utils";
import type {
    QueryStockOpnameDTO,
    ResponseStockOpnameListItemDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { STOCK_OPNAME_STATUS_LABELS, STOCK_OPNAME_STATUS_STYLES } from "@/features/warehouse/stock-opname/stock-opname.labels";
import { formatOpnameDate } from "@/features/warehouse/stock-opname/stock-opname.format";
import { formatYearMonthLabel } from "@/features/warehouse/stock-opname/stock-opname.schema";

interface ColumnOptions {
    sortBy: QueryStockOpnameDTO["sortBy"];
    sortOrder: QueryStockOpnameDTO["sortOrder"];
    onSort: (key: QueryStockOpnameDTO["sortBy"]) => void;
}

export function getStockOpnameListColumns({
    sortBy,
    sortOrder,
    onSort,
}: ColumnOptions): ColumnDef<ResponseStockOpnameListItemDTO>[] {
    return [
        {
            accessorKey: "document_number",
            enableHiding: false,
            meta: { label: "Nomor SO" },
            header: () => (
                <SortableHeader
                    label="Nomor SO"
                    sortKey="document_number"
                    activeSortBy={sortBy}
                    activeSortOrder={sortOrder}
                    onSort={(key) => onSort(key as QueryStockOpnameDTO["sortBy"])}
                />
            ),
            cell: ({ row }) => (
                <div className="flex items-center gap-2">
                    <Link
                        to="/warehouse/stock-opname/$slug"
                        params={{ slug: row.original.slug }}
                        className="font-mono text-sm font-bold text-primary hover:underline"
                    >
                        {row.original.document_number}
                    </Link>
                    {row.original.stock_domain === "LEGACY" && (
                        <StatusPill className="border-border bg-muted text-muted-foreground">Stok lama</StatusPill>
                    )}
                </div>
            ),
        },
        {
            id: "warehouse",
            accessorFn: (row) => row.warehouse.name,
            header: "Gudang",
            meta: { label: "Gudang" },
            cell: ({ row }) => (
                <span className="text-sm font-medium text-foreground">{row.original.warehouse.name}</span>
            ),
        },
        {
            accessorKey: "status",
            meta: { label: "Status" },
            header: () => (
                <SortableHeader
                    label="Status"
                    sortKey="status"
                    activeSortBy={sortBy}
                    activeSortOrder={sortOrder}
                    onSort={(key) => onSort(key as QueryStockOpnameDTO["sortBy"])}
                />
            ),
            cell: ({ row }) => {
                const status = row.original.status;
                return (
                    <span
                        className={cn(
                            "inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                            STOCK_OPNAME_STATUS_STYLES[status],
                        )}
                    >
                        {STOCK_OPNAME_STATUS_LABELS[status]}
                    </span>
                );
            },
        },
        {
            id: "next_steps",
            meta: { label: "Langkah Berikutnya" },
            header: "Langkah Berikutnya",
            cell: ({ row }) => row.original.next_steps?.map((step) => step.label).join(", ") || "–",
        },
        {
            accessorKey: "scheduled_on",
            meta: { label: "Tanggal jadwal" },
            header: () => (
                <SortableHeader
                    label="Tanggal jadwal"
                    sortKey="scheduled_on"
                    activeSortBy={sortBy}
                    activeSortOrder={sortOrder}
                    onSort={(key) => onSort(key as QueryStockOpnameDTO["sortBy"])}
                />
            ),
            cell: ({ row }) => (
                <span className="text-xs font-medium text-foreground tabular-nums">
                    {formatOpnameDate(row.original.scheduled_on)}
                </span>
            ),
        },
        {
            accessorKey: "stock_period",
            meta: { label: "Periode stok" },
            header: () => (
                <SortableHeader
                    label="Periode stok"
                    sortKey="stock_period"
                    activeSortBy={sortBy}
                    activeSortOrder={sortOrder}
                    onSort={(key) => onSort(key as QueryStockOpnameDTO["sortBy"])}
                />
            ),
            cell: ({ row }) => (
                <span className="text-xs font-medium text-foreground capitalize">
                    {row.original.stock_period ? formatYearMonthLabel(row.original.stock_period) : "–"}
                </span>
            ),
        },
        {
            id: "pic",
            accessorFn: (row) => row.pic.name,
            header: "PJ SO",
            meta: { label: "PJ SO" },
            cell: ({ row }) => (
                <span className="text-xs font-medium text-foreground">{row.original.pic.name}</span>
            ),
        },
        {
            accessorKey: "accuracy_pct",
            meta: { label: "Akurasi" },
            header: () => <div className="text-right">Akurasi</div>,
            cell: ({ row }) => {
                const accuracy = row.original.accuracy_pct;
                return (
                    <div
                        className={cn(
                            "text-right font-mono text-xs tabular-nums",
                            accuracy === null ? "text-muted-foreground" : "text-foreground",
                        )}
                    >
                        {accuracy === null ? "–" : `${formatQuantity(accuracy, 2)} %`}
                    </div>
                );
            },
        },
        {
            accessorKey: "updated_at",
            meta: { label: "Diperbarui" },
            header: () => (
                <SortableHeader
                    label="Diperbarui"
                    sortKey="updated_at"
                    activeSortBy={sortBy}
                    activeSortOrder={sortOrder}
                    onSort={(key) => onSort(key as QueryStockOpnameDTO["sortBy"])}
                />
            ),
            cell: ({ row }) => (
                <span className="text-xs text-muted-foreground tabular-nums">
                    {formatWib(row.original.updated_at)}
                </span>
            ),
        },
    ];
}
