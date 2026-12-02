import type { ITEM_TYPE } from "../../../enums.js";
import { ITEM_STOCK_QTY_MAX } from "../stock/stock.schema.js";

type ItemType = (typeof ITEM_TYPE)[number];

// The one QTY rule of the item stock import (docs/modules/warehouse/item-stock/flow.md → Import (S7d) → QTY text;
// BR42, A23). It reads the raw cell text, never a number: "1.000" and "1,000" must not read as 1 or 1000, and
// `sanitizeNumber` would turn "2,5" into 25. The server maps each cause to its Indonesian text in one constant.

// Check order. The first match wins.
export const ITEM_STOCK_IMPORT_QTY_CAUSES = [
  "SIGN",
  "NOT_NUMBER",
  "MULTI_SEPARATOR",
  "FG_WHOLE",
  "RM_SCALE",
  "ZERO",
  "TOO_LARGE",
] as const;
export type ItemStockImportQtyCause = (typeof ITEM_STOCK_IMPORT_QTY_CAUSES)[number];

export type ItemStockImportQtyResult = { ok: true; qty: number } | { ok: false; cause: ItemStockImportQtyCause };

const RM_MAX_DECIMALS = 2;
const fail = (cause: ItemStockImportQtyCause): ItemStockImportQtyResult => ({ ok: false, cause });

/**
 * Parses the QTY cell of an import row. An empty cell is a skip and never reaches this function; an empty text
 * here is NOT_NUMBER. A valid text matches `^[0-9]+([.,][0-9]+)?$`. FG accepts no separator. RM accepts at most
 * 2 digits after the separator. The value is above 0 and at most ITEM_STOCK_QTY_MAX.
 */
export function parseItemStockImportQty(itemType: ItemType, text: string): ItemStockImportQtyResult {
  const cell = text.trim();
  if (cell.startsWith("+") || cell.startsWith("-")) return fail("SIGN");
  // A letter, an exponent, a space inside, a formula start, or a separator that is not between two digits.
  if (!/^[0-9.,]+$/.test(cell) || /(?:^|[^0-9])[.,]|[.,](?:[^0-9]|$)/.test(cell)) return fail("NOT_NUMBER");
  const parts = cell.split(/[.,]/);
  if (parts.length > 2) return fail("MULTI_SEPARATOR");
  const decimals = parts[1];
  if (decimals !== undefined) {
    if (itemType === "FG") return fail("FG_WHOLE");
    if (decimals.length > RM_MAX_DECIMALS) return fail("RM_SCALE");
  }
  // At most 2 decimals and a bounded value below: the number is exact (D07). A huge digit string gives Infinity.
  const qty = Number(cell.replace(",", "."));
  if (qty === 0) return fail("ZERO");
  if (qty > ITEM_STOCK_QTY_MAX) return fail("TOO_LARGE");
  return { ok: true, qty };
}
