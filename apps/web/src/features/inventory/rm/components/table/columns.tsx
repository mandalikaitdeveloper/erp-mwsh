import type { ColumnDef } from "@tanstack/react-table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ParseDate, cn } from "@/lib/utils";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";

import { RMRowActions, type RMRowActionsProps } from "./row-actions";

interface Props extends Omit<RMRowActionsProps, "material"> {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
}

export const RMColumns = ({
    sortBy,
    sortOrder,
    onSort,
    onEdit,
    onDelete,
    onRestore,
    onHardDelete,
    onResync,
    isTrashMode,
}: Props): ColumnDef<ResponseRMDTO>[] => [
    {
        id: "barcode",
        meta: { label: "BARCODE" },
        header: () => (
            <SortableHeader
                label="BARCODE"
                sortKey="barcode"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) =>
            row.original.barcode ? (
                <span className="font-mono text-[10px] font-bold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-sm border border-border">
                    {row.original.barcode}
                </span>
            ) : (
                <span className="text-[10px] text-muted-foreground/50">—</span>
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
                                            {s.unit_price.toLocaleString("id-ID", { maximumFractionDigits: UNIT_PRICE_DECIMALS })} {s.supplier_currency}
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
    ...((isTrashMode ? onRestore || onHardDelete : onEdit || onResync || onDelete)
        ? [{
            id: "actions",
            header: "Aksi",
            cell: ({ row }) => (
                <RMRowActions material={row.original} onEdit={onEdit} onDelete={onDelete}
                    onRestore={onRestore} onHardDelete={onHardDelete} onResync={onResync}
                    isTrashMode={isTrashMode} />
            ),
        } satisfies ColumnDef<ResponseRMDTO>]
        : []),
];
