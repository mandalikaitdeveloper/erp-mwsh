import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { formatWib } from "@/lib/utils";
import type { ResponseItemStockOutletCardMovementDTO } from "@erp/shared/warehouse/stock/outlet/outlet.schema";
import type { ResponseItemStockCardMovementDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import { formatSalesDate } from "@/features/warehouse/stock/outlet-sales/outlet-sales-view";
import { stockQtyText } from "@/features/warehouse/stock/stock/components/stock-columns";
import type { ItemStockCardType } from "../card.service";

// A Warehouse row never has `sales_import`; an outlet row may (S7g, BR96). The field is optional, so both answers fit one row type.
type Movement = ResponseItemStockCardMovementDTO & Pick<ResponseItemStockOutletCardMovementDTO, "sales_import">;

export interface CardColumnOptions {
    /** The Kartu Stok of an outlet adds the column "Referensi" for the movements of a sales import. */
    salesImport?: boolean;
}

// The text of each movement type (FU07). The record is typed with the shared enum, so a new type fails the build here.
const MOVEMENT_LABELS: Record<Movement["movement_type"], string> = { IN: "Masuk", OUT: "Keluar" };

const NUMBER_CELL = "text-right tabular-nums";

/** A zero side of a movement has no value: the cell shows "—" (ux-writing → Empty states). */
function sideText(value: number, type: ItemStockCardType): string {
    return value > 0 ? stockQtyText(value, type) : "—";
}

function rightAlignedHeader(label: string) {
    return () => <div className="text-right">{label}</div>;
}

/** The reference of a movement of a sales import: the import number links to the import page, the sales date is below it (BR96). */
function SalesImportReference({ row }: { row: Movement }) {
    const reference = row.sales_import;
    if (!reference) return <span data-testid="card-reference" className="text-muted-foreground">—</span>;
    return (
        <span data-testid="card-reference" className="flex flex-col gap-0.5">
            <Link to="/outlet/item-stock/sales-import/$slug" params={{ slug: reference.slug }} className="font-mono text-xs font-bold text-primary hover:underline">
                {reference.document_number}
            </Link>
            <span className="whitespace-nowrap text-xs text-muted-foreground">{`Tanggal Penjualan ${formatSalesDate(reference.sales_date)}`}</span>
        </span>
    );
}

/**
 * Kartu Stok columns, oldest movement first (ui.md → Kartu Stok table): Waktu, Jenis, Keterangan, Oleh, Masuk, Keluar,
 * and Saldo. The API orders the rows; no header sorts (FU06). A movement has no identifier of its own, so the posting
 * time leads (DS-G02). Saldo is the key number of the row.
 */
export function getCardColumns(type: ItemStockCardType, options: CardColumnOptions = {}): ColumnDef<Movement>[] {
    const reference: ColumnDef<Movement>[] = options.salesImport
        ? [{ id: "reference", meta: { label: "Referensi" }, header: "Referensi", cell: ({ row }) => <SalesImportReference row={row.original} /> }]
        : [];
    return [
        {
            id: "created_at",
            meta: { label: "Waktu" },
            header: "Waktu",
            cell: ({ row }) => <span className="whitespace-nowrap text-sm tabular-nums text-foreground">{formatWib(row.original.created_at)}</span>,
        },
        {
            id: "movement_type",
            meta: { label: "Jenis" },
            header: "Jenis",
            cell: ({ row }) => <span className="text-sm text-foreground">{MOVEMENT_LABELS[row.original.movement_type]}</span>,
        },
        {
            id: "reason",
            meta: { label: "Keterangan" },
            header: "Keterangan",
            cell: ({ row }) => <span className="text-sm text-foreground">{row.original.reason}</span>,
        },
        ...reference,
        {
            id: "actor",
            meta: { label: "Oleh" },
            header: "Oleh",
            cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.actor}</span>,
        },
        {
            id: "in_qty",
            meta: { label: "Masuk", getCellClassName: () => NUMBER_CELL },
            header: rightAlignedHeader("Masuk"),
            cell: ({ row }) => <span data-testid="card-in" className="tabular-nums">{sideText(row.original.in_qty, type)}</span>,
        },
        {
            id: "out_qty",
            meta: { label: "Keluar", getCellClassName: () => NUMBER_CELL },
            header: rightAlignedHeader("Keluar"),
            cell: ({ row }) => <span data-testid="card-out" className="tabular-nums">{sideText(row.original.out_qty, type)}</span>,
        },
        {
            id: "balance_qty",
            meta: { label: "Saldo", getCellClassName: () => NUMBER_CELL },
            header: rightAlignedHeader("Saldo"),
            cell: ({ row }) => (
                <span data-testid="card-balance" className="font-semibold tabular-nums">{stockQtyText(row.original.balance_qty, type)}</span>
            ),
        },
    ];
}
