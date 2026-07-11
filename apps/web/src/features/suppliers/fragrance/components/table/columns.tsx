import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Trash2, History, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ParseDate, cn } from "@/lib/utils";
import type { ResponseFragranceDTO } from "../../fragrance.schema";

interface Props {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
    onEdit?: (fragrance: ResponseFragranceDTO) => void;
    onDelete?: (slug: string) => void;
    onRestore?: (slug: string) => void;
    onResync?: (slug: string) => void;
    isTrashMode?: boolean;
    canWrite?: boolean;
    canDelete?: boolean;
    canRestore?: boolean;
    syncDisabled?: boolean;
}

export const FragranceColumns = ({
    sortBy,
    sortOrder,
    onSort,
    onEdit,
    onDelete,
    onRestore,
    onResync,
    isTrashMode,
    canWrite,
    canDelete,
    canRestore,
    syncDisabled,
}: Props): ColumnDef<ResponseFragranceDTO>[] => [
    {
        id: "code",
        accessorKey: "code",
        // Non-sortable: BE orderBy only supports name|country|updated_at|created_at.
        header: () => <span className="text-[9px] font-black uppercase">KODE</span>,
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
                label="NAMA SUPPLIER"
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
        id: "country",
        accessorKey: "country",
        header: () => (
            <SortableHeader
                label="NEGARA"
                sortKey="country"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <span className="text-xs text-muted-foreground font-medium">
                {row.original.country ?? "—"}
            </span>
        ),
    },
    {
        id: "source",
        accessorKey: "source",
        // Non-sortable: BE orderBy only supports name|country|updated_at|created_at.
        header: () => <span className="text-[9px] font-black uppercase">SUMBER</span>,
        cell: ({ row }) => {
            const src = row.original.source;
            return (
                <span
                    className={cn(
                        "text-[10px] font-black uppercase px-2 py-0.5 rounded-full border",
                        src === "IMPORT"
                            ? "bg-blue-50 text-blue-700 border-blue-200"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200",
                    )}
                >
                    {src}
                </span>
            );
        },
    },
    {
        id: "currency",
        accessorKey: "currency",
        header: () => <span className="text-[9px] font-black uppercase">CURRENCY</span>,
        cell: ({ row }) => (
            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-50 text-slate-700 border border-slate-200">
                {row.original.currency}
            </span>
        ),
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
                        title="Pulihkan Supplier Fragrance"
                        description={`Pulihkan supplier "${row.original.name}" dari trash kembali ke daftar aktif?`}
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
                    {canWrite && onResync && (
                        <ConfirmDialog
                            trigger={
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={syncDisabled}
                                    className="h-7 text-[10px] py-0 px-2 font-black uppercase text-amber-700 hover:bg-amber-50 border-amber-200 transition-all"
                                >
                                    <RefreshCw className="h-3.5 w-3.5 mr-1" /> Sync
                                </Button>
                            }
                            title="Sync ke Google Sheet"
                            description={`Jadwalkan ulang sync ke sheet untuk supplier fragrance ${row.original.code}?`}
                            confirmLabel="Ya, Sync"
                            onConfirm={() => onResync?.(row.original.slug)}
                        />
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
                            title="Hapus Supplier Fragrance"
                            description={`Pindahkan supplier "${row.original.name}" ke trash? Data masih bisa dipulihkan dari menu Trash.`}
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
