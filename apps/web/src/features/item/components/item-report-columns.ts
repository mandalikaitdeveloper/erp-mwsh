import { ITEM_FG_REPORT_COLUMN_KEYS, ITEM_RM_REPORT_COLUMN_KEYS } from "@erp/shared/item/item.schema";
import type { ItemListType } from "./item-labels";

export type ItemReportColumnKey = (typeof ITEM_FG_REPORT_COLUMN_KEYS)[number] | (typeof ITEM_RM_REPORT_COLUMN_KEYS)[number];

/** Labels of the report columns. The CSV export and the print share one picker (BR25). */
export const ITEM_REPORT_COLUMN_LABEL: Record<ItemReportColumnKey, string> = {
  sku: "SKU",
  name: "Nama",
  category: "Kategori",
  unit: "Satuan",
  status: "Status",
  size: "Ukuran",
  gender: "Gender",
  is_others: "Others",
  description: "Deskripsi",
  min_stock: "Stok Minimum",
};

/** The report column keys of one type, in the import column order (BR11). */
export function itemReportColumnKeys(type: ItemListType): ReadonlyArray<ItemReportColumnKey> {
  return type === "fg" ? ITEM_FG_REPORT_COLUMN_KEYS : ITEM_RM_REPORT_COLUMN_KEYS;
}
