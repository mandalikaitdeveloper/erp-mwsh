import { ITEM_REQUIRED_REPORT_COLUMN_KEYS } from "@erp/shared/item/item.schema";
import type { ItemListType } from "./item-labels";
import type { ItemReportColumnKey } from "./item-report-columns";

const SUPPLIER_KEYS = ["supplier_code", "supplier_name", "unit_price", "currency", "min_buy", "lead_time"] as const;

/** Table column id → report keys for the FG list. `updated_at` and `actions` have no key (BR5). */
const FG_COLUMN_KEYS: Record<string, readonly ItemReportColumnKey[]> = {
  sku: ["sku"],
  name: ["name"],
  category: ["category"],
  unit: ["unit"],
  size: ["size"],
  gender: ["gender"],
  others: ["is_others"],
  forecast_group: ["forecast_group"],
  supplier: SUPPLIER_KEYS,
  // BR4: the flag has no list column (ui.md A1). It rides with the purchase setting that makes an FG item hold it.
  plan_purchase: ["plan_purchase", "special_test_required"],
  status: ["status"],
};

/** Table column id → report keys for the RM list. `updated_at` and `actions` have no key (BR5). */
const RM_COLUMN_KEYS: Record<string, readonly ItemReportColumnKey[]> = {
  sku: ["sku"],
  name: ["name"],
  category: ["category"],
  unit: ["unit"],
  min_stock: ["min_stock"],
  // BR4: the flag has no list column (ui.md A1). It rides with Others, where the report keys list it.
  others: ["is_others", "special_test_required"],
  supplier: SUPPLIER_KEYS,
  status: ["status"],
};

function keysOfColumns(
  visibleColumnIds: readonly string[],
  columnKeys: Record<string, readonly ItemReportColumnKey[]>,
): ItemReportColumnKey[] {
  return visibleColumnIds.flatMap((id) => columnKeys[id] ?? []);
}

/** The print keys of the visible FG columns, in table order (BR5). */
export function fgPrintKeys(visibleColumnIds: readonly string[]): ItemReportColumnKey[] {
  return keysOfColumns(visibleColumnIds, FG_COLUMN_KEYS);
}

/** The print keys of the visible RM columns, in table order (BR5). */
export function rmPrintKeys(visibleColumnIds: readonly string[]): ItemReportColumnKey[] {
  return keysOfColumns(visibleColumnIds, RM_COLUMN_KEYS);
}

/** The CSV keys: the required import keys first, then the print keys in table order, without duplicates (BR5). */
export function itemCsvKeys(type: ItemListType, printKeys: readonly ItemReportColumnKey[]): ItemReportColumnKey[] {
  const required: readonly ItemReportColumnKey[] = type === "fg"
    ? ITEM_REQUIRED_REPORT_COLUMN_KEYS.FG
    : ITEM_REQUIRED_REPORT_COLUMN_KEYS.RM;
  return [...new Set([...required, ...printKeys])];
}
