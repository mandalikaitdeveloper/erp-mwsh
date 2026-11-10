import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import type { ResponseIssuanceChannelDTO } from "@erp/shared/inventory/issuance/channel/channel.schema";

interface Props {
    onEdit?: (channel: ResponseIssuanceChannelDTO) => void;
    onDelete?: (id: number) => void;
}

export const ChannelColumns = ({ onEdit, onDelete }: Props): ColumnDef<ResponseIssuanceChannelDTO>[] => [
    {
        id: "code",
        meta: { label: "KODE" },
        header: () => <span className="text-[9px] font-black uppercase">KODE</span>,
        cell: ({ row }) => (
            <span className="font-mono text-[10px] font-bold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-sm border border-border">
                {row.original.code}
            </span>
        ),
    },
    {
        id: "name",
        meta: { label: "NAMA" },
        header: () => <span className="text-[9px] font-black uppercase">NAMA</span>,
        cell: ({ row }) => (
            <span className="text-sm font-bold text-foreground">{row.original.name}</span>
        ),
    },
    {
        id: "is_active",
        meta: { label: "STATUS" },
        header: () => <span className="text-[9px] font-black uppercase">STATUS</span>,
        cell: ({ row }) => (
            <span className={row.original.is_active
                ? "rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-success/10 text-success border-success/25"
                : "rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-muted text-foreground border-border"}>
                {row.original.is_active ? "AKTIF" : "NONAKTIF"}
            </span>
        ),
    },
    {
        id: "actions",
        meta: { label: "AKSI" },
        header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
        cell: ({ row }) => (
            <div className="flex items-center gap-1">
                <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-[10px] py-0 px-2 font-black uppercase text-info hover:bg-info/10 border-info/25"
                    onClick={() => onEdit?.(row.original)}
                >
                    <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                </Button>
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
                    title="Hapus Channel"
                    description={`Hapus channel "${row.original.name}"? Akan ditolak jika masih memiliki data pengeluaran.`}
                    confirmLabel="Ya, Hapus"
                    variant="destructive"
                    onConfirm={() => onDelete?.(row.original.id)}
                />
            </div>
        ),
    },
];
