import { describe, expect, test } from "bun:test";
import { ITEM_STOCK_QTY_MAX } from "../stock/stock.schema.ts";
import {
  ITEM_STOCK_IMPORT_QTY_CAUSES,
  parseItemStockImportQty,
  type ItemStockImportQtyCause,
  type ItemStockImportQtyResult,
} from "./import-qty.ts";

const ok = (qty: number): ItemStockImportQtyResult => ({ ok: true, qty });
const bad = (cause: ItemStockImportQtyCause): ItemStockImportQtyResult => ({ ok: false, cause });

describe("cause list (flow.md → QTY text)", () => {
  test("the list has the seven causes in check order", () => {
    expect([...ITEM_STOCK_IMPORT_QTY_CAUSES]).toEqual([
      "SIGN", "NOT_NUMBER", "MULTI_SEPARATOR", "FG_WHOLE", "RM_SCALE", "ZERO", "TOO_LARGE",
    ]);
  });
});

describe("valid text", () => {
  test("FG: whole digits only", () => {
    expect(parseItemStockImportQty("FG", "1000")).toEqual(ok(1000));
    expect(parseItemStockImportQty("FG", "  12 ")).toEqual(ok(12));
    expect(parseItemStockImportQty("FG", "007")).toEqual(ok(7));
  });
  test("RM: dot or comma decimal, at most 2 digits (AC67, AC88)", () => {
    expect(parseItemStockImportQty("RM", "2.50")).toEqual(ok(2.5));
    expect(parseItemStockImportQty("RM", "2,5")).toEqual(ok(2.5));
    expect(parseItemStockImportQty("RM", "2,50")).toEqual(ok(2.5));
    expect(parseItemStockImportQty("RM", "2.5")).toEqual(ok(2.5));
    expect(parseItemStockImportQty("RM", "0,01")).toEqual(ok(0.01));
    expect(parseItemStockImportQty("RM", "12")).toEqual(ok(12));
  });
  test("the largest value is accepted", () => {
    expect(parseItemStockImportQty("FG", String(ITEM_STOCK_QTY_MAX))).toEqual(ok(ITEM_STOCK_QTY_MAX));
  });
});

describe("cause SIGN (order 1)", () => {
  test.each(["+5", "-3", "-0", "+1,5", "-abc"])("%s", (text) => {
    expect(parseItemStockImportQty("FG", text)).toEqual(bad("SIGN"));
    expect(parseItemStockImportQty("RM", text)).toEqual(bad("SIGN"));
  });
});

describe("cause NOT_NUMBER (order 2)", () => {
  test.each(["abc", "1e3", "2 5", "=1+1", "@5", "5a", "0x10", "", "   ", "5.", "5,", "1..5", "1٣", "１２"])(
    "%p",
    (text) => {
      expect(parseItemStockImportQty("FG", text)).toEqual(bad("NOT_NUMBER"));
      expect(parseItemStockImportQty("RM", text)).toEqual(bad("NOT_NUMBER"));
    },
  );
});

describe("cause MULTI_SEPARATOR (order 3)", () => {
  test.each(["1.000,5", "1,000.5", "1.000.000", "1,000,000", "1,2,3"])("%s on both types (AC88)", (text) => {
    expect(parseItemStockImportQty("FG", text)).toEqual(bad("MULTI_SEPARATOR"));
    expect(parseItemStockImportQty("RM", text)).toEqual(bad("MULTI_SEPARATOR"));
  });
});

describe("cause FG_WHOLE (order 4)", () => {
  test.each(["2.5", "2,5", "1.000", "1,000", "5.0", "5,00"])("FG %s (AC67, AC88)", (text) => {
    expect(parseItemStockImportQty("FG", text)).toEqual(bad("FG_WHOLE"));
  });
});

describe("cause RM_SCALE (order 5)", () => {
  test.each(["2.505", "2,505", "1.000", "1,000", "0,001"])("RM %s is never read as 1 (AC67, AC88)", (text) => {
    expect(parseItemStockImportQty("RM", text)).toEqual(bad("RM_SCALE"));
  });
});

