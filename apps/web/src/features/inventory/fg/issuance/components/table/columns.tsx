import type { ColumnDef } from "@tanstack/react-table";
import { Lock, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ParseDate } from "@/lib/utils";
import type { ResponseFGIssuanceDTO } from "@erp/shared/inventory/fg/issuance/issuance.schema";

interface Props {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
    onEdit?: (row: ResponseFGIssuanceDTO) => void;
    onLock?: (row: ResponseFGIssuanceDTO) => void;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export const IssuanceColumns = ({
    sortBy,
    sortOrder,
    onSort,
    onEdit,
    onLock,
}: Props): ColumnDef<ResponseFGIssuanceDTO>[] => [
    {
        id: "fg_code",
        header: () => (
            <SortableHeader label="KODE" sortKey="fg_code" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
        ),
        cell: ({ row }) => (
            <span className="font-mono text-[10px] font-bold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-sm border border-border">
                {row.original.fg_code}
            </span>
        ),
    },
    {
        id: "fg_name",
        header: () => (
            <SortableHeader label="PRODUK" sortKey="fg_name" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
        ),
        cell: ({ row }) => (
            <div className="flex flex-col">
                <span className="text-sm font-bold text-foreground">{row.original.fg_name}</span>
                {row.original.fg_size !== null && (
                    <span className="text-[9px] text-slate-400">{row.original.fg_size} ml</span>
                )}
            </div>
        ),
    },
    {
        id: "period_qtys",
        header: () => <span className="text-[9px] font-black uppercase">PERIODE (QTY)</span>,
        enableSorting: false,
        cell: ({ row }) => (
            <div className="flex flex-wrap gap-1 max-w-[280px]">
                {row.original.period_qtys.map((p) => (
                    <span
                        key={`${p.year}-${p.month}`}
                        className="text-[9px] font-mono bg-slate-50 border border-slate-200 rounded-sm px-1.5 py-0.5 text-slate-600"
                    >
                        {MONTHS[p.month - 1]}/{String(p.year).slice(2)}: <span className="font-bold text-slate-800">{p.qty}</span>
                    </span>
                ))}
            </div>
        ),
    },
    {
        id: "total_qty",
        header: () => (
            <SortableHeader label="TOTAL" sortKey="total_qty" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
        ),
        cell: ({ row }) => (
            <span className="font-mono font-bold text-sm text-foreground">{row.original.total_qty}</span>
        ),
    },
    {
        id: "locked",
        header: () => <span className="text-[9px] font-black uppercase">KUNCI</span>,
        enableSorting: false,
        cell: ({ row }) =>
            row.original.locked_at ? (
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-amber-50 text-amber-700 border-amber-200">
                    TERKUNCI
                </span>
            ) : (
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-slate-50 text-slate-500 border-slate-200">
                    EDITABLE
                </span>
            ),
    },
    {
        id: "updated_at",
        header: () => (
            <SortableHeader label="DIPERBARUI" sortKey="updated_at" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
        ),
        cell: ({ row }) => (
            <span className="text-[9px] text-slate-400">{ParseDate(row.original.updated_at)}</span>
        ),
    },
    {
        id: "actions",
        header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
        enableSorting: false,
        cell: ({ row }) => (
            <div className="flex items-center gap-1">
                <Can perm={PERMISSIONS.inventory.fgIssuanceWrite}>
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-[10px] py-0 px-2 font-black uppercase text-blue-600 hover:bg-blue-50 border-blue-200"
                        onClick={() => onEdit?.(row.original)}
                    >
                        <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                    </Button>
                </Can>
                <Can perm={PERMISSIONS.inventory.fgIssuanceLock}>
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-[10px] py-0 px-2 font-black uppercase text-amber-600 hover:bg-amber-50 border-amber-200"
                        onClick={() => onLock?.(row.original)}
                    >
                        <Lock className="h-3.5 w-3.5 mr-1" /> Kunci
                    </Button>
                </Can>
            </div>
        ),
    },
];
