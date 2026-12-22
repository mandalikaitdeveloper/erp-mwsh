import { describe, expect, test } from "bun:test";
import {
  ITEM_CSV_COLUMNS, ITEM_CSV_IGNORED_COLUMNS, ITEM_CSV_REQUIRED_COLUMNS, ITEM_CSV_TEXT_MARKER, decodeItemCsvText, encodeItemCsvText, ItemImportFgRowSchema, ItemImportPreviewResponseSchema,
  ItemImportPreviewRowSchema, ItemImportRmRowSchema, ItemImportStatusSchema, RequestExecuteItemImportSchema,
} from "./import.schema.ts";

describe("item CSV columns (BR11, S2B BR1)", () => {
  test("one column set per type; the purchase columns come after the slice 1 columns", () => {
    expect(ITEM_CSV_COLUMNS.FG).toEqual([
      "SKU", "NAME", "CATEGORY", "UNIT", "STATUS", "SIZE", "GENDER", "OTHERS",
      "PLAN PURCHASE", "SPECIAL TEST REQUIRED", "SUPPLIER", "SUPPLIER NAME", "PRICE", "CURRENCY", "MOQ", "LEAD TIME",
      "FORECAST GROUP", "Z VALUE", "FORECAST LEAD TIME", "SAFETY",
    ]);
    expect(ITEM_CSV_COLUMNS.RM).toEqual([
      "SKU", "NAME", "CATEGORY", "UNIT", "STATUS", "MIN STOCK", "OTHERS", "SPECIAL TEST REQUIRED",
      "SUPPLIER", "SUPPLIER NAME", "PRICE", "CURRENCY", "MOQ", "LEAD TIME",
    ]);
  });
});

describe("item CSV description column (BR7, AC18)", () => {
  test("AC18: neither template header holds DESCRIPTION", () => {
    expect(ITEM_CSV_COLUMNS.FG as readonly string[]).not.toContain("DESCRIPTION");
    expect(ITEM_CSV_COLUMNS.RM as readonly string[]).not.toContain("DESCRIPTION");
  });
  test("BR7: the ignored import headers are DESCRIPTION only", () => {
    expect([...ITEM_CSV_IGNORED_COLUMNS]).toEqual(["DESCRIPTION"]);
  });
  test("BR7: the FG and RM row schemas hold only the template columns, no DESCRIPTION key", () => {
    expect(Object.keys(ItemImportFgRowSchema.shape).sort()).toEqual([...ITEM_CSV_COLUMNS.FG].sort());
    expect(Object.keys(ItemImportRmRowSchema.shape).sort()).toEqual([...ITEM_CSV_COLUMNS.RM].sort());
    expect(Object.keys(ItemImportFgRowSchema.shape)).not.toContain("DESCRIPTION");
    expect(Object.keys(ItemImportRmRowSchema.shape)).not.toContain("DESCRIPTION");
  });
  test("BR7: the strict row schemas refuse a row object with DESCRIPTION (the API drops the cell before the parse)", () => {
    const fg = { SKU: "A1", NAME: "N", CATEGORY: "C", UNIT: "Pcs", STATUS: "", SIZE: "30", GENDER: "men", OTHERS: "" };
    const rm = { SKU: "R1", NAME: "N", CATEGORY: "C", UNIT: "Gram", STATUS: "", "MIN STOCK": "", OTHERS: "" };
    expect(ItemImportFgRowSchema.safeParse(fg).success).toBe(true);
    expect(ItemImportRmRowSchema.safeParse(rm).success).toBe(true);
    expect(ItemImportFgRowSchema.safeParse({ ...fg, DESCRIPTION: "x" }).success).toBe(false);
    expect(ItemImportRmRowSchema.safeParse({ ...rm, DESCRIPTION: "x" }).success).toBe(false);
  });
});

