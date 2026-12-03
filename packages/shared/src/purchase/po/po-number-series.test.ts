import { describe, expect, test } from "bun:test";
import {
  PURCHASE_ORDER_NUMBER_SEQUENCE_MESSAGE,
  PurchaseOrderNumberSeriesSchema,
  RequestPurchaseOrderNumberChangeSchema,
  buildPurchaseOrderNumber,
  isConformingPurchaseOrderNumber,
  parsePurchaseOrderNumber,
  purchaseOrderNumberPreview,
  type PurchaseOrderNumberSeriesDTO,
} from "./po-number-series.js";

const POL: PurchaseOrderNumberSeriesDTO = { prefix: "POL", format: "GENERAL" };
const POI: PurchaseOrderNumberSeriesDTO = { prefix: "POI", format: "GENERAL" };
const FOM: PurchaseOrderNumberSeriesDTO = { prefix: "FOM", format: "FRAGRANCE" };

describe("parsePurchaseOrderNumber (data.md → Number grammar, AC54)", () => {
  // The same table as po-number-format.migration.test.ts, so the parser and the SQL functions agree.
  const cases: Array<[string, string | null, number | null]> = [
    ["POL20261203001", "POL:20261203", 1],
    ["POL20260930005-A", "POL:20260930", 5],
    ["FOM22092026-026", "FOM:2026", 26],
    ["PRO20260827001", "PRO:20260827", 1],
    ["POL20261203000", null, null],
    ["FOM31022026-026", null, null],
    ["PRO2026051801", null, null],
    ["PO-202611-000124", null, null],
    ["ALK120260506", null, null],
    ["POI20280229999", "POI:20280229", 999],
    ["POI20260229001", null, null],
    ["FOM29022028-001", "FOM:2028", 1],
    ["FOM22092026-000", null, null],
    ["pol20261203001", null, null],
    ["POL20261203001-a", null, null],
    ["POL20261203001-AB", null, null],
    ["POL20261303001", null, null],
    ["FOM00092026-026", null, null],
    ["POL00001203001", null, null],
    ["FOM22092026026", null, null],
  ];

  for (const [text, key, value] of cases) {
    test(`reads ${text} as ${key === null ? "no series" : `${key} ${value}`}`, () => {
      const parsed = parsePurchaseOrderNumber(text);

      expect({ key: parsed?.seriesKey ?? null, value: parsed?.sequenceValue ?? null }).toEqual({ key, value });
    });
  }

  test("gives every part of a general number", () => {
    expect(parsePurchaseOrderNumber("POL20261203001")).toEqual({
      prefix: "POL",
      format: "GENERAL",
      date: "2026-12-03",
      seriesKey: "POL:20261203",
      sequenceValue: 1,
      suffix: null,
    });
  });

  test("gives the suffix of a legacy number, which holds its base value (BR5)", () => {
    expect(parsePurchaseOrderNumber("POL20260930005-A")).toMatchObject({ date: "2026-09-30", sequenceValue: 5, suffix: "A" });
  });

  test("gives every part of a fragrance number", () => {
    expect(parsePurchaseOrderNumber("FOM22092026-026")).toEqual({
      prefix: "FOM",
      format: "FRAGRANCE",
      date: "2026-09-22",
      seriesKey: "FOM:2026",
      sequenceValue: 26,
      suffix: null,
    });
  });

  test("keeps a yearly fragrance key apart from a daily key of the same prefix", () => {
    expect(parsePurchaseOrderNumber("PRO27082026-001")?.seriesKey).toBe("PRO:2026");
    expect(parsePurchaseOrderNumber("PRO20260827001")?.seriesKey).toBe("PRO:20260827");
  });
});

describe("buildPurchaseOrderNumber (BR3, BR4)", () => {
  test("builds a general number from the prefix, the PO date as YYYYMMDD, and 3 digits", () => {
    expect(buildPurchaseOrderNumber(POL, "2026-11-26", 1)).toBe("POL20261126001");
    expect(buildPurchaseOrderNumber(POI, "2026-11-26", 999)).toBe("POI20261126999");
  });

  test("builds a fragrance number from the prefix, the PO date as DDMMYYYY, a dash, and 3 digits", () => {
    expect(buildPurchaseOrderNumber(FOM, "2026-09-22", 26)).toBe("FOM22092026-026");
  });

  test("reads a Date by its UTC parts, the way a DATE column is stored", () => {
    expect(buildPurchaseOrderNumber(FOM, new Date("2026-11-26T00:00:00.000Z"), 28)).toBe("FOM26112026-028");
  });

  test("refuses a sequence value outside 1 to 999", () => {
    for (const value of [0, 1000, 1.5, -1]) {
      expect(() => buildPurchaseOrderNumber(POL, "2026-11-26", value)).toThrow(RangeError);
    }
  });

  test("builds a number that the parser reads back to its series and value", () => {
    expect(parsePurchaseOrderNumber(buildPurchaseOrderNumber(POL, "2028-02-29", 30))).toMatchObject({
      seriesKey: "POL:20280229",
      sequenceValue: 30,
    });
    expect(parsePurchaseOrderNumber(buildPurchaseOrderNumber(FOM, "2026-12-31", 30))).toMatchObject({
      seriesKey: "FOM:2026",
      sequenceValue: 30,
    });
  });
});

