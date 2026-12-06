import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseItemStockSalesImportLineDTO, ResponseItemStockSalesImportListItemDTO } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { StatusPill } from "@/components/ui/status-pill";
import { formatNumber, formatQuantity, formatWib } from "@/lib/utils";
import { OUTLET_SALES_KIND_LABEL, OUTLET_SALES_STATUS_CLASSES, OUTLET_SALES_STATUS_LABEL } from "../outlet-sales.labels";
import { formatSalesDate } from "../outlet-sales-view";

const NUMBER_CELL = "text-right tabular-nums";
const rightAlignedHeader = (label: string) => () => <div className="text-right">{label}</div>;

/**
 * The tab Impor Penjualan (ui.md S7g): No. Impor, Tanggal Penjualan, Outlet (count), Baris, Total Penjualan, Total Retur Pelanggan,
 * Status, Diimpor oleh, Waktu Posting. The import number leads and links to the import page (DS-G02); the count columns align right (DS-G03).
 */
export function getOutletSalesImportColumns(): ColumnDef<ResponseItemStockSalesImportListItemDTO>[] {
    return [
        {
            id: "document_number",
            meta: { label: "No. Impor" },
            enableHiding: false,
            header: "No. Impor",
            cell: ({ row }) => (
                <Link to="/outlet/item-stock/sales-import/$slug" params={{ slug: row.original.slug }} className="font-mono text-xs font-bold text-primary hover:underline">
                    {row.original.document_number}
                </Link>
            ),
        },
        { id: "sales_date", meta: { label: "Tanggal Penjualan" }, header: "Tanggal Penjualan", cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{formatSalesDate(row.original.sales_date)}</span> },
        { id: "outlet_count", meta: { label: "Outlet", getCellClassName: () => NUMBER_CELL }, header: rightAlignedHeader("Outlet"), cell: ({ row }) => formatNumber(row.original.outlet_count) },
        { id: "line_count", meta: { label: "Baris", getCellClassName: () => NUMBER_CELL }, header: rightAlignedHeader("Baris"), cell: ({ row }) => formatNumber(row.original.line_count) },
        { id: "sales_qty", meta: { label: "Total Penjualan", getCellClassName: () => NUMBER_CELL }, header: rightAlignedHeader("Total Penjualan"), cell: ({ row }) => formatNumber(row.original.sales_qty) },
        { id: "customer_return_qty", meta: { label: "Total Retur Pelanggan", getCellClassName: () => NUMBER_CELL }, header: rightAlignedHeader("Total Retur Pelanggan"), cell: ({ row }) => formatNumber(row.original.customer_return_qty) },
        {
            id: "status",
            meta: { label: "Status" },
            header: "Status",
            cell: ({ row }) => <StatusPill className={OUTLET_SALES_STATUS_CLASSES[row.original.status]}>{OUTLET_SALES_STATUS_LABEL[row.original.status]}</StatusPill>,
        },
        { id: "created_by", meta: { label: "Diimpor oleh" }, header: "Diimpor oleh", cell: ({ row }) => <span className="text-muted-foreground">{row.original.created_by}</span> },
        { id: "posted_at", meta: { label: "Waktu Posting" }, header: "Waktu Posting", cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{formatWib(row.original.posted_at)}</span> },
    ];
}

/** The section "Baris" of the import page: Outlet, SKU, Nama, QTY (the file value), Jenis. The server orders the rows (FU06). */
export function getOutletSalesLineColumns(): ColumnDef<ResponseItemStockSalesImportLineDTO>[] {
    return [
        { id: "outlet", meta: { label: "Outlet" }, enableHiding: false, header: "Outlet", cell: ({ row }) => <span className="font-mono text-xs font-bold">{row.original.outlet.code}</span> },
        { id: "sku", meta: { label: "SKU" }, header: "SKU", cell: ({ row }) => <span className="font-mono text-xs">{row.original.item.sku}</span> },
        { id: "name", meta: { label: "Nama" }, header: "Nama", cell: ({ row }) => row.original.item.name },
        { id: "qty", meta: { label: "QTY", getCellClassName: () => NUMBER_CELL }, header: rightAlignedHeader("QTY"), cell: ({ row }) => formatQuantity(row.original.qty, 0) },
        { id: "kind", meta: { label: "Jenis" }, header: "Jenis", cell: ({ row }) => OUTLET_SALES_KIND_LABEL[row.original.kind] },
    ];
}