describe("item CSV required columns (BR5)", () => {
  test("keeps the values of the former import service constant", () => {
    expect({ FG: [...ITEM_CSV_REQUIRED_COLUMNS.FG], RM: [...ITEM_CSV_REQUIRED_COLUMNS.RM] }).toEqual({
      FG: ["SKU", "NAME", "CATEGORY", "UNIT", "SIZE", "GENDER"],
      RM: ["SKU", "NAME", "CATEGORY", "UNIT"],
    });
  });
  test("every required column is a template column of its type", () => {
    for (const type of ["FG", "RM"] as const) {
      for (const column of ITEM_CSV_REQUIRED_COLUMNS[type]) expect(ITEM_CSV_COLUMNS[type] as readonly string[]).toContain(column);
    }
  });
});

describe("item import rows", () => {
  const fg = { SKU: "A1", NAME: "N", CATEGORY: "C", UNIT: "Pcs", STATUS: "", SIZE: "30", GENDER: "men", OTHERS: "" };
  const rm = { SKU: "R1", NAME: "N", CATEGORY: "C", UNIT: "Gram", STATUS: "discontinue", "MIN STOCK": "1.5", OTHERS: "TRUE" };
  test("an FG row: blank status is ACTIVE, size is a number, gender is upper-cased", () => {
    expect(ItemImportFgRowSchema.parse(fg)).toMatchObject({ STATUS: "ACTIVE", SIZE: 30, GENDER: "MEN" });
  });
  test("an RM row: status, min stock, and Others are parsed", () => {
    expect(ItemImportRmRowSchema.parse(rm)).toMatchObject({ STATUS: "DISCONTINUE", "MIN STOCK": 1.5, OTHERS: true });
    expect(ItemImportRmRowSchema.parse({ ...rm, "MIN STOCK": "", OTHERS: "" })).toMatchObject({ "MIN STOCK": null, OTHERS: false });
  });
  test("the SKU rule applies to the import (BR4)", () => {
    expect(ItemImportFgRowSchema.safeParse({ ...fg, SKU: "=1+1" }).success).toBe(false);
    expect(ItemImportRmRowSchema.safeParse({ ...rm, SKU: "a".repeat(101) }).success).toBe(false);
  });
  test("AC2a: an FG row takes OTHERS; blank is false", () => {
    expect(ItemImportFgRowSchema.parse({ ...fg, OTHERS: "TRUE" }).OTHERS).toBe(true);
    expect(ItemImportFgRowSchema.parse({ ...fg, OTHERS: "" }).OTHERS).toBe(false);
    expect(ItemImportFgRowSchema.safeParse({ ...fg, OTHERS: "maybe" }).success).toBe(false);
  });
  test("a column of the other type is refused", () => {
    expect(ItemImportRmRowSchema.safeParse({ ...rm, SIZE: "30" }).success).toBe(false);
    expect(ItemImportFgRowSchema.safeParse({ ...fg, "MIN STOCK": "1" }).success).toBe(false);
  });
});

