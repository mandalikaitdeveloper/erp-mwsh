import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseItemStockSalesImportFailedRowDTO, ResponseItemStockSalesImportPreviewRowDTO } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { formatQuantity } from "@/lib/utils";
import { OUTLET_SALES_KIND_LABEL, OUTLET_SALES_PREVIEW_RESULT_LABEL } from "../outlet-sales.labels";

type PreviewRow = ResponseItemStockSalesImportPreviewRowDTO;
type FailedRow = ResponseItemStockSalesImportFailedRowDTO;

const NUMBER_CELL_CLASS = "text-right tabular-nums";

// A numeric header aligns like its cells (DS-G03). `meta.label` names the column in the column settings (FU09).
const rightHeader = (label: string) => () => <span className="ml-auto text-right">{label}</span>;

const rowNumberColumn = {
    accessorKey: "row_number",
    header: rightHeader("Baris"),
    enableHiding: false,
    meta: { label: "Baris", getCellClassName: () => NUMBER_CELL_CLASS },
} as const;
const outletColumn = { accessorKey: "outlet_code", header: "Outlet", enableHiding: false, meta: { label: "Outlet" } } as const;

/** The preview table of step 2 (ui.md S7g, Elements). A shortage row is an ERROR row that carries the GOOD on hand (BR91). */
export const outletSalesPreviewColumns: ColumnDef<PreviewRow>[] = [
    rowNumberColumn,
    outletColumn,
    { accessorKey: "sku", header: "SKU", enableHiding: false, meta: { label: "SKU" }, cell: ({ row }) => <strong>{row.original.sku}</strong> },
    {
        accessorKey: "qty",
        header: rightHeader("QTY"),
        meta: { label: "QTY", getCellClassName: () => NUMBER_CELL_CLASS },
        cell: ({ row }) => (row.original.qty === null ? "—" : formatQuantity(row.original.qty)),
    },
    {
        accessorKey: "kind",
        header: "Jenis",
        meta: { label: "Jenis" },
        cell: ({ row }) => (row.original.kind === null ? "—" : OUTLET_SALES_KIND_LABEL[row.original.kind]),
    },
    {
        accessorKey: "good_qty",
        header: rightHeader("Stok Good"),
        meta: { label: "Stok Good", getCellClassName: () => NUMBER_CELL_CLASS },
        cell: ({ row }) => (row.original.good_qty === null ? "—" : formatQuantity(row.original.good_qty, 0)),
    },
    {
        accessorKey: "result",
        header: "Hasil",
        meta: { label: "Hasil" },
        cell: ({ row }) => OUTLET_SALES_PREVIEW_RESULT_LABEL[row.original.result],
    },
    { accessorKey: "message", header: "Pesan", meta: { label: "Pesan" }, cell: ({ row }) => row.original.message ?? "-" },
];

/** The rows that did not post when the job failed whole (step 4, AC169). */
export const outletSalesFailedRowColumns: ColumnDef<FailedRow>[] = [
    rowNumberColumn,
    outletColumn,
    { accessorKey: "sku", header: "SKU", enableHiding: false, meta: { label: "SKU" }, cell: ({ row }) => <strong>{row.original.sku}</strong> },
    { accessorKey: "message", header: "Pesan", meta: { label: "Pesan" } },
];
