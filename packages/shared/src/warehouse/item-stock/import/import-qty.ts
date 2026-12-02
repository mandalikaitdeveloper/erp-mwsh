import type { ITEM_TYPE } from "../../../enums.js";
import { parseCsvNumber } from "../../../lib/csv-number.js";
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
  // A letter, an exponent, a space inside, a formula start, or a separator that is not followed by a digit.
  // A separator at the start of the cell is valid (".5" is 0.5, ADR 0024 §6).
  if (!/^[0-9.,]+$/.test(cell) || /[^0-9][.,]|[.,](?:[^0-9]|$)/.test(cell)) return fail("NOT_NUMBER");
  const parts = cell.split(/[.,]/);
  if (parts.length > 2) return fail("MULTI_SEPARATOR");
  const decimals = parts[1];
  if (decimals !== undefined) {
    if (itemType === "FG") return fail("FG_WHOLE");
    if (decimals.length > RM_MAX_DECIMALS) return fail("RM_SCALE");
  }
  // Range check on the raw integer digits (digit count, then digit text). It runs before `parseCsvNumber`:
  // a huge digit string gives Infinity there, and the function answers `invalid` for a non-finite value.
  if (integerDigitsAboveMax(parts[0] ?? "")) return fail("TOO_LARGE");
  // At most 2 decimals and a bounded value: the number is exact (D07).
  const parsed = parseCsvNumber(cell);
  if (!parsed.ok || parsed.value === undefined) return fail("NOT_NUMBER");
  if (parsed.value === 0) return fail("ZERO");
  if (parsed.value > ITEM_STOCK_QTY_MAX) return fail("TOO_LARGE");
  return { ok: true, qty: parsed.value };
}

const QTY_MAX_DIGITS = String(ITEM_STOCK_QTY_MAX);

/** True when the integer digits, without leading zeros, are above ITEM_STOCK_QTY_MAX. No number conversion. */
function integerDigitsAboveMax(integerDigits: string): boolean {
  const digits = integerDigits.replace(/^0+/, "");
  if (digits.length !== QTY_MAX_DIGITS.length) return digits.length > QTY_MAX_DIGITS.length;
  return digits > QTY_MAX_DIGITS;
}
