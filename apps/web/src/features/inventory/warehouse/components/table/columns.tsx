import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Trash2, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ParseDate, cn } from "@/lib/utils";
import { WAREHOUSE_TYPE_LABELS } from "../../warehouse.schema";
import type { ResponseWarehouseDTO } from "../../warehouse.schema";

interface Props {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
    onEdit?: (warehouse: ResponseWarehouseDTO) => void;
    onDelete?: (slug: string) => void;
    onRestore?: (slug: string) => void;
    isTrashMode?: boolean;
    canWrite?: boolean;
    canDelete?: boolean;
    canRestore?: boolean;
}

export const WarehouseColumns = ({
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
}: Props): ColumnDef<ResponseWarehouseDTO>[] => [
    {
        id: "name",
        accessorKey: "name",
        enableHiding: false,
        header: () => (
            <SortableHeader
                label="NAMA GUDANG"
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
        // Non-sortable: BE orderBy only supports name|created_at|updated_at.
        header: () => <span className="text-[9px] font-black uppercase">TIPE</span>,
        cell: ({ row }) => (
            <div className="flex flex-wrap gap-1">
                {row.original.type.length === 0 ? (
                    <span className="text-[10px] text-muted-foreground/50">—</span>
                ) : (
                    row.original.type.map((t) => (
                        <span
                            key={t}
                            className={cn(
                                "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase border",
                                t === "FINISH_GOODS"
                                    ? "bg-primary/10 text-primary border-primary/20"
                                    : "bg-blue-50 text-blue-700 border-blue-200",
                            )}
                        >
                            {WAREHOUSE_TYPE_LABELS[t]}
                        </span>
                    ))
                )}
            </div>
        ),
    },
    {
        id: "address",
        accessorKey: "address",
        header: () => <span className="text-[9px] font-black uppercase">ALAMAT</span>,
        cell: ({ row }) => (
            <span className="text-xs text-muted-foreground font-medium line-clamp-2 max-w-[220px]">
                {row.original.address ?? "—"}
            </span>
        ),
    },
    {
        id: "coords",
        header: () => <span className="text-[9px] font-black uppercase">KOORDINAT</span>,
        cell: ({ row }) => {
            const { latitude, longitude } = row.original;
            if (latitude == null && longitude == null) {
                return <span className="text-[10px] text-muted-foreground/50">—</span>;
            }
            return (
                <span className="font-mono text-[10px] text-muted-foreground whitespace-nowrap">
                    {latitude ?? "—"}, {longitude ?? "—"}
                </span>
            );
        },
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
                        title="Pulihkan Gudang"
                        description={`Pulihkan gudang "${row.original.name}" dari trash kembali ke daftar aktif?`}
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
                            title="Hapus Gudang"
                            description={`Pindahkan gudang "${row.original.name}" ke trash? Data masih bisa dipulihkan dari menu Trash.`}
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
