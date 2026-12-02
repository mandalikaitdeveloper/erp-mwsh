import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseItemStockImportPreviewRowDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { formatQuantity } from "@/lib/utils";
import { ITEM_STOCK_IMPORT_PREVIEW_RESULT_LABEL } from "../import.labels";

type Row = ResponseItemStockImportPreviewRowDTO;

const NUMBER_CELL_CLASS = "text-right tabular-nums";

// A numeric header aligns like its cells (DS-G03). `meta.label` names the column in the column settings (FU09).
const rightHeader = (label: string) => () => <span className="ml-auto text-right">{label}</span>;

export const previewColumns: ColumnDef<Row>[] = [
  {
    accessorKey: "row_number",
    header: rightHeader("Baris"),
    enableHiding: false,
    meta: { label: "Baris", getCellClassName: () => NUMBER_CELL_CLASS },
  },
  {
    accessorKey: "sku",
    header: "SKU",
    enableHiding: false,
    meta: { label: "SKU" },
    cell: ({ row }) => <strong>{row.original.sku}</strong>,
  },
  {
    accessorKey: "qty",
    header: rightHeader("Jumlah"),
    meta: { label: "Jumlah", getCellClassName: () => NUMBER_CELL_CLASS },
    cell: ({ row }) => (row.original.qty === null ? "—" : formatQuantity(row.original.qty)),
  },
  {
    accessorKey: "result",
    header: "Hasil",
    meta: { label: "Hasil" },
    cell: ({ row }) => ITEM_STOCK_IMPORT_PREVIEW_RESULT_LABEL[row.original.result],
  },
  {
    accessorKey: "message",
    header: "Keterangan",
    meta: { label: "Keterangan" },
    cell: ({ row }) => row.original.message ?? (row.original.result === "SKIPPED" ? "Jumlah kosong, dilewati." : "—"),
  },
];
