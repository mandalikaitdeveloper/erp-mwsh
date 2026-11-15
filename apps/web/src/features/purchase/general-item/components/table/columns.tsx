import type { ColumnDef } from "@tanstack/react-table";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { StatusPill } from "@/components/ui/status-pill";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ParseDate, cn } from "@/lib/utils";
import type { ResponseGeneralItemDTO } from "@erp/shared/purchase/general-item/general-item.schema";
import { GENERAL_ITEM_STATUS_LABEL } from "../../general-item.labels";
import { GeneralItemRowActions, type GeneralItemRowActionsProps } from "./row-actions";

const STATUS_CLASS: Record<ResponseGeneralItemDTO["status"], string> = {
    ACTIVE: "bg-success/10 text-success border-success/25",
    DISCONTINUE: "bg-destructive/10 text-destructive border-destructive/25",
};

interface Props extends Omit<GeneralItemRowActionsProps, "item"> {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
    isTrashMode?: boolean;
    /** `inventory:item:delete`. The Trash row offers one direct action (DS-B06). */
    onRestore?: (slug: string) => Promise<unknown>;
    isRestoring?: boolean;
}

export const GeneralItemColumns = ({
    sortBy, sortOrder, onSort, isTrashMode, onRestore, isRestoring, ...actions
}: Props): ColumnDef<ResponseGeneralItemDTO>[] => {
    const sortable = (label: string, key: string) => (
        <SortableHeader label={label} sortKey={key} activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
    );
    const hasActions = isTrashMode ? Boolean(onRestore) : Object.values(actions).some(Boolean);

    return [
        {
            id: "sku",
            meta: { label: "SKU" },
            enableHiding: false,
            header: () => sortable("SKU", "sku"),
            cell: ({ row }) => <span className="font-mono text-xs font-bold text-foreground">{row.original.sku}</span>,
        },
        {
            id: "name",
            meta: { label: "NAMA" },
            header: () => sortable("NAMA", "name"),
            cell: ({ row }) => <span className="text-sm font-medium text-foreground">{row.original.name}</span>,
        },
        {
            id: "unit",
            meta: { label: "SATUAN" },
            header: () => <span className="text-[9px] font-black uppercase">SATUAN</span>,
            cell: ({ row }) => <span className="text-xs text-muted-foreground">{row.original.unit ?? "—"}</span>,
        },
        {
            id: "category",
            meta: { label: "KATEGORI" },
            header: () => <span className="text-[9px] font-black uppercase">KATEGORI</span>,
            cell: ({ row }) => <span className="text-xs text-muted-foreground">{row.original.category?.name ?? "—"}</span>,
        },
        {
            id: "status",
            meta: { label: "STATUS" },
            header: () => <span className="text-[9px] font-black uppercase">STATUS</span>,
            cell: ({ row }) => (
                <StatusPill className={cn(STATUS_CLASS[row.original.status])}>{GENERAL_ITEM_STATUS_LABEL[row.original.status]}</StatusPill>
            ),
        },
        {
            id: "updated_at",
            meta: { label: "DIPERBARUI" },
            header: () => sortable("DIPERBARUI", "updated_at"),
            cell: ({ row }) => <span className="text-xs tabular-nums text-muted-foreground">{ParseDate(row.original.updated_at)}</span>,
        },
        ...(hasActions ? [{
            id: "actions",
            meta: { label: "AKSI" },
            header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
            cell: ({ row }) => {
                const item = row.original;
                if (isTrashMode) {
                    return (
                        <ConfirmDialog
                            trigger={<Button variant="outline" size="xs" disabled={isRestoring}><History aria-hidden="true" /> Pulihkan</Button>}
                            title={`Pulihkan ${item.sku}?`}
                            description={`${item.name} kembali ke daftar Barang Umum.`}
                            confirmLabel="Pulihkan"
                            onConfirm={async () => { await onRestore?.(item.slug); }}
                        />
                    );
                }
                return <GeneralItemRowActions item={item} {...actions} />;
            },
        } satisfies ColumnDef<ResponseGeneralItemDTO>] : []),
    ];
};