describe("item import purchase columns (S2B BR1, BR3, BR5, BR7)", () => {
  const fg = { SKU: "A1", NAME: "N", CATEGORY: "C", UNIT: "Pcs", STATUS: "", SIZE: "30", GENDER: "men", OTHERS: "" };
  const rm = { SKU: "R1", NAME: "N", CATEGORY: "C", UNIT: "Gram", STATUS: "", "MIN STOCK": "", OTHERS: "" };
  const withSupplier = (extra: Record<string, unknown>) => ({ ...rm, SUPPLIER: "KJ-01", ...extra });
  const messagesOf = (input: Record<string, unknown>): string[] => {
    const result = ItemImportRmRowSchema.safeParse(input);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  test("BR1: every purchase column is optional, so a slice 1 file imports as before", () => {
    expect(ItemImportFgRowSchema.safeParse(fg).success).toBe(true);
    expect(ItemImportRmRowSchema.safeParse(rm).success).toBe(true);
  });
  test("BR1: blank purchase cells parse to no value", () => {
    const blank = { SUPPLIER: "", "SUPPLIER NAME": "", PRICE: "", CURRENCY: "", MOQ: "", "LEAD TIME": "" };
    const parsed = ItemImportRmRowSchema.parse({ ...rm, ...blank });
    expect(parsed.SUPPLIER).toBeUndefined();
    expect(parsed.PRICE).toBeUndefined();
    expect(parsed.CURRENCY).toBeUndefined();
    expect(parsed.MOQ).toBeUndefined();
    expect(parsed["LEAD TIME"]).toBeUndefined();
    expect(ItemImportFgRowSchema.parse({ ...fg, ...blank, "PLAN PURCHASE": "" })["PLAN PURCHASE"]).toBeUndefined();
  });
  test("BR3, BR5: a full supplier row parses; CURRENCY is upper-cased; SUPPLIER NAME is ignored but bounded", () => {
    const parsed = ItemImportRmRowSchema.parse(withSupplier({
      "SUPPLIER NAME": "PT Kaca Jaya", PRICE: "2500.5", CURRENCY: "usd", MOQ: "12.25", "LEAD TIME": "7",
    }));
    expect(parsed).toMatchObject({ SUPPLIER: "KJ-01", PRICE: 2500.5, CURRENCY: "USD", MOQ: 12.25, "LEAD TIME": 7 });
    expect(messagesOf(withSupplier({ PRICE: "1", "SUPPLIER NAME": "x".repeat(101) }))).toContain("SUPPLIER NAME tidak boleh lebih dari 100 karakter");
  });
  test("AC8: five rows with SUPPLIER KJ-01 (the fifth with SUPPLIER blank) are each a row error", () => {
    const rows: Array<{ input: Record<string, unknown>; message?: string }> = [
      { input: withSupplier({ PRICE: "" }), message: "PRICE wajib diisi" },
      { input: withSupplier({ PRICE: "12.34567" }), message: "Maksimal 4 angka desimal" },
      { input: withSupplier({ PRICE: "100", "LEAD TIME": "0" }) },
      { input: withSupplier({ PRICE: "2.500,5" }), message: "Gunakan titik untuk desimal, tanpa pemisah ribuan" },
      { input: { ...rm, SUPPLIER: "", PRICE: "100" }, message: "Kolom pembelian butuh SUPPLIER" },
    ];
    expect(rows).toHaveLength(5);
    for (const { input, message } of rows) {
      const messages = messagesOf(input);
      expect(messages.length).toBeGreaterThan(0);
      if (message) expect(messages).toContain(message);
    }
  });
  test("BR5, user Q10: PRICE and MOQ refuse a comma, also the thousands comma that sanitizeNumber would drop", () => {
    const message = "Gunakan titik untuk desimal, tanpa pemisah ribuan";
    expect(messagesOf(withSupplier({ PRICE: "1,580" }))).toContain(message);
    expect(messagesOf(withSupplier({ PRICE: "1,5" }))).toContain(message);
    expect(messagesOf(withSupplier({ PRICE: "1", MOQ: "1.000,5" }))).toContain(message);
    expect(messagesOf(withSupplier({ PRICE: "1", MOQ: "1,5" }))).toContain(message);
  });
  test("BR5: the export writes a 4 decimal price and a 2 decimal MOQ; both import again", () => {
    expect(ItemImportRmRowSchema.safeParse(withSupplier({ PRICE: "2.125", MOQ: "0.5" })).success).toBe(true);
    expect(ItemImportRmRowSchema.safeParse(withSupplier({ PRICE: "0.0035", MOQ: "0" })).success).toBe(true);
    expect(messagesOf(withSupplier({ PRICE: "1", MOQ: "1.255" }))).toContain("Maksimal 2 angka desimal");
    expect(messagesOf(withSupplier({ PRICE: "1", MOQ: "1000000001" }))).toContain("MOQ maksimal 1.000.000.000");
  });
  test("BR5: a text that is not a number is a row error", () => {
    expect(ItemImportRmRowSchema.safeParse(withSupplier({ PRICE: "abc" })).success).toBe(false);
    expect(ItemImportRmRowSchema.safeParse(withSupplier({ PRICE: "1", MOQ: "x" })).success).toBe(false);
  });
  test("BR5: LEAD TIME is a whole number from 1 to 36,500", () => {
    expect(ItemImportRmRowSchema.safeParse(withSupplier({ PRICE: "1", "LEAD TIME": "36500" })).success).toBe(true);
    expect(messagesOf(withSupplier({ PRICE: "1", "LEAD TIME": "36501" }))).toContain("Lead time maksimal 36.500 hari");
    expect(ItemImportRmRowSchema.safeParse(withSupplier({ PRICE: "1", "LEAD TIME": "0" })).success).toBe(false);
    expect(ItemImportRmRowSchema.safeParse(withSupplier({ PRICE: "1", "LEAD TIME": "1.5" })).success).toBe(false);
    expect(ItemImportRmRowSchema.safeParse(withSupplier({ PRICE: "1", "LEAD TIME": "1,5" })).success).toBe(false);
  });
  test("BR5: CURRENCY must be a known currency", () => {
    expect(messagesOf(withSupplier({ PRICE: "1", CURRENCY: "XYZ" }))).toContain("CURRENCY tidak dikenal");
    expect(ItemImportRmRowSchema.safeParse(withSupplier({ PRICE: "1", CURRENCY: " eur " })).success).toBe(true);
  });
  test("BR5: PRICE, CURRENCY, MOQ, or LEAD TIME with SUPPLIER blank is a row error", () => {
    for (const column of ["PRICE", "CURRENCY", "MOQ", "LEAD TIME"] as const) {
      const value = column === "CURRENCY" ? "USD" : "5";
      expect(messagesOf({ ...rm, SUPPLIER: "", [column]: value })).toContain("Kolom pembelian butuh SUPPLIER");
    }
    expect(ItemImportRmRowSchema.safeParse({ ...rm, SUPPLIER: "", "SUPPLIER NAME": "PT X" }).success).toBe(true);
  });
  test("BR3: a SUPPLIER code is at most 15 characters of letters, digits, and a hyphen", () => {
    expect(messagesOf(withSupplier({ SUPPLIER: "a".repeat(16), PRICE: "1" }))).toContain("SUPPLIER tidak valid");
    expect(messagesOf(withSupplier({ SUPPLIER: "KJ 01", PRICE: "1" }))).toContain("SUPPLIER tidak valid");
    expect(ItemImportRmRowSchema.safeParse(withSupplier({ SUPPLIER: "a".repeat(15), PRICE: "1" })).success).toBe(true);
  });
  test("BR12, AC23: SUPPLIER and SUPPLIER NAME decode the reversible marker; a code can start with a hyphen", () => {
    const parsed = ItemImportRmRowSchema.parse(withSupplier({
      SUPPLIER: encodeItemCsvText("-AB1"), "SUPPLIER NAME": encodeItemCsvText('=HYPERLINK("x")'), PRICE: "1",
    }));
    expect(parsed.SUPPLIER).toBe("-AB1");
    expect(parsed["SUPPLIER NAME"]).toBe('=HYPERLINK("x")');
  });
  test("BR7: PLAN PURCHASE takes TRUE or FALSE without case; blank means no value (keep the stored setting)", () => {
    expect(ItemImportFgRowSchema.parse({ ...fg, "PLAN PURCHASE": "true" })["PLAN PURCHASE"]).toBe(true);
    expect(ItemImportFgRowSchema.parse({ ...fg, "PLAN PURCHASE": " False " })["PLAN PURCHASE"]).toBe(false);
    expect(ItemImportFgRowSchema.parse({ ...fg, "PLAN PURCHASE": "" })["PLAN PURCHASE"]).toBeUndefined();
    const refused = ItemImportFgRowSchema.safeParse({ ...fg, "PLAN PURCHASE": "ya" });
    expect(refused.success).toBe(false);
    expect(refused.error?.issues.map((issue) => issue.message)).toContain("PLAN PURCHASE harus TRUE atau FALSE");
  });
  test("AC2, BR7: an RM row refuses the header PLAN PURCHASE (strict); an FG row accepts it", () => {
    const refused = ItemImportRmRowSchema.safeParse({ ...rm, "PLAN PURCHASE": "TRUE" });
    expect(refused.success).toBe(false);
    expect(refused.error?.issues[0]?.code).toBe("unrecognized_keys");
    expect(ItemImportFgRowSchema.safeParse({ ...fg, "PLAN PURCHASE": "TRUE" }).success).toBe(true);
  });
  test("both row schemas stay strict for an unknown column", () => {
    expect(ItemImportFgRowSchema.safeParse({ ...fg, EXTRA: "1" }).success).toBe(false);
    expect(ItemImportRmRowSchema.safeParse({ ...rm, EXTRA: "1" }).success).toBe(false);
  });
  test("an FG row takes the purchase columns", () => {
    const parsed = ItemImportFgRowSchema.parse({ ...fg, "PLAN PURCHASE": "TRUE", SUPPLIER: "KJ-01", PRICE: "10", CURRENCY: "IDR", MOQ: "5", "LEAD TIME": "3" });
    expect(parsed).toMatchObject({ "PLAN PURCHASE": true, SUPPLIER: "KJ-01", PRICE: 10, CURRENCY: "IDR", MOQ: 5, "LEAD TIME": 3 });
    expect(ItemImportFgRowSchema.safeParse({ ...fg, PRICE: "10" }).success).toBe(false);
  });
});

describe("item import preview, execute, and status", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  test("H06, L212: the preview row takes supplier_code as optional and nullable", () => {
    const base = { row: 2, sku: "A1", result: "create" as const, errors: [] };
    expect(ItemImportPreviewRowSchema.parse(base)).toEqual(base);
    expect(ItemImportPreviewRowSchema.parse({ ...base, supplier_code: null }).supplier_code).toBeNull();
    expect(ItemImportPreviewRowSchema.parse({ ...base, supplier_code: "KJ-01" }).supplier_code).toBe("KJ-01");
    expect(ItemImportPreviewRowSchema.safeParse({ ...base, supplier_code: 1 }).success).toBe(false);
  });
  test("preview response", () => {
    const parsed = ItemImportPreviewResponseSchema.parse({
      import_id: id, total: 2, create: 1, update: 0, restore: 0, invalid: 1,
      rows: [
        { row: 2, sku: "A1", result: "create", errors: [] },
        { row: 3, sku: "", result: "error", errors: ["SKU wajib diisi"] },
      ],
    });
    expect(parsed.rows).toHaveLength(2);
  });
  test("BR23: execute takes an import id and a mode; the mode defaults to update", () => {
    expect(RequestExecuteItemImportSchema.parse({ import_id: id })).toEqual({ import_id: id, mode: "update" });
    expect(RequestExecuteItemImportSchema.parse({ import_id: id, mode: "skip" }).mode).toBe("skip");
    expect(RequestExecuteItemImportSchema.safeParse({ import_id: id, mode: "replace" }).success).toBe(false);
    expect(RequestExecuteItemImportSchema.safeParse({ import_id: id, extra: 1 }).success).toBe(false);
    expect(RequestExecuteItemImportSchema.safeParse({ import_id: "x" }).success).toBe(false);
  });
  test("status: states, counts, at most 100 errors", () => {
    const base = { import_id: id, state: "running", total: 10, processed: 4, created: 2, updated: 1, restored: 0, failed: 1, errors: [{ row: 5, sku: "A", message: "m" }], failed_reason: null };
    expect(ItemImportStatusSchema.safeParse(base).success).toBe(true);
    expect(ItemImportStatusSchema.safeParse({ ...base, state: "done" }).success).toBe(false);
    const many = Array.from({ length: 101 }, (_, index) => ({ row: index + 2, sku: "A", message: "m" }));
    expect(ItemImportStatusSchema.safeParse({ ...base, errors: many }).success).toBe(false);
  });
});

