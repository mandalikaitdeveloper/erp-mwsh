import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseItemStockImportStatusRowDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { ITEM_STOCK_IMPORT_STATUS_ROW_RESULT_LABEL } from "../import.labels";

type Row = ResponseItemStockImportStatusRowDTO;

export const resultColumns: ColumnDef<Row>[] = [
  {
    accessorKey: "row_number",
    header: () => <span className="ml-auto text-right">Baris</span>,
    enableHiding: false,
    meta: { label: "Baris", getCellClassName: () => "text-right tabular-nums" },
  },
  {
    accessorKey: "sku",
    header: "SKU",
    enableHiding: false,
    meta: { label: "SKU" },
    cell: ({ row }) => <strong>{row.original.sku}</strong>,
  },
  {
    accessorKey: "result",
    header: "Hasil",
    meta: { label: "Hasil" },
    cell: ({ row }) => ITEM_STOCK_IMPORT_STATUS_ROW_RESULT_LABEL[row.original.result],
  },
  {
    accessorKey: "message",
    header: "Keterangan",
    meta: { label: "Keterangan" },
  },
];
