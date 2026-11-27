import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ParseDate, cn } from "@/lib/utils";
import { WAREHOUSE_STOCK_ROLE_LABELS, WAREHOUSE_TYPE_LABELS } from "../../warehouse.constants";
import { WarehouseRowActions, type WarehouseRowActionsProps } from "./row-actions";

interface Props extends Pick<WarehouseRowActionsProps, "isTrashMode" | "onEdit" | "onDelete" | "onRestore" | "isRestoring"> {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
}

const pill = "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold";

const header = (label: string) => <span className="text-[9px] font-black uppercase">{label}</span>;

/** Daftar Gudang columns: the Warehouse name is the identifier, so it comes first and cannot be hidden (DS-G02). */
export const WarehouseColumns = ({ sortBy, sortOrder, onSort, ...actions }: Props): ColumnDef<ResponseWarehouseDTO>[] => [
    {
        id: "name",
        enableHiding: false,
        meta: { label: "GUDANG" },
        header: () => <SortableHeader label="GUDANG" sortKey="name" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />,
        cell: ({ row }) => (
            <div className="flex min-w-0 flex-col">
                <Link to="/warehouse/$slug" params={{ slug: row.original.slug }} className="text-sm font-bold leading-tight text-foreground hover:text-primary hover:underline">
                    {row.original.name}
                </Link>
                <span className="font-mono text-[10px] text-muted-foreground">{row.original.slug}</span>
            </div>
        ),
    },
    {
        id: "type",
        meta: { label: "TIPE" },
        header: () => header("TIPE"),
        cell: ({ row }) => (
            <div className="flex flex-wrap gap-1">
                {row.original.type.map((type) => (
                    <span key={type} className={cn(pill, type === "FINISH_GOODS" ? "border-primary/20 bg-primary/10 text-primary" : "border-info/25 bg-info/10 text-info")}>
                        {WAREHOUSE_TYPE_LABELS[type]}
                    </span>
                ))}
            </div>
        ),
    },
    {
        id: "stock_role",
        meta: { label: "PERAN STOK" },
        header: () => header("PERAN STOK"),
        cell: ({ row }) => (
            <span className={cn(pill, row.original.stock_role === "QC_INCOMING" ? "border-warning/25 bg-warning/10 text-warning" : "border-border bg-muted text-muted-foreground")}>
                {WAREHOUSE_STOCK_ROLE_LABELS[row.original.stock_role] ?? row.original.stock_role}
            </span>
        ),
    },
    {
        id: "address",
        meta: { label: "ALAMAT" },
        header: () => header("ALAMAT"),
        // The user reads the address to tell two Warehouses apart, so it wraps (list-and-table.md → Wrapping).
        cell: ({ row }) => <span className="line-clamp-2 max-w-80 text-xs text-muted-foreground">{row.original.address ?? "—"}</span>,
    },
    {
        id: "created_at",
        meta: { label: "DIBUAT" },
        header: () => <SortableHeader label="DIBUAT" sortKey="created_at" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />,
        cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{ParseDate(row.original.created_at)}</span>,
    },
    {
        id: "updated_at",
        meta: { label: "DIPERBARUI" },
        header: () => <SortableHeader label="DIPERBARUI" sortKey="updated_at" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />,
        cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{ParseDate(row.original.updated_at)}</span>,
    },
    {
        id: "actions",
        enableHiding: false,
        meta: { label: "AKSI" },
        header: () => header("AKSI"),
        cell: ({ row }) => <WarehouseRowActions warehouse={row.original} {...actions} />,
    },
];
