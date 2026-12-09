import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { Pencil, Trash2, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ParseDate, cn } from "@/lib/utils";
import { OUTLET_TYPE_LABELS, OUTLET_TYPE_STYLES } from "@/features/outlet/outlet.schema";
import type { ResponseOutletDTO } from "@erp/shared/outlet/outlet.schema";

interface Props {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
    onEdit?: (outlet: ResponseOutletDTO) => void;
    onDelete?: (slug: string) => void;
    onRestore?: (slug: string) => void;
    isTrashMode?: boolean;
    canWrite?: boolean;
    canDelete?: boolean;
    canRestore?: boolean;
}



export const OutletColumns = ({
    sortBy,
    sortOrder,
    onSort,
    onEdit,
    onDelete,
    onRestore,
    isTrashMode,
    canWrite,
    canDelete,
    canRestore,
}: Props): ColumnDef<ResponseOutletDTO>[] => [
    {
        id: "code",
        accessorKey: "code",
        meta: { label: "KODE" },
        header: () => (
            <SortableHeader
                label="KODE"
                sortKey="code"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <Link
                to="/outlet/$slug"
                params={{ slug: row.original.slug }}
                className="font-mono text-[10px] font-bold text-primary bg-primary/5 px-1.5 py-0.5 rounded-sm border border-primary/20 hover:underline inline-block"
            >
                {row.original.code}
            </Link>
        ),
    },
    {
        id: "name",
        accessorKey: "name",
        enableHiding: false,
        meta: { label: "NAMA OUTLET" },
        header: () => (
            <SortableHeader
                label="NAMA OUTLET"
                sortKey="name"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <div className="flex flex-col">
                <Link
                    to="/outlet/$slug"
                    params={{ slug: row.original.slug }}
                    className="text-sm font-bold text-foreground leading-tight hover:underline"
                >
                    {row.original.name}
                </Link>
                <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-tight">
                    {row.original.slug}
                </span>
            </div>
        ),
    },
    {
        id: "type",
        accessorKey: "type",
        meta: { label: "TIPE" },
        header: () => (
            <SortableHeader
                label="TIPE"
                sortKey="type"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <span
                className={cn(
                    "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase border",
                    OUTLET_TYPE_STYLES[row.original.type] ?? "bg-muted text-foreground border-border",
                )}
            >
                {OUTLET_TYPE_LABELS[row.original.type]}
            </span>
        ),
    },
    {
        id: "supplies",
        // Supply route, already sorted asc by priority server-side.
        meta: { label: "PEMASOK (FG)" },
        header: () => <span className="text-[9px] font-black uppercase">PEMASOK (FG)</span>,
        cell: ({ row }) => {
            const supplies = row.original.supplies;
            if (supplies.length === 0) {
                return <span className="text-[10px] text-muted-foreground/50">—</span>;
            }
            const [primary, ...rest] = supplies;
            return (
                <Tooltip>
                    <TooltipTrigger asChild>
                        <div className="flex items-center gap-1 cursor-help max-w-[200px]">
                            <span className="text-[9px] font-black text-success bg-success/10 border border-success/25 rounded-sm px-1">
                                1
                            </span>
                            <span className="text-xs font-medium text-foreground truncate">
                                {primary.name}
                            </span>
                            {rest.length > 0 && (
                                <span className="text-[10px] font-bold text-muted-foreground whitespace-nowrap">
                                    +{rest.length}
                                </span>
                            )}
                        </div>
                    </TooltipTrigger>
                    <TooltipContent variant="light" side="top" className="w-64 overflow-hidden p-0">
                        <div className="border-b border-border bg-muted/70 px-3 py-2">
                            <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Prioritas Pemasok</p>
                            <p className="mt-0.5 text-xs font-bold text-foreground">{supplies.length} gudang</p>
                        </div>
                        <div className="space-y-1 px-3 py-2.5">
                            {supplies.map((s) => (
                                <div key={s.warehouse_slug} className="flex items-center gap-2">
                                    <span className="flex size-5 shrink-0 items-center justify-center rounded-sm border border-border bg-muted text-[9px] font-black tabular-nums text-muted-foreground">
                                        {s.priority}
                                    </span>
                                    <span className="text-xs text-foreground">{s.name}</span>
                                </div>
                            ))}
                        </div>
                    </TooltipContent>
                </Tooltip>
            );
        },
    },
    {
        id: "phone",
        accessorKey: "phone",
        meta: { label: "TELEPON" },
        header: () => <span className="text-[9px] font-black uppercase">TELEPON</span>,
        cell: ({ row }) => (
            <span className="font-mono text-[10px] text-muted-foreground">
                {row.original.phone ?? "—"}
            </span>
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
            <Tooltip>
                <TooltipTrigger asChild>
                    <span className="text-[10px] text-muted-foreground font-medium whitespace-nowrap uppercase cursor-help">
                        {ParseDate(row.original.updated_at)}
                    </span>
                </TooltipTrigger>
                <TooltipContent variant="light" side="top" className="w-56 overflow-hidden p-0">
                    <div className="border-b border-border bg-muted/70 px-3 py-2">
                        <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Diperbarui</p>
                        <p className="mt-0.5 text-xs font-bold text-foreground">{ParseDate(row.original.updated_at)}</p>
                    </div>
                    <div className="px-3 py-2">
                        <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Diubah oleh</p>
                        <p className="mt-0.5 font-mono text-xs font-bold text-foreground">{row.original.updated_by ?? "—"}</p>
                    </div>
                </TooltipContent>
            </Tooltip>
        ),
    },
    {
        id: "actions",
        meta: { label: "AKSI" },
        header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
        cell: ({ row }) => {
            if (isTrashMode) {
                if (!canRestore) return <span className="text-[10px] text-muted-foreground/50">—</span>;
                return (
                    <ConfirmDialog
                        trigger={
                            <Button
                                variant="outline"
                                size="sm"
                                className="h-7 text-[10px] py-0 px-2 font-black uppercase bg-success/10 text-success hover:bg-success/10 border-success/25 transition-all"
                            >
                                <History className="h-3.5 w-3.5 mr-1" /> Pulihkan
                            </Button>
                        }
                        title="Pulihkan Outlet"
                        description={`Pulihkan outlet "${row.original.name}" dari trash kembali ke daftar aktif?`}
                        confirmLabel="Ya, Pulihkan"
                        onConfirm={() => onRestore?.(row.original.slug)}
                    />
                );
            }

            return (
                <div className="flex items-center gap-1">
                    {canWrite && (
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-[10px] py-0 px-2 font-black uppercase text-info hover:bg-info/10 border-info/25 transition-all"
                            onClick={() => onEdit?.(row.original)}
                        >
                            <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                        </Button>
                    )}
                    {canDelete && (
                        <ConfirmDialog
                            trigger={
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-[10px] py-0 px-2 font-black uppercase text-destructive hover:bg-destructive/10 border-destructive/30 transition-all"
                                >
                                    <Trash2 className="h-3.5 w-3.5 mr-1" /> Hapus
                                </Button>
                            }
                            title="Hapus Outlet"
                            description={`Pindahkan outlet "${row.original.name}" ke trash? Data masih bisa dipulihkan dari menu Trash.`}
                            confirmLabel="Ya, Hapus"
                            variant="destructive"
                            onConfirm={() => onDelete?.(row.original.slug)}
                        />
                    )}
                </div>
            );
        },
    },
];