describe("reversible CSV text marker (BR11, AB4)", () => {
  test("encode marks text that starts with a formula character, a tab, or a CR, and decode undoes it", () => {
    for (const value of ["=SUM(A1)", "+1", "-1", "@x", " =1", "\tx", "\rx", `${ITEM_CSV_TEXT_MARKER}x`]) {
      const encoded = encodeItemCsvText(value);
      expect(encoded).toBe(ITEM_CSV_TEXT_MARKER + value);
      expect(encoded.startsWith("'")).toBe(true);
      expect(decodeItemCsvText(encoded)).toBe(value);
    }
  });
  test("encode marks text that starts with a full-width formula character, and decode undoes it", () => {
    for (const value of ["＝SUM(A1)", "＋1", "－1", "＠x", " ＝1"]) {
      const encoded = encodeItemCsvText(value);
      expect(encoded).toBe(ITEM_CSV_TEXT_MARKER + value);
      expect(decodeItemCsvText(encoded)).toBe(value);
    }
  });
  test("encode leaves safe text alone, decode leaves unmarked text alone", () => {
    for (const value of ["Gorgeous", "", "a=b", "1-2"]) {
      expect(encodeItemCsvText(value)).toBe(value);
      expect(decodeItemCsvText(value)).toBe(value);
    }
  });
  test("the FG and RM rows decode NAME and CATEGORY", () => {
    const marked = encodeItemCsvText("=SUM(A1)");
    const fg = { SKU: "A1", NAME: marked, CATEGORY: encodeItemCsvText("@c"), UNIT: "Pcs", STATUS: "", SIZE: "30", GENDER: "MEN", OTHERS: "" };
    expect(ItemImportFgRowSchema.parse(fg)).toMatchObject({ NAME: "=SUM(A1)", CATEGORY: "@c" });
    const rm = { SKU: "R1", NAME: marked, CATEGORY: "C", UNIT: "Gram", STATUS: "", "MIN STOCK": "", OTHERS: "" };
    expect(ItemImportRmRowSchema.parse(rm)).toMatchObject({ NAME: "=SUM(A1)" });
  });
});

