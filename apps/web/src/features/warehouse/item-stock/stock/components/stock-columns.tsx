import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { SortableHeader } from "@/components/ui/table/sortable";
import { formatQuantity } from "@/lib/utils";
import type {
    ResponseItemStockItemDTO,
    ResponseItemStockSummaryItemDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import type { ItemStockType } from "../stock.service";
import { formatPeriodMonthLabel } from "@/shared/period-month-options";
import type { ItemStockSearch } from "../stock-state";

type Sort = Pick<ItemStockSearch, "sortBy" | "sortOrder">;
type LocationRef = { slug: string; name: string };

/** FG quantities are whole numbers; RM quantities keep two decimals (FD08). */
export function stockQtyText(value: number, type: ItemStockType): string {
    return formatQuantity(value, type === "fg" ? 0 : 2);
}

function sortableHeader(label: string, sortKey: string, sort: Sort, onSort: (key: string) => void) {
    return () => (
        <div className="flex justify-end">
            <SortableHeader label={label} sortKey={sortKey} activeSortBy={sort.sortBy} activeSortOrder={sort.sortOrder} onSort={onSort} />
        </div>
    );
}

function rightAlignedHeader(label: string) {
    return () => <div className="text-right">{label}</div>;
}

function balanceOf(row: ResponseItemStockItemDTO, slug: string): number {
    return row.balances.find((balance) => balance.location_slug === slug)?.total_qty ?? 0;
}

interface DaftarColumnsProps {
    type: ItemStockType;
    locations: readonly LocationRef[];
    sort: Sort;
    onSort: (key: string) => void;
    /** The action of one row. Undefined hides the action column. */
    onAdjust?: (row: ResponseItemStockItemDTO) => void;
}

/** Daftar: SKU, Nama, one column per Warehouse with stock on the page, GOOD, REJECT, Total, and the action (ui.md). */
export function getStockDaftarColumns(props: DaftarColumnsProps): ColumnDef<ResponseItemStockItemDTO>[] {
    const { type, sort, onSort } = props;
    const fmt = (value: number) => stockQtyText(value, type);
    const columns: ColumnDef<ResponseItemStockItemDTO>[] = [
        {
            id: "sku",
            meta: { label: "SKU" },
            header: sortableHeader("SKU", "sku", sort, onSort),
            cell: ({ row }) => <span className="font-mono text-xs font-bold text-foreground">{row.original.sku}</span>,
        },
        {
            id: "name",
            meta: { label: "Nama" },
            header: sortableHeader("Nama", "name", sort, onSort),
            cell: ({ row }) => <span className="text-sm text-foreground">{row.original.name}</span>,
        },
    ];
    for (const location of props.locations) {
        columns.push({
            id: `location-${location.slug}`,
            meta: { label: location.name, getCellClassName: () => "text-right tabular-nums" },
            header: rightAlignedHeader(location.name),
            cell: ({ row }) => (
                <span data-testid={`balance-${location.slug}`} className="tabular-nums">
                    {fmt(balanceOf(row.original, location.slug))}
                </span>
            ),
        });
    }
    columns.push(
        {
            id: "good_qty",
            meta: { label: "GOOD", getCellClassName: () => "text-right tabular-nums" },
            header: rightAlignedHeader("GOOD"),
            cell: ({ row }) => <span className="tabular-nums">{fmt(row.original.good_qty)}</span>,
        },
        {
            id: "reject_qty",
            meta: { label: "REJECT", getCellClassName: () => "text-right tabular-nums" },
            header: rightAlignedHeader("REJECT"),
            cell: ({ row }) => <span className="tabular-nums">{fmt(row.original.reject_qty)}</span>,
        },
        {
            id: "total_qty",
            meta: { label: "Total", getCellClassName: () => "text-right tabular-nums" },
            header: sortableHeader("Total", "total_qty", sort, onSort),
            cell: ({ row }) => {
                const last = row.original.last_balance;
                return (
                    <div className="flex flex-col items-end gap-0.5">
                        <span data-testid="total-qty" className="font-semibold tabular-nums">{fmt(row.original.total_qty)}</span>
                        {last && (
                            <span className="text-xs text-muted-foreground">
                                <span>Belum SO bulan ini</span>
                                {" · "}
                                <span>Saldo terakhir {formatPeriodMonthLabel(last.period_month)}: </span>
                                <span className="tabular-nums">{fmt(last.total_qty)}</span>
                            </span>
                        )}
                    </div>
                );
            },
        },
    );
    if (props.onAdjust) {
        const onAdjust = props.onAdjust;
        // The FG row keeps the wording of AC60; the RM row uses the short wording of ui.md.
        const label = type === "fg" ? "Adjust Stok" : "Adjust";
        columns.push({
            id: "actions",
            meta: { label: "Aksi" },
            header: () => <span className="sr-only">Aksi</span>,
            cell: ({ row }) => (
                <Button type="button" variant="outline" size="sm" onClick={() => onAdjust(row.original)}>{label}</Button>
            ),
        });
    }
    return columns;
}

interface RingkasanColumnsProps {
    type: ItemStockType;
    months: readonly string[];
    sort: Sort;
    onSort: (key: string) => void;
}

/** One value of a month cell: the label and its number, side by side. */
function MonthMetric({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-center justify-end gap-2 whitespace-nowrap text-xs">
            <span className="text-muted-foreground">{label}</span>
            <span className="font-semibold tabular-nums text-foreground">{value}</span>
        </div>
    );
}

/** Ringkasan: SKU, Nama, and per month Fisik, Tersedia, Good, Reject (Hold when held). */
export function getStockRingkasanColumns(props: RingkasanColumnsProps): ColumnDef<ResponseItemStockSummaryItemDTO>[] {
    const { type, sort, onSort } = props;
    const fmt = (value: number) => stockQtyText(value, type);
    const columns: ColumnDef<ResponseItemStockSummaryItemDTO>[] = [
        {
            id: "sku",
            meta: { label: "SKU" },
            header: sortableHeader("SKU", "sku", sort, onSort),
            cell: ({ row }) => <span className="font-mono text-xs font-bold text-foreground">{row.original.sku}</span>,
        },
        {
            id: "name",
            meta: { label: "Nama" },
            header: sortableHeader("Nama", "name", sort, onSort),
            cell: ({ row }) => <span className="text-sm text-foreground">{row.original.name}</span>,
        },
    ];
    for (const period of props.months) {
        columns.push({
            id: `month-${period}`,
            meta: { label: formatPeriodMonthLabel(period) },
            header: rightAlignedHeader(formatPeriodMonthLabel(period)),
            cell: ({ row }) => {
                const month = row.original.months.find((entry) => entry.period_month === period);
                if (!month) return <span className="text-xs text-muted-foreground">0</span>;
                return (
                    <div className="flex flex-col items-end gap-0.5">
                        <MonthMetric label="Fisik" value={fmt(month.total_qty)} />
                        <MonthMetric label="Tersedia" value={fmt(month.available_qty)} />
                        <MonthMetric label="Good" value={fmt(month.good_qty)} />
                        {month.hold_qty > 0 && <MonthMetric label="Hold" value={fmt(month.hold_qty)} />}
                        <MonthMetric label="Reject" value={fmt(month.reject_qty)} />
                    </div>
                );
            },
        });
    }
    return columns;
}