describe("purchaseOrderNumberPreview (ui.md)", () => {
  test("gives the fixed part of a general number", () => {
    expect(purchaseOrderNumberPreview(POL, "2026-11-26")).toBe("POL20261126");
  });

  test("gives the fixed part of a fragrance number, dash included", () => {
    expect(purchaseOrderNumberPreview(FOM, new Date("2026-11-26T00:00:00.000Z"))).toBe("FOM26112026-");
  });
});

describe("isConformingPurchaseOrderNumber (BR12, ASSUMPTION A5)", () => {
  test("AC26: a number in the format of its prefix whose date equals the PO date conforms", () => {
    expect(isConformingPurchaseOrderNumber("POL20261126001", POL, "2026-11-26")).toBe(true);
    expect(isConformingPurchaseOrderNumber("FOM26112026-028", FOM, new Date("2026-11-26T00:00:00.000Z"))).toBe(true);
  });

  test("a legacy number that matches the format of its PO conforms", () => {
    expect(isConformingPurchaseOrderNumber("POI20261003001", POI, "2026-10-03")).toBe(true);
  });

  test("a number whose date differs from the PO date does not conform", () => {
    expect(isConformingPurchaseOrderNumber("POL20261126001", POL, "2026-11-27")).toBe(false);
  });

  test("a number of another prefix or another format does not conform", () => {
    expect(isConformingPurchaseOrderNumber("POL20261126001", POI, "2026-11-26")).toBe(false);
    expect(isConformingPurchaseOrderNumber("FOM26112026-028", { prefix: "FOP", format: "FRAGRANCE" }, "2026-11-26")).toBe(false);
    expect(isConformingPurchaseOrderNumber("POL26112026-001", POL, "2026-11-26")).toBe(false);
  });

  test("a suffix number, a legacy PRO number, an old-format number, and no number do not conform", () => {
    expect(isConformingPurchaseOrderNumber("POL20260930005-A", POL, "2026-09-30")).toBe(false);
    expect(isConformingPurchaseOrderNumber("PRO20260827001", FOM, "2026-08-27")).toBe(false);
    expect(isConformingPurchaseOrderNumber("ALK120260506", POL, "2026-05-06")).toBe(false);
    expect(isConformingPurchaseOrderNumber("PO-202611-000124", POL, "2026-11-26")).toBe(false);
    expect(isConformingPurchaseOrderNumber(null, POL, "2026-11-26")).toBe(false);
  });
});

describe("PurchaseOrderNumberSeriesSchema (api.md → number_series)", () => {
  test("accepts a general and a fragrance series", () => {
    expect(PurchaseOrderNumberSeriesSchema.safeParse(POL).success).toBe(true);
    expect(PurchaseOrderNumberSeriesSchema.safeParse(FOM).success).toBe(true);
  });

  test("refuses a prefix that is not 3 uppercase letters, another format, and an extra key", () => {
    for (const value of [
      { prefix: "fom", format: "FRAGRANCE" },
      { prefix: "FO", format: "FRAGRANCE" },
      { prefix: "POL", format: "DAILY" },
      { prefix: "POL" },
      { prefix: "POL", format: "GENERAL", sample: "POL20261126001" },
    ]) {
      expect(PurchaseOrderNumberSeriesSchema.safeParse(value).success).toBe(false);
    }
  });
});

describe("RequestPurchaseOrderNumberChangeSchema (BR12, BR13)", () => {
  test("accepts AUTOMATIC and a MANUAL sequence from 001 to 999", () => {
    for (const value of [{ mode: "AUTOMATIC" }, { mode: "MANUAL", sequence: "001" }, { mode: "MANUAL", sequence: "030" }, { mode: "MANUAL", sequence: "999" }]) {
      expect(RequestPurchaseOrderNumberChangeSchema.safeParse(value).success).toBe(true);
    }
  });

  test("AC29: refuses a sequence that is not exactly 3 digits from 001 to 999", () => {
    for (const sequence of ["000", "0050", "50", "1000", "abc", " 05", 30, undefined]) {
      const parsed = RequestPurchaseOrderNumberChangeSchema.safeParse({ mode: "MANUAL", sequence });

      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues).toEqual([
        expect.objectContaining({ path: ["sequence"], message: PURCHASE_ORDER_NUMBER_SEQUENCE_MESSAGE }),
      ]);
    }
  });

  test("the sequence message is the agreed Indonesian text", () => {
    expect(PURCHASE_ORDER_NUMBER_SEQUENCE_MESSAGE).toBe("Urutan nomor PO: 3 digit, 001–999");
  });

  test("AC30: refuses an extra field in mode AUTOMATIC or MANUAL on the object itself", () => {
    for (const value of [
      { mode: "AUTOMATIC", prefix: "POL" },
      { mode: "AUTOMATIC", po_number: "POL20261126001" },
      { mode: "MANUAL", sequence: "030", prefix: "POL" },
      { mode: "MANUAL", sequence: "030", po_number: "POL20261126030" },
    ]) {
      const parsed = RequestPurchaseOrderNumberChangeSchema.safeParse(value);

      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues).toEqual([expect.objectContaining({ code: "unrecognized_keys", path: [] })]);
    }
  });

  test("refuses an unknown or a missing mode", () => {
    for (const value of [{ mode: "NEXT" }, { sequence: "030" }]) {
      expect(RequestPurchaseOrderNumberChangeSchema.safeParse(value).success).toBe(false);
    }
  });
});