describe("FG item import forecast columns (S8 BR12)", () => {
  const fg = { SKU: "A1", NAME: "N", CATEGORY: "C", UNIT: "Pcs", STATUS: "", SIZE: "30", GENDER: "men", OTHERS: "" };
  const rm = { SKU: "R1", NAME: "N", CATEGORY: "C", UNIT: "Gram", STATUS: "", "MIN STOCK": "", OTHERS: "" };

  test("a file without the four columns imports as before", () => {
    const parsed = ItemImportFgRowSchema.parse(fg);
    for (const column of ["FORECAST GROUP", "Z VALUE", "FORECAST LEAD TIME", "SAFETY"] as const) expect(parsed[column]).toBeUndefined();
  });
  test("blank cells give no value", () => {
    const parsed = ItemImportFgRowSchema.parse({ ...fg, "FORECAST GROUP": "", "Z VALUE": "", "FORECAST LEAD TIME": "", SAFETY: "  " });
    expect(parsed["FORECAST GROUP"]).toBeUndefined();
    expect(parsed["Z VALUE"]).toBeUndefined();
    expect(parsed["FORECAST LEAD TIME"]).toBeUndefined();
    expect(parsed.SAFETY).toBeUndefined();
  });
  test("filled cells parse: group name, z value, whole lead time, safety", () => {
    const parsed = ItemImportFgRowSchema.parse({ ...fg, "FORECAST GROUP": " EDP 100 ", "Z VALUE": "1.96", "FORECAST LEAD TIME": "45", SAFETY: "12.5" });
    expect(parsed).toMatchObject({ "FORECAST GROUP": "EDP 100", "Z VALUE": 1.96, "FORECAST LEAD TIME": 45, SAFETY: 12.5 });
  });
  test("the forecast LEAD TIME is its own column; LEAD TIME stays the supplier lead time", () => {
    const parsed = ItemImportFgRowSchema.parse({ ...fg, SUPPLIER: "KJ-01", PRICE: "10", "LEAD TIME": "7", "FORECAST LEAD TIME": "30" });
    expect(parsed).toMatchObject({ "LEAD TIME": 7, "FORECAST LEAD TIME": 30 });
  });
  test("ranges follow the old FG: z value above 0, lead time whole from 0, safety 0 to 200", () => {
    const refused = (patch: Record<string, string>) => !ItemImportFgRowSchema.safeParse({ ...fg, ...patch }).success;
    expect(refused({ "Z VALUE": "0" })).toBe(true);
    expect(refused({ "Z VALUE": "abc" })).toBe(true);
    expect(refused({ "Z VALUE": "1,65" })).toBe(true);
    expect(refused({ "FORECAST LEAD TIME": "-1" })).toBe(true);
    expect(refused({ "FORECAST LEAD TIME": "1.5" })).toBe(true);
    expect(refused({ "FORECAST LEAD TIME": "0" })).toBe(false);
    expect(refused({ SAFETY: "-0.01" })).toBe(true);
    expect(refused({ SAFETY: "200.01" })).toBe(true);
    expect(refused({ SAFETY: "200" })).toBe(false);
    expect(refused({ "FORECAST GROUP": "x".repeat(101) })).toBe(true);
  });
  test("an RM row refuses the four columns (strict)", () => {
    for (const column of ["FORECAST GROUP", "Z VALUE", "FORECAST LEAD TIME", "SAFETY"]) {
      expect(ItemImportRmRowSchema.safeParse({ ...rm, [column]: "1" }).success).toBe(false);
    }
  });
});

