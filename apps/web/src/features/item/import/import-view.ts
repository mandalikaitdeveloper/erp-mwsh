import {
  ITEM_CSV_COLUMNS,
  type ItemImportPreviewRowDTO,
} from "@erp/shared/item/import/import.schema";
import type { ItemImportMode, ItemImportRoute } from "./import.service";

type PreviewResult = ItemImportPreviewRowDTO["result"];

const RESULT_LABEL: Record<PreviewResult, string> = {
  create: "baru",
  update: "update",
  restore: "pulihkan",
  error: "error",
};

/** The template holds the header row only: the import columns of the type (api.md#csv-columns). */
export function buildItemImportTemplateCsv(type: ItemImportRoute): string {
  const columns = type === "fg" ? ITEM_CSV_COLUMNS.FG : ITEM_CSV_COLUMNS.RM;
  return `${columns.join(",")}\n`;
}

/** Skip creates new SKUs only (BR23): an existing SKU, live or trashed, shows dilewati. */
export function previewResultLabel(result: PreviewResult, mode: ItemImportMode): string {
  if (mode === "skip" && (result === "update" || result === "restore")) return "dilewati";
  return RESULT_LABEL[result];
}

/** Rows that execute writes. Skip writes new SKUs only (BR23). */
export function importWritableCount(
  counts: { create: number; update: number; restore: number },
  mode: ItemImportMode,
): number {
  return mode === "skip" ? counts.create : counts.create + counts.update + counts.restore;
}

/** The share of processed rows in percent, rounded. An empty file shows 0. */
export function importProgressPercent(processed: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((processed / total) * 100);
}