describe("cause ZERO (order 6)", () => {
  test.each(["0", "00", "0,00", "0.0"])("%s", (text) => {
    expect(parseItemStockImportQty("RM", text)).toEqual(bad("ZERO"));
  });
  test("FG 0", () => {
    expect(parseItemStockImportQty("FG", "0")).toEqual(bad("ZERO"));
    expect(parseItemStockImportQty("FG", "000")).toEqual(bad("ZERO"));
  });
});

describe("cause TOO_LARGE (order 7)", () => {
  test("above the limit of adjust", () => {
    expect(parseItemStockImportQty("FG", String(ITEM_STOCK_QTY_MAX + 1))).toEqual(bad("TOO_LARGE"));
    expect(parseItemStockImportQty("RM", `${ITEM_STOCK_QTY_MAX},01`)).toEqual(bad("TOO_LARGE"));
  });
  test("a huge digit string does not overflow into a valid value", () => {
    expect(parseItemStockImportQty("FG", "9".repeat(400))).toEqual(bad("TOO_LARGE"));
  });
});

describe("delegation to parseCsvNumber (ADR 0024 §6, BR4, BR8)", () => {
  test.each([".5", ",5"])("RM %s is 0.5 (a cell that starts with the separator)", (text) => {
    expect(parseItemStockImportQty("RM", text)).toEqual(ok(0.5));
  });
  test.each([".5", ",5"])("FG %s is FG_WHOLE", (text) => {
    expect(parseItemStockImportQty("FG", text)).toEqual(bad("FG_WHOLE"));
  });
  test("a sign stays SIGN", () => {
    expect(parseItemStockImportQty("RM", "+5")).toEqual(bad("SIGN"));
    expect(parseItemStockImportQty("FG", "+5")).toEqual(bad("SIGN"));
  });
  test("a trailing separator stays NOT_NUMBER", () => {
    expect(parseItemStockImportQty("FG", "5.")).toEqual(bad("NOT_NUMBER"));
    expect(parseItemStockImportQty("RM", "5.")).toEqual(bad("NOT_NUMBER"));
  });
  test("an ambiguous cell keeps the cause of its type", () => {
    expect(parseItemStockImportQty("FG", "1.000")).toEqual(bad("FG_WHOLE"));
    expect(parseItemStockImportQty("FG", "1,500")).toEqual(bad("FG_WHOLE"));
    expect(parseItemStockImportQty("RM", "1,000")).toEqual(bad("RM_SCALE"));
    expect(parseItemStockImportQty("RM", "1000,500")).toEqual(bad("RM_SCALE"));
    expect(parseItemStockImportQty("RM", "0,125")).toEqual(bad("RM_SCALE"));
    // parseCsvNumber reads "00,500" as 0.5; the raw-text scale rule of S7d wins (3 digits after the separator).
    expect(parseItemStockImportQty("RM", "00,500")).toEqual(bad("RM_SCALE"));
  });
  test("a 400-digit cell is TOO_LARGE on both types, never NOT_NUMBER", () => {
    expect(parseItemStockImportQty("FG", "9".repeat(400))).toEqual(bad("TOO_LARGE"));
    expect(parseItemStockImportQty("RM", "9".repeat(400))).toEqual(bad("TOO_LARGE"));
    expect(parseItemStockImportQty("RM", `${"9".repeat(400)},5`)).toEqual(bad("TOO_LARGE"));
  });
  test("leading zeros do not count as digits of the range check", () => {
    expect(parseItemStockImportQty("FG", `${"0".repeat(400)}7`)).toEqual(ok(7));
  });
});

describe("check order: the first match wins", () => {
  test("a sign beats a separator count", () => {
    expect(parseItemStockImportQty("FG", "-1.000,5")).toEqual(bad("SIGN"));
  });
  test("a bad character beats a separator count", () => {
    expect(parseItemStockImportQty("RM", "1.0a0,5")).toEqual(bad("NOT_NUMBER"));
  });
  test("a separator count beats the FG rule", () => {
    expect(parseItemStockImportQty("FG", "1.000.000")).toEqual(bad("MULTI_SEPARATOR"));
  });
  test("the FG rule beats ZERO", () => {
    expect(parseItemStockImportQty("FG", "0,0")).toEqual(bad("FG_WHOLE"));
  });
  test("the scale rule beats ZERO", () => {
    expect(parseItemStockImportQty("RM", "0,000")).toEqual(bad("RM_SCALE"));
  });
});
