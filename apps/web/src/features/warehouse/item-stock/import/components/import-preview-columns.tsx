import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseItemStockImportPreviewRowDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { formatQuantity } from "@/lib/utils";

type Row = ResponseItemStockImportPreviewRowDTO;

const labels = { VALID: "Valid", SKIPPED: "Dilewati", ERROR: "Error" } as const;

export const previewColumns: ColumnDef<Row>[] = [
  { accessorKey: "row_number", header: "Baris", meta: { label: "Baris", getCellClassName: () => "text-right" } },
  { accessorKey: "sku", header: "SKU", meta: { label: "SKU" }, cell: ({ row }) => <strong>{row.original.sku}</strong> },
  {
    accessorKey: "qty", header: "Jumlah", meta: { label: "Jumlah", getCellClassName: () => "text-right" },
    cell: ({ row }) => row.original.qty === null ? "—" : formatQuantity(row.original.qty),
  },
  { accessorKey: "result", header: "Hasil", meta: { label: "Hasil" }, cell: ({ row }) => labels[row.original.result] },
  {
    accessorKey: "message", header: "Keterangan", meta: { label: "Keterangan" },
    cell: ({ row }) => row.original.message ?? (row.original.result === "SKIPPED" ? "Jumlah kosong, dilewati." : "—"),
  },
];
