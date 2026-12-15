import type { ColumnDef, VisibilityState } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ParseDate, cn, formatNumber } from "@/lib/utils";
import { WAREHOUSE_STOCK_ROLE_LABELS, WAREHOUSE_TYPE_LABELS } from "@/features/warehouse/warehouse.constants";
import { WarehouseMainBadge } from "../warehouse-main-badge";
import { WarehouseRowActions, type WarehouseRowActionsProps } from "./row-actions";

interface Props extends Pick<WarehouseRowActionsProps, "isTrashMode" | "onDelete" | "onRestore" | "isRestoring"> {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
    /** BR2: the column Transfer aktif exists only when the rows carry its count (holder of warehouse:transfer:read). */
    showActiveTransfers: boolean;
}

const pill = "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold";

/** BR1: Alamat, Dibuat, and Diperbarui are hidden until the user shows them through "Kolom". */
export const WAREHOUSE_DEFAULT_COLUMN_VISIBILITY: VisibilityState = { address: false, created_at: false, updated_at: false };

const header = (label: string, align: "left" | "right" = "left") => (
    <span className={cn("text-[9px] font-black uppercase", align === "right" && "block text-right")}>{label}</span>
);

// Numbers align right with tabular figures (DS-G03, DS-T02).
const countCell = "block text-right text-sm tabular-nums text-foreground";

const activeTransfersColumn: ColumnDef<ResponseWarehouseDTO> = {
    id: "active_transfers",
    meta: { label: "TRANSFER AKTIF" },
    header: () => header("TRANSFER AKTIF", "right"),
    cell: ({ row }) => <span className={countCell}>{formatNumber(row.original.supply_summary?.active_transfer_count ?? 0)}</span>,
};

/** Daftar Gudang columns: the Warehouse name is the identifier, so it comes first and cannot be hidden (DS-G02). */
export const WarehouseColumns = ({ sortBy, sortOrder, onSort, showActiveTransfers, ...actions }: Props): ColumnDef<ResponseWarehouseDTO>[] => [
    {
        id: "name",
        enableHiding: false,
        meta: { label: "GUDANG" },
        header: () => <SortableHeader label="GUDANG" sortKey="name" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />,
        cell: ({ row }) => (
            <div className="flex min-w-0 flex-col">
                <Link
                    to="/warehouse/$slug"
                    params={{ slug: row.original.slug }}
                    className="inline-flex items-center gap-1 text-sm font-bold leading-tight text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                >
                    {row.original.name}
                    <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <span className="font-mono text-[10px] text-muted-foreground">{row.original.slug}</span>
                {row.original.main_kind != null && (
                    <span className="mt-1 self-start"><WarehouseMainBadge mainKind={row.original.main_kind} /></span>
                )}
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
        id: "supplied_from",
        meta: { label: "DIPASOK DARI" },
        header: () => header("DIPASOK DARI", "right"),
        cell: ({ row }) => <span className={countCell}>{formatNumber(row.original.supply_summary?.supplied_from_count ?? 0)}</span>,
    },
    {
        id: "supplies",
        meta: { label: "MEMASOK" },
        header: () => header("MEMASOK", "right"),
        cell: ({ row }) => {
            const summary = row.original.supply_summary;
            return <span className={countCell}>{`${formatNumber(summary?.supplies_to_count ?? 0)} gudang · ${formatNumber(summary?.outlet_count ?? 0)} outlet`}</span>;
        },
    },
    ...(showActiveTransfers ? [activeTransfersColumn] : []),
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
