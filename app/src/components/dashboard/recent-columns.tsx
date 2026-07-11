import type { ColumnDef } from "@tanstack/react-table";
import { cn, ParseDate, formatQuantity } from "@/lib/utils";

export type RecentMovementType = "IN" | "OUT" | "CORRECTION";

export interface RecentRow {
    /** Stable unique key, e.g. "fg-12" / "rm-7". */
    id: string;
    kind: "FG" | "RM";
    code: string;
    name: string;
    location: string;
    qty: number;
    type: RecentMovementType;
    /** ISO string from API (typed Date); always wrap in `new Date()` before use. */
    date: Date;
}

const TYPE_LABEL: Record<RecentMovementType, string> = {
    IN: "Masuk",
    OUT: "Keluar",
    CORRECTION: "Koreksi",
};

const TYPE_SIGN: Record<RecentMovementType, string> = {
    IN: "+",
    OUT: "−",
    CORRECTION: "±",
};

export const recentColumns: ColumnDef<RecentRow>[] = [
    {
        id: "code",
        accessorKey: "code",
        header: "KODE",
        enableHiding: false,
        cell: ({ row }) => (
            <div className="flex items-center gap-2">
                <span className="font-mono text-[13px] font-bold text-foreground">
                    {row.original.code}
                </span>
                <span
                    className={cn(
                        "rounded border px-1.5 py-0.5 text-[9px] font-black tracking-widest",
                        row.original.kind === "FG"
                            ? "border-info/30 bg-info/10 text-info"
                            : "border-gold/30 bg-gold/10 text-gold",
                    )}
                >
                    {row.original.kind}
                </span>
            </div>
        ),
    },
    {
        id: "name",
        accessorKey: "name",
        header: "PRODUK",
        cell: ({ row }) => (
            <span className="text-sm font-medium text-foreground">{row.original.name}</span>
        ),
    },
    {
        id: "location",
        accessorKey: "location",
        header: "LOKASI",
        cell: ({ row }) => (
            <span className="font-mono text-[12px] text-muted-foreground">
                {row.original.location}
            </span>
        ),
    },
    {
        id: "qty",
        accessorKey: "qty",
        header: () => <span className="block text-right">QTY</span>,
        cell: ({ row }) => {
            const { type, qty } = row.original;
            return (
                <span
                    className={cn(
                        "block text-right font-mono text-sm font-bold tabular-nums",
                        type === "IN" && "text-success",
                        type === "OUT" && "text-destructive",
                        type === "CORRECTION" && "text-warning",
                    )}
                >
                    {TYPE_SIGN[type]}
                    {formatQuantity(Math.abs(qty))}
                </span>
            );
        },
    },
    {
        id: "type",
        accessorKey: "type",
        header: "JENIS",
        cell: ({ row }) => {
            const type = row.original.type;
            return (
                <span
                    className={cn(
                        "rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                        type === "IN" && "border-success/30 bg-success/12 text-success",
                        type === "OUT" && "border-destructive/30 bg-destructive/12 text-destructive",
                        type === "CORRECTION" && "border-warning/30 bg-warning/12 text-warning",
                    )}
                >
                    {TYPE_LABEL[type]}
                </span>
            );
        },
    },
    {
        id: "date",
        accessorKey: "date",
        header: () => <span className="block text-right">TANGGAL</span>,
        cell: ({ row }) => (
            <span className="block text-right text-[13px] text-muted-foreground">
                {ParseDate(row.original.date)}
            </span>
        ),
    },
];
