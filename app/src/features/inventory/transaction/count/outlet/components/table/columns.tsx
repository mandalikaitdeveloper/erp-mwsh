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
import type { ResponseOutletCountListItemDTO, OutletCountStatusDTO } from "../../outlet-count.schema";

const STATUS_STYLE: Record<OutletCountStatusDTO, string> = {
    DRAFT:        "bg-zinc-100 text-zinc-700",
    COUNTING:     "bg-blue-100 text-blue-700",
    RECONCILING:  "bg-purple-100 text-purple-700",
    REVIEW:       "bg-amber-100 text-amber-800",
    APPROVED:     "bg-green-100 text-green-700",
    CANCELLED:    "bg-slate-100 text-slate-500",
};

const STATUS_LABEL: Record<OutletCountStatusDTO, string> = {
    DRAFT:        "Draft",
    COUNTING:     "Counting",
    RECONCILING:  "Rekonsiliasi",
    REVIEW:       "Review",
    APPROVED:     "Disetujui",
    CANCELLED:    "Dibatalkan",
};

export function OutletCountStatusBadge({ status }: { status: OutletCountStatusDTO }) {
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
    onView: (row: ResponseOutletCountListItemDTO) => void;
    onCancel: (row: ResponseOutletCountListItemDTO) => void;
};

export function buildOutletCountColumns(
    actions: ColActions,
): ColumnDef<ResponseOutletCountListItemDTO>[] {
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
            id: "location",
            header: "OUTLET",
            cell: ({ row }) => (
                <div className="text-xs">
                    <p className="font-mono font-bold text-foreground">{row.original.location.code}</p>
                    <p className="text-muted-foreground">{row.original.location.name}</p>
                </div>
            ),
        },
        {
            id: "pic",
            header: "PIC",
            cell: ({ row }) => {
                const pic = row.original.pic_account;
                return (
                    <span className="text-xs text-muted-foreground">
                        {pic ? pic.name || pic.email : "—"}
                    </span>
                );
            },
        },
        {
            id: "progress",
            header: "PROGRESS",
            cell: ({ row }) => {
                const r = row.original;
                const pct =
                    r.items_count > 0
                        ? Math.round((r.counted_count / r.items_count) * 100)
                        : 0;
                return (
                    <div className="text-xs">
                        <p className="font-bold text-foreground">
                            {r.counted_count}/{r.items_count} FG
                        </p>
                        <p className="text-muted-foreground">{pct}% counted</p>
                    </div>
                );
            },
        },
        {
            id: "variance",
            header: "SELISIH",
            cell: ({ row }) => {
                const v = row.original.variance_total;
                return (
                    <span
                        className={cn(
                            "font-mono text-xs font-bold",
                            v !== 0 ? "text-red-600" : "text-green-600",
                        )}
                    >
                        {v > 0 ? "+" : ""}
                        {v}
                    </span>
                );
            },
        },
        {
            id: "status",
            header: "STATUS",
            cell: ({ row }) => <OutletCountStatusBadge status={row.original.status} />,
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
                    r.status === "DRAFT" ||
                    r.status === "COUNTING" ||
                    r.status === "RECONCILING" ||
                    r.status === "REVIEW";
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
