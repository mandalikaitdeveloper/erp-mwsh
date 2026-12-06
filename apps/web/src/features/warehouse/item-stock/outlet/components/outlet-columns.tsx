import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { formatQuantity } from "@/lib/utils";
import type { ResponseItemStockOutletItemDTO } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";

type Row = ResponseItemStockOutletItemDTO;

const SKU_LINK_CLASS = "font-mono text-xs font-bold text-primary hover:underline";
const QTY_CELL_CLASS = () => "text-right tabular-nums";

// FG quantities are whole numbers (FD08).
const qtyText = (value: number) => formatQuantity(value, 0);
const rightAlignedHeader = (label: string) => () => <div className="text-right">{label}</div>;

export interface OutletDaftarColumnsProps {
    /** Opens the Adjust panel of a row. Undefined hides the action (no write key). */
    onAdjust?: (row: Row) => void;
    /** Opens the panel "Ubah Kondisi" of a row. Undefined hides the action (no return key). */
    onChangeCondition?: (row: Row) => void;
}

/** The SKU cell: the item id is the path param (a SKU is not safe in a path); the outlet slug is the search key of the Kartu Stok. */
function SkuLink({ row }: { row: Row }) {
    return (
        <Link to="/outlet/item-stock/$itemId" params={{ itemId: row.item.id }} search={{ outlet: row.outlet.slug }} className={SKU_LINK_CLASS}>
            {row.item.sku}
        </Link>
    );
}

/**
 * The actions of one row (DS-G04). "Kartu Stok" needs only the read key of the screen, so it is always there. With no other
 * action it is one direct `outline` button; with more it joins the menu "Pilih aksi", last.
 */
function OutletRowActions({ row, onAdjust, onChangeCondition }: { row: Row } & OutletDaftarColumnsProps) {
    const pending = useRef<(() => void) | null>(null);
    if (!onAdjust && !onChangeCondition) {
        return (
            <Button asChild variant="outline" size="sm">
                <Link to="/outlet/item-stock/$itemId" params={{ itemId: row.item.id }} search={{ outlet: row.outlet.slug }}>Kartu Stok</Link>
            </Button>
        );
    }
    // The panel opens after the menu has closed and returned its focus, so the sheet keeps the focus (as the S7a menu).
    const choose = (action: () => void) => () => { pending.current = action; };
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm">Pilih aksi</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
                const action = pending.current;
                if (!action) return;
                event.preventDefault();
                pending.current = null;
                action();
            }}>
                {onAdjust && <DropdownMenuItem onSelect={choose(() => onAdjust(row))}>Adjust Stok</DropdownMenuItem>}
                {onChangeCondition && <DropdownMenuItem onSelect={choose(() => onChangeCondition(row))}>Ubah Kondisi</DropdownMenuItem>}
                <DropdownMenuItem asChild>
                    <Link to="/outlet/item-stock/$itemId" params={{ itemId: row.item.id }} search={{ outlet: row.outlet.slug }}>Kartu Stok</Link>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/**
 * Daftar: Outlet, SKU, Nama, Good, the group "Penyimpanan Return" (Saldo, Dipesan), Total, and the action (ui.md S7f, Tab Daftar).
 * The outlet leads: it names the place of the balance, and one SKU repeats per outlet (DS-G02).
 */
export function getOutletDaftarColumns({ onAdjust, onChangeCondition }: OutletDaftarColumnsProps): ColumnDef<Row>[] {
    const columns: ColumnDef<Row>[] = [
        {
            id: "outlet",
            meta: { label: "Outlet" },
            // The place of the balance stays visible: the user cannot hide it (DS-G02).
            enableHiding: false,
            header: "Outlet",
            cell: ({ row }) => (
                <span className="text-sm text-foreground">
                    <span className="font-mono text-xs font-bold">{row.original.outlet.code}</span> <span>{row.original.outlet.name}</span>
                </span>
            ),
        },
        { id: "sku", meta: { label: "SKU" }, header: "SKU", cell: ({ row }) => <SkuLink row={row.original} /> },
        { id: "name", meta: { label: "Nama" }, header: "Nama", cell: ({ row }) => <span className="text-sm text-foreground">{row.original.item.name}</span> },
        {
            id: "good_qty",
            meta: { label: "Good", getCellClassName: QTY_CELL_CLASS },
            header: rightAlignedHeader("Good"),
            cell: ({ row }) => <span data-testid="good-qty" className="tabular-nums">{qtyText(row.original.good_qty)}</span>,
        },
        {
            id: "return",
            header: "Penyimpanan Return",
            columns: [
                { id: "return_qty", meta: { label: "Penyimpanan Return Saldo", getCellClassName: QTY_CELL_CLASS }, header: rightAlignedHeader("Saldo"), cell: ({ row }) => qtyText(row.original.return_qty) },
                { id: "return_reserved_qty", meta: { label: "Penyimpanan Return Dipesan", getCellClassName: QTY_CELL_CLASS }, header: rightAlignedHeader("Dipesan"), cell: ({ row }) => qtyText(row.original.return_reserved_qty) },
            ],
        },
        {
            id: "total_qty",
            meta: { label: "Total", getCellClassName: QTY_CELL_CLASS },
            header: rightAlignedHeader("Total"),
            cell: ({ row }) => <span data-testid="total-qty" className="font-semibold tabular-nums">{qtyText(row.original.total_qty)}</span>,
        },
        {
            id: "actions",
            meta: { label: "Aksi" },
            header: () => <span className="sr-only">Aksi</span>,
            cell: ({ row }) => <OutletRowActions row={row.original} onAdjust={onAdjust} onChangeCondition={onChangeCondition} />,
        },
    ];
    return columns;
}
