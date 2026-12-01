import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseUnitConversionListItemDTO } from "@erp/shared/master/unit-conversion/unit-conversion.schema";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { PERMISSIONS } from "@/shared/permissions";
import { formatNumber, formatWib } from "@/lib/utils";
import { usePermissions } from "@/features/auth/use.permissions";

type ActionsProps = { row: ResponseUnitConversionListItemDTO; onOpen: (id: number) => void; onDelete: (id: number) => void };
function Actions({ row, onOpen, onDelete }: ActionsProps) {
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
        { accessorKey: "name", header: "Nama", enableHiding: false, cell: ({ row }) => <span className="font-bold">{row.original.name}</span> },
        { id: "base_unit", header: "Satuan dasar", cell: ({ row }) => row.original.base_unit.name },
        { accessorKey: "unit_count", header: () => <div className="text-right">Jumlah satuan</div>, meta: { label: "Jumlah satuan" }, cell: ({ row }) => <div className="text-right tabular-nums">{formatNumber(row.original.unit_count)}</div> },
        { accessorKey: "item_count", header: () => <div className="text-right">Jumlah item</div>, meta: { label: "Jumlah item" }, cell: ({ row }) => <div className="text-right tabular-nums"><span className="tabular-nums">{formatNumber(row.original.item_count)}</span></div> },
        { id: "updated_at", header: "Diperbarui", cell: ({ row }) => formatWib(row.original.updated_at) },
        { id: "actions", header: "Aksi", cell: ({ row }) => <Actions row={row.original} onOpen={onOpen} onDelete={onDelete} /> },
    ];
}