describe("SPECIAL TEST REQUIRED column (qc special-test-required BR4)", () => {
  const fg = { SKU: "A1", NAME: "N", CATEGORY: "C", UNIT: "Pcs", STATUS: "", SIZE: "30", GENDER: "men", OTHERS: "" };
  const rm = { SKU: "R1", NAME: "N", CATEGORY: "C", UNIT: "Gram", STATUS: "", "MIN STOCK": "", OTHERS: "" };
  const column = "SPECIAL TEST REQUIRED";
  test("both templates list the column, FG after PLAN PURCHASE and RM after OTHERS", () => {
    expect(ITEM_CSV_COLUMNS.FG.indexOf(column as never)).toBe(ITEM_CSV_COLUMNS.FG.indexOf("PLAN PURCHASE") + 1);
    expect(ITEM_CSV_COLUMNS.RM.indexOf(column as never)).toBe(ITEM_CSV_COLUMNS.RM.indexOf("OTHERS") + 1);
    expect(ITEM_CSV_REQUIRED_COLUMNS.FG as readonly string[]).not.toContain(column);
    expect(ITEM_CSV_REQUIRED_COLUMNS.RM as readonly string[]).not.toContain(column);
  });
  test("Ya and Tidak parse without case; blank gives no value (keep the stored flag)", () => {
    for (const row of [fg, rm]) {
      const schema = row === fg ? ItemImportFgRowSchema : ItemImportRmRowSchema;
      expect(schema.parse({ ...row, [column]: "Ya" })[column]).toBe(true);
      expect(schema.parse({ ...row, [column]: " tidak " })[column]).toBe(false);
      expect(schema.parse({ ...row, [column]: "" })[column]).toBeUndefined();
      expect(schema.parse(row)[column]).toBeUndefined();
    }
  });
  test("another value is a row error with the column name", () => {
    const refused = ItemImportRmRowSchema.safeParse({ ...rm, [column]: "TRUE" });
    expect(refused.success).toBe(false);
    expect(refused.error?.issues.map((issue) => issue.message)).toContain("SPECIAL TEST REQUIRED harus Ya atau Tidak");
  });
});
