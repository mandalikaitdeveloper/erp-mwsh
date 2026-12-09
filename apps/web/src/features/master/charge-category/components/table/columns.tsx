import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { SortableHeader } from "@/components/ui/table/sortable";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseChargeCategoryDTO } from "@erp/shared/master/charge-category/charge-category.schema";
import { CHARGE_BILLED_BY_LABELS, CHARGE_TREATMENT_LABELS } from "@/features/master/charge-category/charge-category.labels";

interface Props {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
    onEdit: (id: number) => void;
    onDelete: (id: number) => void;
}

const pill = "rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest";

const defaultLabel = (row: ResponseChargeCategoryDTO): string =>
    row.default_charge_type === "PERCENT" ? `Persen ${row.default_percent_value ?? 0}%`
        : row.default_charge_type === "FIXED" ? "Nominal"
        : "—";

export const ChargeCategoryColumns = ({ sortBy, sortOrder, onSort, onEdit, onDelete }: Props): ColumnDef<ResponseChargeCategoryDTO>[] => [
    {
        id: "name",
        meta: { label: "NAMA" },
        header: () => <SortableHeader label="NAMA" sortKey="name" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />,
        cell: ({ row }) => (
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-foreground">{row.original.name}</span>
                {row.original.is_system && <span className={cn(pill, "border-border bg-muted text-muted-foreground")}>Sistem</span>}
            </div>
        ),
    },
    {
        id: "treatment",
        meta: { label: "PERLAKUAN" },
        header: () => <span className="text-[9px] uppercase">PERLAKUAN</span>,
        cell: ({ row }) => <span className="text-sm text-foreground">{CHARGE_TREATMENT_LABELS[row.original.treatment].label}</span>,
    },
    {
        id: "billed_by",
        meta: { label: "DITAGIH OLEH" },
        header: () => <span className="text-[9px] uppercase">DITAGIH OLEH</span>,
        cell: ({ row }) => (
            <span className={cn(pill, row.original.billed_by === "THIRD_PARTY" ? "border-warning/25 bg-warning/10 text-warning" : "border-info/25 bg-info/10 text-info")}>
                {CHARGE_BILLED_BY_LABELS[row.original.billed_by].label}
            </span>
        ),
    },
    {
        id: "default",
        meta: { label: "DEFAULT" },
        header: () => <span className="text-[9px] uppercase">DEFAULT</span>,
        cell: ({ row }) => <span className="text-sm text-muted-foreground tabular-nums">{defaultLabel(row.original)}</span>,
    },
    {
        id: "is_active",
        meta: { label: "STATUS" },
        header: () => <span className="text-[9px] uppercase">STATUS</span>,
        cell: ({ row }) => (
            <span className={cn(pill, row.original.is_active ? "border-success/25 bg-success/10 text-success" : "border-border bg-muted text-muted-foreground")}>
                {row.original.is_active ? "Aktif" : "Nonaktif"}
            </span>
        ),
    },
    {
        id: "actions",
        meta: { label: "AKSI" },
        header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
        cell: ({ row }) => (
            <div className="flex items-center gap-1">
                <Can perm={PERMISSIONS.master.chargeCategoryUpdate}>
                    <Button variant="outline" size="sm" className="h-7 border-info/25 px-2 py-0 text-[10px] font-black uppercase text-info hover:bg-info/10"
                        onClick={() => onEdit(row.original.id)}>
                        <Pencil className="mr-1 size-3.5" /> Edit
                    </Button>
                </Can>
                <Can perm={PERMISSIONS.master.chargeCategoryDelete}>
                    <ConfirmDialog
                        trigger={
                            <Button variant="outline" size="sm" disabled={row.original.is_system}
                                className="h-7 border-destructive/30 px-2 py-0 text-[10px] font-black uppercase text-destructive hover:bg-destructive/10">
                                <Trash2 className="mr-1 size-3.5" /> Hapus
                            </Button>
                        }
                        title="Hapus Jenis Biaya"
                        description={`Hapus jenis biaya "${row.original.name}"? Ditolak jika sudah dipakai PO; gunakan Nonaktifkan bila ingin memensiunkan.`}
                        confirmLabel="Ya, Hapus"
                        variant="destructive"
                        onConfirm={() => onDelete(row.original.id)}
                    />
                </Can>
            </div>
        ),
    },
];
