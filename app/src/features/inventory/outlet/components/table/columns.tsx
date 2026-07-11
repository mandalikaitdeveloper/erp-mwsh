import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Trash2, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ParseDate, cn } from "@/lib/utils";
import { OUTLET_TYPE_LABELS } from "../../outlet.schema";
import type { ResponseOutletDTO } from "../../outlet.schema";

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

const TYPE_STYLES: Record<string, string> = {
    RETAIL: "bg-primary/10 text-primary border-primary/20",
    ONLINE: "bg-blue-50 text-blue-700 border-blue-200",
    POPUP: "bg-violet-50 text-violet-700 border-violet-200",
};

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
            <span className="font-mono text-[10px] font-bold text-primary bg-primary/5 px-1.5 py-0.5 rounded-sm border border-primary/20">
                {row.original.code}
            </span>
        ),
    },
    {
        id: "name",
        accessorKey: "name",
        enableHiding: false,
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
                <span className="text-sm font-bold text-foreground leading-tight">
                    {row.original.name}
                </span>
                <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-tight">
                    {row.original.slug}
                </span>
            </div>
        ),
    },
    {
        id: "type",
        accessorKey: "type",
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
                    TYPE_STYLES[row.original.type] ?? "bg-slate-50 text-slate-700 border-slate-200",
                )}
            >
                {OUTLET_TYPE_LABELS[row.original.type]}
            </span>
        ),
    },
    {
        id: "supplies",
        // Supply route, already sorted asc by priority server-side.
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
                            <span className="text-[9px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-sm px-1">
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
                    <TooltipContent>
                        <div className="text-xs space-y-0.5">
                            <p className="font-bold mb-1">Urutan prioritas pemasok:</p>
                            {supplies.map((s) => (
                                <p key={s.warehouse_slug}>
                                    <span className="font-mono font-bold">{s.priority}.</span> {s.name}
                                </p>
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
        header: () => <span className="text-[9px] font-black uppercase">TELEPON</span>,
        cell: ({ row }) => (
            <span className="font-mono text-[10px] text-muted-foreground">
                {row.original.phone ?? "—"}
            </span>
        ),
    },
    {
        id: "updated_at",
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
                <TooltipContent>
                    <p className="text-xs">
                        Diubah oleh:{" "}
                        <span className="font-mono font-bold">
                            {row.original.updated_by ?? "—"}
                        </span>
                    </p>
                </TooltipContent>
            </Tooltip>
        ),
    },
    {
        id: "actions",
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
                                className="h-7 text-[10px] py-0 px-2 font-black uppercase bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-200 transition-all"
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
                            className="h-7 text-[10px] py-0 px-2 font-black uppercase text-blue-600 hover:bg-blue-50 border-blue-200 transition-all"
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
