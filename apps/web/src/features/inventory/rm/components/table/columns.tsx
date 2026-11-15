import type { ColumnDef } from "@tanstack/react-table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ParseDate, cn } from "@/lib/utils";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";
import type { ItemStatusEnumDTO } from "@erp/shared";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";
import { StatusPill } from "@/components/ui/status-pill";
import { FG_STATUS_LABEL } from "../../../fg/fg.labels";
import { RoleBadge } from "../../../fg/components/table/role-badge";

import { RMRowActions, type RMRowActionsProps } from "./row-actions";

interface Props extends Omit<RMRowActionsProps, "material"> {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
}

// Same item status as the FG list (IM3): one label map, one colour per status; the text carries the meaning.
const STATUS_CLASS: Record<ItemStatusEnumDTO, string> = {
    ACTIVE: "bg-success/10 text-success border-success/25",
    DISCONTINUE: "bg-destructive/10 text-destructive border-destructive/25",
    NEW_LAUNCHING: "bg-info/10 text-info border-info/25",
};

export const RMColumns = ({
    sortBy,
    sortOrder,
    onSort,
    onEdit,
    onStatus,
    onAddFgRole,
    onRemoveFgRole,
    onDelete,
    onRestore,
    onHardDelete,
    onResync,
    isTrashMode,
}: Props): ColumnDef<ResponseRMDTO>[] => [
    {
        id: "sku",
        enableHiding: false,
        meta: { label: "SKU" },
        header: () => (
            <SortableHeader
                label="SKU"
                sortKey="sku"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <span className="font-mono text-xs font-bold text-foreground">{row.original.sku}</span>
        ),
    },
    {
        id: "name",
        meta: { label: "NAMA" },
        header: () => (
            <SortableHeader
                label="NAMA"
                sortKey="name"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <div className="flex flex-col">
                <span className="text-sm font-bold text-foreground leading-tight">
                    {row.original.name}
                </span>
                <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-tight">
                    {row.original.raw_mat_category?.name ?? "Tanpa kategori"}
                </span>
            </div>
        ),
    },
    {
        id: "unit",
        meta: { label: "UOM" },
        header: () => <span className="text-[9px] font-black uppercase">UOM</span>,
        cell: ({ row }) => (
            <span className="text-[10px] text-muted-foreground font-medium uppercase">
                {row.original.unit ?? "—"}
            </span>
        ),
    },
    {
        id: "is_others",
        meta: { label: "OTHERS" },
        header: () => <span className="text-[9px] font-black uppercase">OTHERS</span>,
        cell: ({ row }) =>
            row.original.is_others ? (
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-success/10 text-success border-success/25">
                    AKTIF
                </span>
            ) : (
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-muted text-muted-foreground border-border">
                    NONAKTIF
                </span>
            ),
    },
    {
        id: "z_value",
        meta: { label: "Z-Value" },
        header: () => <span className="text-[9px] uppercase">Z-Value</span>,
        cell: ({ row }) => (
            <span className="font-mono text-sm tabular-nums">
                {row.original.z_value != null ? row.original.z_value.toFixed(2) : "-"}
            </span>
        ),
    },
    {
        id: "suppliers",
        meta: { label: "SUPPLIERS" },
        header: () => <span className="text-[9px] font-black uppercase">SUPPLIERS</span>,
        cell: ({ row }) => {
            const list = row.original.suppliers ?? [];
            const preferred = list.find((s) => s.is_preferred);
            return (
                <Tooltip>
                    <TooltipTrigger asChild>
                        <span className="text-xs font-medium cursor-help">
                            {list.length === 0
                                ? "—"
                                : preferred
                                  ? `${preferred.supplier_name} (${list.length})`
                                  : `${list.length} supplier`}
                        </span>
                    </TooltipTrigger>
                    {list.length > 0 && (
                        <TooltipContent variant="light" side="top" className="w-64 overflow-hidden p-0">
                            <div className="border-b border-border bg-muted/70 px-3 py-2">
                                <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Supplier</p>
                                <p className="mt-0.5 text-xs font-bold text-foreground">{list.length} supplier</p>
                            </div>
                            <ul className="space-y-1.5 px-3 py-2.5">
                                {list.map((s) => (
                                    <li key={s.supplier_slug} className="flex items-center justify-between gap-2">
                                        <span className={cn("text-xs", s.is_preferred && "font-bold text-foreground")}>
                                            {s.supplier_name}
                                        </span>
                                        <span className="font-mono text-[10px] font-bold tabular-nums text-muted-foreground">
                                            {s.unit_price.toLocaleString("id-ID", { maximumFractionDigits: UNIT_PRICE_DECIMALS })} {s.currency}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </TooltipContent>
                    )}
                </Tooltip>
            );
        },
    },
    {
        id: "roles",
        meta: { label: "Peran" },
        header: () => <span className="text-[9px] font-black uppercase">Peran</span>,
        cell: ({ row }) => <RoleBadge roles={row.original.roles} />,
    },
    {
        id: "status",
        meta: { label: "STATUS" },
        header: () => <span className="text-[9px] font-black uppercase">STATUS</span>,
        cell: ({ row }) => (
            <StatusPill className={STATUS_CLASS[row.original.status]}>{FG_STATUS_LABEL[row.original.status]}</StatusPill>
        ),
    },
    {
        id: "updated_at",
        meta: { label: "DIPERBARUI" },
        header: () => (
            <SortableHeader
                label="DIPERBARUI"
                sortKey="updated_at"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <span className="text-[10px] text-muted-foreground font-medium whitespace-nowrap uppercase">
                {row.original.updated_at ? ParseDate(row.original.updated_at) : "—"}
            </span>
        ),
    },
    ...((isTrashMode ? onRestore || onHardDelete : onEdit || onStatus || onAddFgRole || onRemoveFgRole || onResync || onDelete)
        ? [{
            id: "actions",
            header: "Aksi",
            cell: ({ row }) => (
                <RMRowActions material={row.original} onEdit={onEdit} onStatus={onStatus}
                    onAddFgRole={onAddFgRole} onRemoveFgRole={onRemoveFgRole} onDelete={onDelete}
                    onRestore={onRestore} onHardDelete={onHardDelete} onResync={onResync}
                    isTrashMode={isTrashMode} />
            ),
        } satisfies ColumnDef<ResponseRMDTO>]
        : []),
];
