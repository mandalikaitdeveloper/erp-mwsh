import type { ColumnDef } from "@tanstack/react-table";
import { MoreHorizontal, Eye, Pencil, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { ResponseFGTransferDTO, FGTransferStatus } from "../../fg-transfer.schema";

const STATUS_STYLE: Record<FGTransferStatus, string> = {
    PENDING:     "bg-zinc-100 text-zinc-700",
    APPROVED:    "bg-blue-100 text-blue-700",
    SHIPMENT:    "bg-indigo-100 text-indigo-700",
    RECEIVED:    "bg-violet-100 text-violet-700",
    FULFILLMENT: "bg-amber-100 text-amber-800",
    COMPLETED:   "bg-green-100 text-green-700",
    PARTIAL:     "bg-yellow-100 text-yellow-700",
    MISSING:     "bg-orange-100 text-orange-700",
    REJECTED:    "bg-red-100 text-red-700",
    CANCELLED:   "bg-slate-100 text-slate-500",
};

const STATUS_LABEL: Record<FGTransferStatus, string> = {
    PENDING:     "Menunggu",
    APPROVED:    "Disetujui",
    SHIPMENT:    "Dikirim",
    RECEIVED:    "Diterima",
    FULFILLMENT: "Pemenuhan",
    COMPLETED:   "Selesai",
    PARTIAL:     "Sebagian",
    MISSING:     "Kurang",
    REJECTED:    "Ditolak",
    CANCELLED:   "Dibatalkan",
};

export function StatusBadge({ status }: { status: FGTransferStatus }) {
    return (
        <span
            className={cn(
                "inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide",
                STATUS_STYLE[status],
            )}
        >
            {STATUS_LABEL[status]}
        </span>
    );
}

type ColActions = {
    onView: (row: ResponseFGTransferDTO) => void;
    onEdit: (row: ResponseFGTransferDTO) => void;
    onApprove: (row: ResponseFGTransferDTO) => void;
    onCancel: (row: ResponseFGTransferDTO) => void;
};

export function buildFGTransferColumns(actions: ColActions): ColumnDef<ResponseFGTransferDTO>[] {
    return [
        {
            id: "doc_number",
            header: "NO. DOK",
            cell: ({ row }) => (
                <span className="font-mono text-xs font-bold text-foreground">
                    {row.original.doc_number}
                </span>
            ),
        },
        {
            id: "source",
            header: "ASAL",
            cell: ({ row }) => (
                <div className="text-xs">
                    <p className="font-mono font-bold text-foreground">{row.original.source.code}</p>
                    <p className="text-muted-foreground">{row.original.source.name}</p>
                </div>
            ),
        },
        {
            id: "dest",
            header: "TUJUAN",
            cell: ({ row }) => (
                <div className="text-xs">
                    <div className="flex items-center gap-1">
                        <p className="font-mono font-bold text-foreground">{row.original.dest.code}</p>
                        {row.original.dest.kind === "OUTLET" && (
                            <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-700">
                                OUTLET
                            </span>
                        )}
                    </div>
                    <p className="text-muted-foreground">{row.original.dest.name}</p>
                </div>
            ),
        },
        {
            id: "items",
            header: "ITEM",
            cell: ({ row }) => {
                const items = row.original.items;
                const totalQty = items.reduce((s, i) => s + i.qty_requested, 0);
                return (
                    <div className="text-xs">
                        <p className="font-bold text-foreground">{items.length} SKU</p>
                        <p className="text-muted-foreground">{totalQty.toLocaleString("id-ID")} pcs</p>
                    </div>
                );
            },
        },
        {
            id: "status",
            header: "STATUS",
            cell: ({ row }) => <StatusBadge status={row.original.status} />,
        },
        {
            id: "created_at",
            header: "DIBUAT",
            cell: ({ row }) => (
                <div className="text-xs text-muted-foreground">
                    <p>{new Date(row.original.created_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}</p>
                    <p className="font-mono">{row.original.created_by}</p>
                </div>
            ),
        },
        {
            id: "actions",
            header: "",
            size: 48,
            cell: ({ row }) => {
                const r = row.original;
                const isPending = r.status === "PENDING";
                const canCancel = r.status === "PENDING" || r.status === "APPROVED";
                return (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7">
                                <MoreHorizontal className="h-3.5 w-3.5" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuLabel className="text-[10px] uppercase text-muted-foreground">
                                Aksi
                            </DropdownMenuLabel>
                            <DropdownMenuItem onClick={() => actions.onView(r)}>
                                <Eye className="mr-2 h-3.5 w-3.5" />
                                Lihat Detail
                            </DropdownMenuItem>
                            {isPending && (
                                <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={() => actions.onEdit(r)}>
                                        <Pencil className="mr-2 h-3.5 w-3.5" />
                                        Edit
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => actions.onApprove(r)}>
                                        <CheckCircle2 className="mr-2 h-3.5 w-3.5 text-green-600" />
                                        Setujui
                                    </DropdownMenuItem>
                                </>
                            )}
                            {canCancel && (
                                <DropdownMenuItem
                                    onClick={() => actions.onCancel(r)}
                                    className="text-red-600 focus:text-red-600"
                                >
                                    <XCircle className="mr-2 h-3.5 w-3.5" />
                                    Batalkan
                                </DropdownMenuItem>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                );
            },
        },
    ];
}
