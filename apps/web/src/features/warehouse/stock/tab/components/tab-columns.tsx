import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { SortableHeader } from "@/components/ui/table/sortable";
import { cn, formatNumber, formatQuantity } from "@/lib/utils";
import type { QueryItemStockTabDTO, ResponseItemStockTabItemDTO } from "@erp/shared/warehouse/stock/tab/tab.schema";
import { fgConditionColumnGroups, ItemStockSkuLink } from "@/features/warehouse/stock/stock/components/stock-columns";

type Item = ResponseItemStockTabItemDTO;
type SortKey = QueryItemStockTabDTO["sortBy"];
type SortOrder = QueryItemStockTabDTO["sortOrder"];
type ItemType = NonNullable<QueryItemStockTabDTO["item_type"]>;

interface Props {
    itemType: ItemType;
    /** The slug of this Warehouse: the SKU link opens the Kartu Stok at it (ui.md → Detail Gudang, tab "Stok"). */
    locationSlug: string;
    /** True with the read key of the item type. Without it the SKU is plain text: the user can never open the Kartu Stok. */
    canOpenCard: boolean;
    /** True when a row on the page is held (ui.md, hold_qty when held). */
    showHold: boolean;
    sortBy: SortKey;
    sortOrder: SortOrder;
    onSort: (key: string) => void;
}

interface QtyColumnProps extends Omit<Props, "itemType" | "showHold" | "locationSlug" | "canOpenCard"> {
    id: string;
    label: string;
    sortKey: SortKey;
    format: (value: number) => string;
    read: (row: Item) => number;
    strong?: boolean;
}

function qtyColumn(props: QtyColumnProps): ColumnDef<Item> {
    return {
        id: props.id,
        meta: { label: props.label },
        header: () => (
            <div className="flex justify-end">
                <SortableHeader
                    label={props.label}
                    sortKey={props.sortKey}
                    activeSortBy={props.sortBy}
                    activeSortOrder={props.sortOrder}
                    onSort={props.onSort}
                />
            </div>
        ),
        cell: ({ row }) => {
            const value = props.read(row.original);
            return (
                <div
                    className={cn(
                        "text-right font-mono tabular-nums text-sm",
                        props.strong ? "font-semibold" : "font-medium",
                        value <= 0 && "text-muted-foreground font-normal",
                    )}
                >
                    {props.format(value)}
                </div>
            );
        },
    };
}

// DS-G02: the SKU is the first column and bold. DS-T02: numbers align right.
// RM quantities keep up to two decimals (FD08).
export function getWarehouseItemStockTabColumns(props: Props): ColumnDef<Item>[] {
    const isRm = props.itemType === "RM";
    const format = isRm ? (value: number) => formatQuantity(value) : (value: number) => formatNumber(value);
    const qty = { format, sortBy: props.sortBy, sortOrder: props.sortOrder, onSort: props.onSort };
    const columns: ColumnDef<Item>[] = [
        {
            id: "sku",
            meta: { label: "SKU" },
            // The identifier stays visible: the user cannot hide it (DS-G02).
            enableHiding: false,
            header: () => (
                <SortableHeader
                    label="SKU"
                    sortKey="sku"
                    activeSortBy={props.sortBy}
                    activeSortOrder={props.sortOrder}
                    onSort={props.onSort}
                />
            ),
            cell: ({ row }) =>
                props.canOpenCard ? (
                    <ItemStockSkuLink
                        type={isRm ? "rm" : "fg"}
                        itemId={row.original.item_id}
                        sku={row.original.sku}
                        locationSlug={props.locationSlug}
                    />
                ) : (
                    <span className="font-mono text-xs font-bold text-foreground">{row.original.sku}</span>
                ),
        },
        {
            id: "name",
            meta: { label: "NAMA" },
            header: () => (
                <SortableHeader
                    label="NAMA"
                    sortKey="name"
                    activeSortBy={props.sortBy}
                    activeSortOrder={props.sortOrder}
                    onSort={props.onSort}
                />
            ),
            // The type chip follows the name (ui.md → Stock screens of "Gudang QC": name with chip).
            cell: ({ row }) => (
                <span className="text-sm text-foreground">
                    {row.original.name}
                    <Badge variant="outline" className="ml-1.5 px-1.5 py-0 text-[10px] font-bold text-muted-foreground">
                        {row.original.item_type}
                    </Badge>
                </span>
            ),
        },
        { id: "good", header: "Good", columns: [
            { ...qtyColumn({ ...qty, id: "good_qty", label: "Saldo", sortKey: "good_qty", read: (row) => row.good_qty }), meta: { label: "Good Saldo" } },
            { id: "good_reserved_qty", meta: { label: "Good Dipesan", getCellClassName: () => "text-right tabular-nums" }, header: () => <div className="text-right">Dipesan</div>, cell: ({ row }) => <div className={cn("text-right font-mono tabular-nums text-sm font-medium", row.original.good_reserved_qty != null && row.original.good_reserved_qty <= 0 && "text-muted-foreground font-normal")}>{row.original.good_reserved_qty == null ? "–" : format(row.original.good_reserved_qty)}</div> },
            { id: "good_available_qty", meta: { label: "Good Tersedia", getCellClassName: () => "text-right tabular-nums" }, header: () => <div className="text-right">Tersedia</div>, cell: ({ row }) => <div className={cn("text-right font-mono tabular-nums text-sm font-medium", row.original.good_available_qty != null && row.original.good_available_qty <= 0 && "text-muted-foreground font-normal")}>{row.original.good_available_qty == null ? "–" : format(row.original.good_available_qty)}{(row.original.good_shortage_qty ?? 0) > 0 && <div className="text-xs text-destructive">Kurang {format(row.original.good_shortage_qty ?? 0)}</div>}</div> },
        ] },
    ];
    if (props.showHold) {
        columns.push(qtyColumn({ ...qty, id: "hold_qty", label: "Hold", sortKey: "hold_qty", read: (row) => row.hold_qty }));
    }
    // FG shows the groups "Gudang Reject" and "Gudang Return" of the Daftar (ui.md, S7e); RM keeps its one Reject column.
    columns.push(
        ...(isRm
            ? [qtyColumn({ ...qty, id: "reject_qty", label: "Reject", sortKey: "reject_qty", read: (row) => row.reject_qty })]
            : fgConditionColumnGroups<Item>(format, (label) => () => <div className="text-right">{label}</div>)),
        qtyColumn({ ...qty, id: "total_qty", label: "Total", sortKey: "total_qty", read: (row) => row.total_qty, strong: true }),
    );
    return columns;
}
