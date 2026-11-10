import type { ColumnDef } from "@tanstack/react-table";
import { Lock, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ParseDate } from "@/lib/utils";
import type { ResponseFGIssuanceDTO } from "@erp/shared/inventory/issuance/fg/issuance.schema";

interface PeriodRef {
    year: number;
    month: number;
}

interface Props {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
    onEdit?: (row: ResponseFGIssuanceDTO) => void;
    onLock?: (row: ResponseFGIssuanceDTO) => void;
    periods: PeriodRef[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

const periodCache = new WeakMap<ResponseFGIssuanceDTO, Map<string, number>>();

function getPeriodQtysMap(row: ResponseFGIssuanceDTO): Map<string, number> {
    let map = periodCache.get(row);
    if (!map) {
        map = new Map(row.period_qtys.map((p) => [`${p.year}-${p.month}`, p.qty]));
        periodCache.set(row, map);
    }
    return map;
}

export const IssuanceColumns = ({
    sortBy,
    sortOrder,
    onSort,
    onEdit,
    onLock,
    periods,
}: Props): ColumnDef<ResponseFGIssuanceDTO>[] => {
    const periodCols: ColumnDef<ResponseFGIssuanceDTO>[] = periods.map((p) => ({
        id: `period_${p.year}_${p.month}`,
        size: 70,
        meta: { label: `${MONTHS[p.month - 1]}/${String(p.year).slice(2)}` },
        header: () => (
            <span className="text-[9px] font-black uppercase whitespace-nowrap">
                {MONTHS[p.month - 1]}/{String(p.year).slice(2)}
            </span>
        ),
        enableSorting: false,
        cell: ({ row }) => {
            const map = getPeriodQtysMap(row.original);
            const key = `${p.year}-${p.month}`;
            return (
                <span className="font-mono text-[10px] tabular-nums">
                    {map.has(key) ? map.get(key) : "–"}
                </span>
            );
        },
    }));

    return [
        {
            id: "fg_code",
            meta: { label: "KODE" },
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
            meta: { label: "PRODUK" },
            header: () => (
                <SortableHeader label="PRODUK" sortKey="fg_name" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
            ),
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="text-sm font-bold text-foreground">{row.original.fg_name}</span>
                    {row.original.fg_size !== null && (
                        <span className="text-[9px] text-muted-foreground">{row.original.fg_size} ml</span>
                    )}
                </div>
            ),
        },
        ...periodCols,
        {
            id: "total_qty",
            meta: { label: "TOTAL" },
            header: () => (
                <SortableHeader label="TOTAL" sortKey="total_qty" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
            ),
            cell: ({ row }) => (
                <span className="font-mono font-bold text-sm text-foreground">{row.original.total_qty}</span>
            ),
        },
        {
            id: "locked",
            meta: { label: "KUNCI" },
            header: () => <span className="text-[9px] font-black uppercase">KUNCI</span>,
            enableSorting: false,
            cell: ({ row }) =>
                row.original.locked_at ? (
                    <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-warning/10 text-warning border-warning/25">
                        TERKUNCI
                    </span>
                ) : (
                    <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-muted text-muted-foreground border-border">
                        EDITABLE
                    </span>
                ),
        },
        {
            id: "updated_at",
            meta: { label: "DIPERBARUI" },
            header: () => (
                <SortableHeader label="DIPERBARUI" sortKey="updated_at" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
            ),
            cell: ({ row }) => (
                <span className="text-[9px] text-muted-foreground">{ParseDate(row.original.updated_at)}</span>
            ),
        },
        {
            id: "actions",
            meta: { label: "AKSI" },
            header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
            enableSorting: false,
            cell: ({ row }) => (
                <div className="flex items-center gap-1">
                    <Can perm={PERMISSIONS.inventory.fgIssuanceWrite}>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-[10px] py-0 px-2 font-black uppercase text-info hover:bg-info/10 border-info/25"
                            onClick={() => onEdit?.(row.original)}
                        >
                            <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                        </Button>
                    </Can>
                    <Can perm={PERMISSIONS.inventory.fgIssuanceLock}>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-[10px] py-0 px-2 font-black uppercase text-warning hover:bg-warning/10 border-warning/25"
                            onClick={() => onLock?.(row.original)}
                        >
                            <Lock className="h-3.5 w-3.5 mr-1" /> Kunci
                        </Button>
                    </Can>
                </div>
            ),
        },
    ];
};
