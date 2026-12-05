import { useRef, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SortableHeader } from "@/components/ui/table/sortable";
import { formatQuantity } from "@/lib/utils";
import type {
    ResponseItemStockItemDTO,
    ResponseItemStockSummaryItemDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import type { ItemStockType } from "../stock.service";
import type { ItemStockSearch } from "../stock-state";

type Sort = Pick<ItemStockSearch, "sortBy" | "sortOrder">;
type LocationRef = { slug: string; name: string };

const SKU_LINK_CLASS = "font-mono text-xs font-bold text-primary hover:underline";

/**
 * The SKU cell: the bold identifier as the typed link to the Kartu Stok route of its type (DS-G02, list-and-table → Row
 * actions and navigation). The item id is the path param: a SKU is not safe in a path. `locationSlug` chooses the Warehouse.
 */
export function ItemStockSkuLink({ type, itemId, sku, locationSlug }: { type: ItemStockType; itemId: string; sku: string; locationSlug?: string }) {
    const search = locationSlug ? { location_slug: locationSlug } : undefined;
    return type === "fg" ? (
        <Link to="/warehouse/item-stock/fg/$itemId/kartu-stok" params={{ itemId }} search={search} className={SKU_LINK_CLASS}>
            {sku}
        </Link>
    ) : (
        <Link to="/warehouse/item-stock/rm/$itemId/kartu-stok" params={{ itemId }} search={search} className={SKU_LINK_CLASS}>
            {sku}
        </Link>
    );
}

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
    /** Opens the panel "Ubah Kondisi". Undefined hides the action. */
    onChangeCondition?: (row: ResponseItemStockItemDTO) => void;
}

const QTY_CELL_CLASS = () => "text-right tabular-nums";

/**
 * The column groups "Gudang Reject" and "Gudang Return" of an FG row: Saldo and Dipesan each (ui.md, S7e; AC142). The Return
 * and reserved fields are optional in the contract, so a missing value shows 0.
 */
export function fgConditionColumnGroups<Row extends {
    reject_qty: number; return_qty?: number; reject_reserved_qty?: number; return_reserved_qty?: number;
}>(fmt: (value: number) => string, header: (label: string) => () => ReactNode): ColumnDef<Row>[] {
    const qty = (id: string, label: string, text: string, read: (row: Row) => number | undefined): ColumnDef<Row> => ({
        id, meta: { label: `${text} ${label}`, getCellClassName: QTY_CELL_CLASS }, header: header(label), cell: ({ row }) => fmt(read(row.original) ?? 0),
    });
    return [
        { id: "reject", header: "Gudang Reject", columns: [
            qty("reject_qty", "Saldo", "Gudang Reject", (row) => row.reject_qty),
            qty("reject_reserved_qty", "Dipesan", "Gudang Reject", (row) => row.reject_reserved_qty),
        ] },
        { id: "return", header: "Gudang Return", columns: [
            qty("return_qty", "Saldo", "Gudang Return", (row) => row.return_qty),
            qty("return_reserved_qty", "Dipesan", "Gudang Return", (row) => row.return_reserved_qty),
        ] },
    ];
}

/** Daftar: SKU, Nama, one column per Warehouse with stock on the page, GOOD, REJECT, Total, and the action (ui.md). */
export function getStockDaftarColumns(props: DaftarColumnsProps): ColumnDef<ResponseItemStockItemDTO>[] {
    const { type, sort, onSort } = props;
    const fmt = (value: number) => stockQtyText(value, type);
    const columns: ColumnDef<ResponseItemStockItemDTO>[] = [
        {
            id: "sku",
            meta: { label: "SKU" },
            // The identifier stays visible: the user cannot hide it (DS-G02).
            enableHiding: false,
            header: sortableHeader("SKU", "sku", sort, onSort),
            cell: ({ row }) => <ItemStockSkuLink type={type} itemId={row.original.item_id} sku={row.original.sku} />,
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
            id: "good",
            header: "Good",
            columns: [
                { id: "good_qty", meta: { label: "Good Saldo", getCellClassName: () => "text-right tabular-nums" }, header: rightAlignedHeader("Saldo"), cell: ({ row }) => fmt(row.original.good_qty) },
                { id: "good_reserved_qty", meta: { label: "Good Dipesan", getCellClassName: () => "text-right tabular-nums" }, header: rightAlignedHeader("Dipesan"), cell: ({ row }) => row.original.good_reserved_qty == null ? "–" : fmt(row.original.good_reserved_qty) },
                { id: "good_available_qty", meta: { label: "Good Tersedia", getCellClassName: () => "text-right tabular-nums" }, header: rightAlignedHeader("Tersedia"), cell: ({ row }) => <div>{row.original.good_available_qty == null ? "–" : fmt(row.original.good_available_qty)}{(row.original.good_shortage_qty ?? 0) > 0 && <div className="text-xs text-destructive">Kurang {fmt(row.original.good_shortage_qty ?? 0)}</div>}</div> },
            ],
        },
        ...(type === "fg" ? fgConditionColumnGroups<ResponseItemStockItemDTO>(fmt, rightAlignedHeader) : [{
            id: "reject_qty",
            meta: { label: "Reject", getCellClassName: () => "text-right tabular-nums" },
            header: rightAlignedHeader("Reject"),
            cell: ({ row }: { row: { original: ResponseItemStockItemDTO } }) => <span className="tabular-nums">{fmt(row.original.reject_qty)}</span>,
        } satisfies ColumnDef<ResponseItemStockItemDTO>]),
        {
            id: "total_qty",
            meta: { label: "Total", getCellClassName: () => "text-right tabular-nums" },
            header: sortableHeader("Total", "total_qty", sort, onSort),
            cell: ({ row }) => <span data-testid="total-qty" className="font-semibold tabular-nums">{fmt(row.original.total_qty)}</span>,
        },
    );
    const onChangeCondition = type === "fg" ? props.onChangeCondition : undefined;
    const onAdjust = props.onAdjust;
    if (onAdjust || onChangeCondition) {
        columns.push({
            id: "actions",
            meta: { label: "Aksi" },
            header: () => <span className="sr-only">Aksi</span>,
            cell: ({ row }) => onAdjust && onChangeCondition ? (
                <StockActionMenu row={row.original} onAdjust={onAdjust} onChangeCondition={onChangeCondition} />
            ) : onAdjust ? (
                <Button type="button" variant="outline" size="sm" onClick={() => onAdjust(row.original)}>{type === "fg" ? "Adjust Stok" : "Adjust"}</Button>
            ) : (
                <Button type="button" variant="outline" size="sm" onClick={() => onChangeCondition?.(row.original)}>Ubah Kondisi</Button>
            ),
        });
    }
    return columns;
}

