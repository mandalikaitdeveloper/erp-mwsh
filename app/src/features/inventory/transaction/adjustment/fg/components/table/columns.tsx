import type { ColumnDef } from "@tanstack/react-table";
import { MoreHorizontal, Eye, XCircle } from "lucide-react";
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
import type { ResponseAdjustmentListItemDTO, AdjustmentStatusDTO } from "../../adjustment.schema";

const STATUS_STYLE: Record<AdjustmentStatusDTO, string> = {
    DRAFT:     "bg-zinc-100 text-zinc-700",
    PENDING:   "bg-amber-100 text-amber-800",
    APPROVED:  "bg-green-100 text-green-700",
    REJECTED:  "bg-red-100 text-red-700",
    CANCELLED: "bg-slate-100 text-slate-500",
};

const STATUS_LABEL: Record<AdjustmentStatusDTO, string> = {
    DRAFT:     "Draft",
    PENDING:   "Menunggu",
    APPROVED:  "Disetujui",
    REJECTED:  "Ditolak",
    CANCELLED: "Dibatalkan",
};

const fmtQty = (n: number): string => n.toLocaleString("id-ID");

export function AdjustmentStatusBadge({ status }: { status: AdjustmentStatusDTO }) {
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
    onView: (row: ResponseAdjustmentListItemDTO) => void;
    onCancel: (row: ResponseAdjustmentListItemDTO) => void;
};

export function buildAdjustmentColumns(
    actions: ColActions,
): ColumnDef<ResponseAdjustmentListItemDTO>[] {
    return [
        {
            id: "code",
            header: "NO. DOK",
            cell: ({ row }) => (
                <span className="font-mono text-xs font-bold text-foreground">
                    {row.original.code}
                </span>
            ),
        },
        {
            id: "location",
            header: "LOKASI",
            cell: ({ row }) => (
                <div className="text-xs">
                    <p className="font-mono font-bold text-foreground">{row.original.location.code}</p>
                    <p className="text-muted-foreground">{row.original.location.name}</p>
                </div>
            ),
        },
        {
            id: "reason",
            header: "ALASAN",
            cell: ({ row }) => (
                <span className="line-clamp-2 max-w-[16rem] text-xs text-muted-foreground">
                    {row.original.reason}
                </span>
            ),
        },
        {
            id: "items_count",
            header: "ITEM",
            cell: ({ row }) => (
                <span className="font-mono text-xs font-bold text-foreground">
                    {row.original.items_count}
                </span>
            ),
        },
        {
            id: "delta",
            header: "DELTA",
            cell: ({ row }) => {
                const r = row.original;
                return (
                    <div className="text-xs font-mono font-bold">
                        <p className="text-green-600">+{fmtQty(r.total_delta_in)}</p>
                        <p className="text-red-600">-{fmtQty(r.total_delta_out)}</p>
                    </div>
                );
            },
        },
        {
            id: "status",
            header: "STATUS",
            cell: ({ row }) => (
                <div className="flex items-center gap-1.5">
                    <AdjustmentStatusBadge status={row.original.status} />
                    {row.original.revision_count > 0 && (
                        <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase bg-amber-100 text-amber-700">
                            Rev {row.original.revision_count}
                        </span>
                    )}
                </div>
            ),
        },
        {
            id: "created_at",
            header: "DIBUAT",
            cell: ({ row }) => (
                <span className="text-xs text-muted-foreground">
                    {new Date(row.original.created_at).toLocaleDateString("id-ID", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                    })}
                </span>
            ),
        },
        {
            id: "actions",
            header: "",
            size: 48,
            cell: ({ row }) => {
                const r = row.original;
                const canCancel =
                    r.status === "DRAFT" || r.status === "PENDING" || r.status === "REJECTED";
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
                            {canCancel && (
                                <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                        onClick={() => actions.onCancel(r)}
                                        className="text-red-600 focus:text-red-600"
                                    >
                                        <XCircle className="mr-2 h-3.5 w-3.5" />
                                        Batalkan
                                    </DropdownMenuItem>
                                </>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                );
            },
        },
    ];
}
