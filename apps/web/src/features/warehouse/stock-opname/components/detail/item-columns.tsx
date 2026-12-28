import { createContext, useContext } from "react";
import type { CellContext, ColumnDef } from "@tanstack/react-table";
import { Input } from "@/components/ui/input";
import { SortableHeader } from "@/components/ui/table/sortable";
import { cn, formatNumber, formatQuantity } from "@/lib/utils";
import { ExtremeBadge } from "./extreme-parts";
import type {
    QueryStockOpnameItemDTO,
    ResponseStockOpnameItemDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

export type CountDraftMap = Record<string, { raw: string; entity_type: "FG" | "RM"; itemLine?: boolean; previouslyCounted?: boolean }>;

export interface StockOpnameCountContextValue {
    canEditCount: boolean;
    readOnly?: boolean;
    drafts: CountDraftMap;
    rowErrors: Record<string, string>;
    onCountChange: (row: ResponseStockOpnameItemDTO, raw: string) => void;
}

export const StockOpnameCountContext = createContext<StockOpnameCountContextValue>({
    canEditCount: false,
    drafts: {},
    rowErrors: {},
    onCountChange: () => {},
});

interface ItemColumnOptions {
    isItem: boolean;
    showInitialCount: boolean;
    showEntityType: boolean;
    showResults: boolean;
    sortBy: QueryStockOpnameItemDTO["sortBy"];
    sortOrder: QueryStockOpnameItemDTO["sortOrder"];
    onSort: (key: QueryStockOpnameItemDTO["sortBy"]) => void;
}

function formatItemQty(value: number | null, entityType: "FG" | "RM"): string {
    if (value === null) return "—";
    return entityType === "FG" ? formatNumber(value) : formatQuantity(value, 2);
}

function formatSignedDiff(value: number | null, entityType: "FG" | "RM"): string {
    if (value === null) return "—";
    if (value < 0) {
        return `−${formatItemQty(Math.abs(value), entityType)}`;
    }
    return formatItemQty(value, entityType);
}

const DIFF_PCT_FORMATTER = new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

function formatDiffPct(value: number | null): string {
    if (value === null) return "—";
    const formatted = DIFF_PCT_FORMATTER.format(Math.abs(value));
    return value < 0 ? `−${formatted} %` : `${formatted} %`;
}

function StockOpnameCountCell({ row }: CellContext<ResponseStockOpnameItemDTO, unknown>) {
    const { canEditCount, readOnly, drafts, rowErrors, onCountChange } = useContext(StockOpnameCountContext);
    const item = row.original;
    const draft = drafts[item.id];
    const rowError = rowErrors[item.id];

    if (!canEditCount) {
        return (
            <div className="text-right font-mono text-sm tabular-nums text-foreground">
                {formatItemQty(item.counted_qty, item.entity_type ?? item.item_type ?? "RM")}
            </div>
        );
    }

    const value =
        draft !== undefined
            ? draft.raw
            : item.counted_qty !== null
              ? String(item.counted_qty)
              : "";

    return (
        <div className="flex flex-col items-end gap-1">
            <div className="flex items-center justify-end gap-2">
                {draft !== undefined && (
                    <span className="rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">
                        Belum disimpan
                    </span>
                )}
                <Input
                    disabled={readOnly}
                    aria-label={`Hitungan ${item.sku ?? item.code}`}
                    inputMode="decimal"
                    value={value}
                    onChange={(e) => onCountChange(item, e.target.value)}
                    placeholder="—"
                    aria-invalid={Boolean(rowError)}
                    className={cn(
                        "h-8 w-28 text-right font-mono text-xs tabular-nums bg-card",
                        rowError && "border-destructive",
                    )}
                />
            </div>
            {rowError && (
                <p role="alert" className="text-[11px] font-medium text-destructive">
                    {rowError}
                </p>
            )}
        </div>
    );
}

export function getStockOpnameItemColumns({
    isItem,
    showInitialCount,
    showEntityType,
    showResults,
    sortBy,
    sortOrder,
    onSort,
}: ItemColumnOptions): ColumnDef<ResponseStockOpnameItemDTO>[] {
    const columns: ColumnDef<ResponseStockOpnameItemDTO>[] = [
        {
            accessorKey: isItem ? "sku" : "code",
            enableHiding: false,
            meta: { label: isItem ? "SKU" : "Kode" },
            header: () => (
                <SortableHeader
                    label={isItem ? "SKU" : "Kode"}
                    sortKey={isItem ? "sku" : "code"}
                    activeSortBy={sortBy}
                    activeSortOrder={sortOrder}
                    onSort={(key) => onSort(key as QueryStockOpnameItemDTO["sortBy"])}
                />
            ),
            cell: ({ row }) => (
                <span className="font-mono text-sm font-bold text-foreground">{isItem ? row.original.sku : row.original.code}</span>
            ),
        },
        {
            accessorKey: "name",
            meta: { label: "Nama" },
            header: () => (
                <SortableHeader
                    label="Nama"
                    sortKey="name"
                    activeSortBy={sortBy}
                    activeSortOrder={sortOrder}
                    onSort={(key) => onSort(key as QueryStockOpnameItemDTO["sortBy"])}
                />
            ),
            cell: ({ row }) => (
                <span className="text-sm font-medium text-foreground">{row.original.name}</span>
            ),
        },
    ];

    if (showEntityType) {
        columns.push({
            accessorKey: "entity_type",
            header: isItem ? "Jenis" : "Tipe",
            meta: { label: isItem ? "Jenis" : "Tipe" },
            cell: ({ row }) => (
                <span
                    className={cn(
                        "inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                        (row.original.entity_type ?? row.original.item_type) === "FG"
                            ? "border-primary/20 bg-primary/10 text-primary"
                            : "border-info/25 bg-info/10 text-info",
                    )}
                >
                    {row.original.entity_type ?? row.original.item_type}
                </span>
            ),
        });
    }

    columns.push({
        accessorKey: "counted_qty",
        meta: { label: "Hitungan" },
        header: () => <div className="text-right">Hitungan</div>,
        cell: StockOpnameCountCell,
    });

    if (showResults) {
        columns.push(
            {
                accessorKey: "system_qty",
                meta: { label: "Saldo sistem" },
                header: () => <div className="text-right">Saldo sistem</div>,
                cell: ({ row }) => (
                    <div className="text-right font-mono text-sm tabular-nums text-foreground">
                        {formatItemQty(row.original.system_qty, row.original.entity_type ?? row.original.item_type ?? "RM")}
                    </div>
                ),
            },
            {
                accessorKey: "difference",
                meta: { label: "Selisih" },
                header: () => <div className="text-right">Selisih</div>,
                cell: ({ row }) => {
                    const diff = row.original.difference;
                    return (
                        <div
                            className={cn(
                                "text-right font-mono text-sm font-bold tabular-nums",
                                diff !== null && diff < 0
                                    ? "text-destructive"
                                    : diff !== null && diff > 0
                                      ? "text-info"
                                      : "text-foreground",
                            )}
                        >
                            {formatSignedDiff(diff, row.original.entity_type ?? row.original.item_type ?? "RM")}
                        </div>
                    );
                },
            },
            {
                accessorKey: "difference_pct",
                meta: { label: "Selisih %" },
                header: () => (
                    <div className="flex justify-end">
                        <SortableHeader
                            label="Selisih %"
                            sortKey="difference_pct"
                            activeSortBy={sortBy}
                            activeSortOrder={sortOrder}
                            onSort={(key) => onSort(key as QueryStockOpnameItemDTO["sortBy"])}
                        />
                    </div>
                ),
                cell: ({ row }) => (
                    <div className="text-right font-mono text-xs tabular-nums text-foreground">
                        {formatDiffPct(row.original.difference_pct)}
                    </div>
                ),
            },
            {
                accessorKey: "within_tolerance",
                header: "Toleransi",
                meta: { label: "Toleransi" },
                cell: ({ row }) => {
                    const within = row.original.within_tolerance;
                    if (within === null) return <span className="text-xs text-muted-foreground">—</span>;
                    return (
                        <span
                            className={cn(
                                "inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                                within
                                    ? "border-success/25 bg-success/10 text-success"
                                    : "border-destructive/25 bg-destructive/10 text-destructive",
                            )}
                        >
                            {within ? "Dalam toleransi" : "Di luar toleransi"}
                        </span>
                    );
                },
            },
            {
                id: "is_extreme",
                header: "Ekstrem",
                meta: { label: "Ekstrem" },
                cell: ({ row }) => (row.original.is_extreme ? <ExtremeBadge /> : null),
            },
        );
    }

    if (isItem && showResults && showInitialCount) {
        columns.push({
            accessorKey: "initial_counted_qty",
            meta: { label: "Hitungan awal" },
            header: () => <div className="text-right">Hitungan awal</div>,
            cell: ({ row }) => (
                <div className="text-right tabular-nums">
                    {formatItemQty(
                        row.original.initial_counted_qty !== row.original.counted_qty ? row.original.initial_counted_qty ?? null : null,
                        row.original.item_type ?? "RM",
                    )}
                </div>
            ),
        });
    }
    return columns;
}
