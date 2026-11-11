import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Trash2, History, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { ParseDate, cn } from "@/lib/utils";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";
import { supplierLinkCurrency } from "../../rm.schema";

interface Props {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
    onEdit?: (slug: string) => void;
    onDelete?: (slug: string) => void;
    onRestore?: (slug: string) => void;
    onHardDelete?: (slug: string) => void;
    onResync?: (slug: string) => void;
    canSync?: boolean;
    syncDisabled?: boolean;
    isTrashMode?: boolean;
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
    canSync,
    syncDisabled,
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
                                            {s.unit_price.toLocaleString("id-ID", { maximumFractionDigits: UNIT_PRICE_DECIMALS })} {supplierLinkCurrency(s)}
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
    {
        id: "actions",
        meta: { label: "AKSI" },
        header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
        cell: ({ row }) => {
            if (isTrashMode) {
                return (
                    <div className="flex items-center justify-center gap-1">
                        <ConfirmDialog
                            trigger={
                                <Button
                                    aria-label={`Pulihkan ${row.original.name}`}
                                    title="Pulihkan"
                                    variant="outline"
                                    size="sm"
                                    className="size-8 shrink-0 p-0 bg-success/10 text-success hover:bg-success/10 border-success/25"
                                >
                                    <History className="size-3.5" />
                                </Button>
                            }
                            title="Pulihkan Raw Material"
                            description={`Pulihkan raw material "${row.original.name}" dari trash kembali ke daftar aktif?`}
                            confirmLabel="Ya, Pulihkan"
                            onConfirm={() => onRestore?.(row.original.slug)}
                        />
                        <ConfirmDialog
                            trigger={
                                <Button
                                    aria-label={`Hapus permanen ${row.original.name}`}
                                    title="Hapus permanen"
                                    variant="outline"
                                    size="sm"
                                    className="size-8 shrink-0 p-0 text-destructive hover:bg-destructive/10 border-destructive/30"
                                >
                                    <Trash2 className="size-3.5" />
                                </Button>
                            }
                            title="Hapus Permanen"
                            description="Hapus permanen RM ini? Tidak bisa dibatalkan."
                            confirmLabel="Ya, Hapus Permanen"
                            variant="destructive"
                            onConfirm={() => onHardDelete?.(row.original.slug)}
                        />
                    </div>
                );
            }
            return (
                <div className="flex items-center justify-center gap-1">
                    {row.original.can_edit !== false && onEdit && <Button
                        aria-label={`Edit ${row.original.name}`}
                        title="Edit"
                        variant="outline"
                        size="sm"
                        className="size-8 shrink-0 p-0 text-info hover:bg-info/10 border-info/25"
                        onClick={() => onEdit?.(row.original.slug)}
                    >
                        <Pencil className="size-3.5" />
                    </Button>}
                    {canSync && onResync && (
                        <ConfirmDialog
                            trigger={
                                <Button
                                    aria-label={`Sync ke Google Sheet ${row.original.name}`}
                                    title="Sync ke Google Sheet"
                                    variant="outline"
                                    size="sm"
                                    disabled={syncDisabled}
                                    className="size-8 shrink-0 p-0 text-warning hover:bg-warning/10 border-warning/25"
                                >
                                    <RefreshCw className="size-3.5" />
                                </Button>
                            }
                            title="Sync ke Google Sheet"
                            description={`Jadwalkan ulang sync ke sheet untuk raw material "${row.original.name}"?`}
                            confirmLabel="Ya, Sync"
                            onConfirm={() => onResync?.(row.original.slug)}
                        />
                    )}
                    <ConfirmDialog
                        trigger={
                            <Button
                                aria-label={`Hapus ${row.original.name}`}
                                title="Hapus"
                                variant="outline"
                                size="sm"
                                className="size-8 shrink-0 p-0 text-destructive hover:bg-destructive/10 border-destructive/30"
                            >
                                <Trash2 className="size-3.5" />
                            </Button>
                        }
                        title="Hapus Raw Material"
                        description={`Pindahkan raw material "${row.original.name}" ke trash? Data masih bisa dipulihkan dari menu Trash.`}
                        confirmLabel="Ya, Hapus"
                        variant="destructive"
                        onConfirm={() => onDelete?.(row.original.slug)}
                    />
                </div>
            );
        },
    },
];
