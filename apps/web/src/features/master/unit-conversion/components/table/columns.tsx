import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseUnitConversionListItemDTO } from "@erp/shared/master/unit-conversion/unit-conversion.schema";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { PERMISSIONS } from "@/shared/permissions";
import { usePermissions } from "@/features/auth/use.permissions";

function Actions({ row, onOpen, onDelete }: { row: ResponseUnitConversionListItemDTO; onOpen: (id: number) => void; onDelete: (id: number) => void }) {
    const { has } = usePermissions();
    return <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => onOpen(row.id)}>{has(PERMISSIONS.master.unitUpdate) ? "Ubah" : "Lihat"}</Button>
        <Can perm={PERMISSIONS.master.unitDelete}>
            <ConfirmDialog trigger={<Button variant="outline" size="sm">Hapus</Button>} title={`Hapus konversi ${row.name}?`} description="Konversi yang digunakan item tidak dapat dihapus." confirmLabel="Hapus" variant="destructive" onConfirm={() => onDelete(row.id)} />
        </Can>
    </div>;
}

export function conversionColumns(onOpen: (id: number) => void, onDelete: (id: number) => void): ColumnDef<ResponseUnitConversionListItemDTO>[] {
    return [
        { accessorKey: "name", header: "Nama" },
        { id: "base_unit", header: "Satuan dasar", cell: ({ row }) => row.original.base_unit.name },
        { accessorKey: "unit_count", header: "Jumlah satuan" },
        { accessorKey: "item_count", header: "Jumlah item" },
        { id: "updated_at", header: "Diperbarui", cell: ({ row }) => new Date(row.original.updated_at).toLocaleDateString("id-ID") },
        { id: "actions", header: "Aksi", cell: ({ row }) => <Actions row={row.original} onOpen={onOpen} onDelete={onDelete} /> },
    ];
}
