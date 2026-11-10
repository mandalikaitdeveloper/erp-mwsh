import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { SortableHeader } from "@/components/ui/table/sortable";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseUnitDTO } from "@erp/shared/master/unit/unit.schema";

interface Props {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
    onEdit?: (id: number) => void;
    onDelete?: (id: number) => void;
}

export const UnitColumns = ({
    sortBy,
    sortOrder,
    onSort,
    onEdit,
    onDelete,
}: Props): ColumnDef<ResponseUnitDTO>[] => [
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
            <span className="text-sm font-bold text-foreground">{row.original.name}</span>
        ),
    },
    {
        id: "slug",
        meta: { label: "SLUG" },
        header: () => (
            <SortableHeader
                label="SLUG"
                sortKey="slug"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <span className="font-mono text-[10px] font-bold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-sm border border-border">
                {row.original.slug}
            </span>
        ),
    },
    {
        id: "actions",
        meta: { label: "AKSI" },
        header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
        cell: ({ row }) => (
            <div className="flex items-center gap-1">
                <Can perm={PERMISSIONS.master.unitUpdate}>
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-[10px] py-0 px-2 font-black uppercase text-info hover:bg-info/10 border-info/25"
                        onClick={() => onEdit?.(row.original.id)}
                    >
                        <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                    </Button>
                </Can>
                <Can perm={PERMISSIONS.master.unitDelete}>
                    <ConfirmDialog
                        trigger={
                            <Button
                                variant="outline"
                                size="sm"
                                className="h-7 text-[10px] py-0 px-2 font-black uppercase text-destructive hover:bg-destructive/10 border-destructive/30"
                            >
                                <Trash2 className="h-3.5 w-3.5 mr-1" /> Hapus
                            </Button>
                        }
                        title="Hapus Unit"
                        description={`Hapus unit "${row.original.name}"? Akan ditolak jika masih dipakai RM atau FG.`}
                        confirmLabel="Ya, Hapus"
                        variant="destructive"
                        onConfirm={() => onDelete?.(row.original.id)}
                    />
                </Can>
            </div>
        ),
    },
];