function StockActionMenu({ row, onAdjust, onChangeCondition }: { row: ResponseItemStockItemDTO; onAdjust: (row: ResponseItemStockItemDTO) => void; onChangeCondition: (row: ResponseItemStockItemDTO) => void }) {
    const action = useRef<"adjust" | "condition" | null>(null);
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="sm">Pilih aksi</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
                if (!action.current) return;
                event.preventDefault();
                const selected = action.current;
                action.current = null;
                if (selected === "adjust") onAdjust(row);
                else onChangeCondition(row);
            }}>
                <DropdownMenuItem onSelect={() => { action.current = "adjust"; }}>Adjust Stok</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => { action.current = "condition"; }}>Ubah Kondisi</DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

interface RingkasanColumnsProps {
    type: ItemStockType;
    sort: Sort;
    onSort: (key: string) => void;
}

/** The number columns of Ringkasan. The ids are the keys of the summary report, so the table order is the report order. */
const RINGKASAN_QTY_COLUMNS = [
    { id: "opening", label: "Saldo Awal", read: (row: ResponseItemStockSummaryItemDTO) => row.opening_qty },
    { id: "in", label: "Masuk", read: (row: ResponseItemStockSummaryItemDTO) => row.in_qty },
    { id: "out", label: "Keluar", read: (row: ResponseItemStockSummaryItemDTO) => row.out_qty },
    { id: "closing", label: "Saldo Akhir", read: (row: ResponseItemStockSummaryItemDTO) => row.closing_qty },
    { id: "available", label: "Tersedia", read: (row: ResponseItemStockSummaryItemDTO) => row.available_qty },
] as const;

/** Ringkasan: SKU, Nama, Saldo Awal, Masuk, Keluar, Saldo Akhir, and Tersedia of the month range (BR7). */
export function getStockRingkasanColumns(props: RingkasanColumnsProps): ColumnDef<ResponseItemStockSummaryItemDTO>[] {
    const { type, sort, onSort } = props;
    const fmt = (value: number) => stockQtyText(value, type);
    const columns: ColumnDef<ResponseItemStockSummaryItemDTO>[] = [
        {
            id: "sku",
            meta: { label: "SKU" },
            // The identifier stays visible: the user cannot hide it (DS-G02).
            enableHiding: false,
            header: sortableHeader("SKU", "sku", sort, onSort),
            cell: ({ row }) => <ItemStockSkuLink type={type} itemId={row.original.item_id} sku={row.original.sku} />,
        },
        {
            id: "name",
            meta: { label: "Nama" },
            header: sortableHeader("Nama", "name", sort, onSort),
            cell: ({ row }) => <span className="text-sm text-foreground">{row.original.name}</span>,
        },
    ];
    for (const column of RINGKASAN_QTY_COLUMNS) {
        columns.push({
            id: column.id,
            meta: { label: column.label, getCellClassName: () => "text-right tabular-nums" },
            header: rightAlignedHeader(column.label),
            // Saldo Akhir is the key number of the row (list-and-table → Columns, "emphasize only the key number").
            cell: ({ row }) => (
                <span data-testid={`ringkasan-${column.id}`} className={column.id === "closing" ? "font-semibold tabular-nums" : "tabular-nums"}>
                    {column.read(row.original) == null ? "–" : fmt(column.read(row.original) ?? 0)}
                </span>
            ),
        });
    }
    return columns;
}
