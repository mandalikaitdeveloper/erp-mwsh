import { describe, expect, test } from "bun:test";
import {
  DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS,
  DISCONTINUE_WORK_ORDER_SKIP_CODES,
  DISCONTINUE_MATERIAL_SORT_KEYS,
  ParamDiscontinueFgSchema,
  QueryDiscontinueFgSchema,
  QueryDiscontinueMaterialReportSchema,
  QueryDiscontinueMaterialSchema,
  QueryDiscontinuePeriodSchema,
  RequestDiscontinueAnchorSaveSchema,
  RequestDiscontinueMaterialReportSchema,
  RequestDiscontinueWorkOrderSaveSchema,
  ResponseDiscontinueAnchorResetSchema,
  ResponseDiscontinueFgSchema,
  ResponseDiscontinueLossSchema,
  ResponseDiscontinueMaterialSchema,
  ResponseDiscontinueWorkOrderSaveSchema,
} from "./discontinue.schema.ts";
import * as barrel from "./index.ts";

const KEY = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown) => schema.safeParse(value).success;

describe("period query (month 1-12, year 2000-2100)", () => {
  test("parses URL strings to numbers and bounds month and year", () => {
    expect(QueryDiscontinuePeriodSchema.parse({ month: "11", year: "2026" })).toEqual({ month: 11, year: 2026 });
    for (const period of [{ month: "0", year: "2026" }, { month: "13", year: "2026" }, { month: "11", year: "1999" }, { month: "11", year: "2101" }, { month: "1.5", year: "2026" }, { month: "x", year: "2026" }, { year: "2026" }, { month: "11" }]) {
      expect(ok(QueryDiscontinuePeriodSchema, period)).toBe(false);
    }
  });
});

describe("FG list query (BR1, D5 paged)", () => {
  const base = { month: "11", year: "2026" };

  test("defaults page 1, take 20, order asc", () => {
    expect(QueryDiscontinueFgSchema.parse(base)).toEqual({ month: 11, year: 2026, page: 1, take: 20, order: "asc" });
  });

  test("take is 1 to 500; page is positive", () => {
    expect(QueryDiscontinueFgSchema.parse({ ...base, take: "500" }).take).toBe(500);
    for (const patch of [{ take: "0" }, { take: "501" }, { page: "0" }, { page: "-1" }]) {
      expect(ok(QueryDiscontinueFgSchema, { ...base, ...patch })).toBe(false);
    }
  });

  test("sorts only by sku or name, asc or desc (D05)", () => {
    expect(QueryDiscontinueFgSchema.parse({ ...base, sortBy: "name", order: "desc" })).toMatchObject({ sortBy: "name", order: "desc" });
    for (const patch of [{ sortBy: "created_at" }, { sortBy: "id; DROP TABLE x" }, { order: "up" }]) {
      expect(ok(QueryDiscontinueFgSchema, { ...base, ...patch })).toBe(false);
    }
  });

  test("search is trimmed and at most 100 characters", () => {
    expect(QueryDiscontinueFgSchema.parse({ ...base, search: "  fg  " }).search).toBe("fg");
    expect(ok(QueryDiscontinueFgSchema, { ...base, search: "x".repeat(101) })).toBe(false);
  });
});

describe("FG param", () => {
  test("fg_item_id is an item UUID (S9b ID6)", () => {
    expect(ParamDiscontinueFgSchema.parse({ fg_item_id: "00000000-0000-4000-8000-000000000001" })).toEqual({ fg_item_id: "00000000-0000-4000-8000-000000000001" });
    expect(ok(ParamDiscontinueFgSchema, { fg_item_id: "" })).toBe(false);
    expect(ok(ParamDiscontinueFgSchema, { fg_item_id: "fg-a" })).toBe(false);
  });
});

describe("anchor save body (BR4, D2)", () => {
  const body = { fg_item_id: "00000000-0000-4000-8000-000000000001", month: 11, year: 2026, anchor_item_id: "00000000-0000-4000-8000-000000000002", quantity: 1250.5 };

  test("accepts a valid body", () => {
    expect(RequestDiscontinueAnchorSaveSchema.parse(body)).toEqual(body);
  });

  test("quantity is > 0 and <= 999,999,999 with at most 6 decimals (N10)", () => {
    for (const quantity of [0, -1, 999_999_999.5, 1_000_000_000, 0.0000001, 1.1234567, Number.NaN, Number.POSITIVE_INFINITY, "5"]) {
      expect(ok(RequestDiscontinueAnchorSaveSchema, { ...body, quantity })).toBe(false);
    }
    for (const quantity of [0.000001, 1.123456, 999_999_998.123456, 999_999_999]) {
      expect(ok(RequestDiscontinueAnchorSaveSchema, { ...body, quantity })).toBe(true);
    }
  });

  test("month 1-12 and year 2000-2100 as JSON numbers", () => {
    for (const patch of [{ month: 0 }, { month: 13 }, { month: "11" }, { year: 1999 }, { year: 2101 }, { year: 2026.5 }]) {
      expect(ok(RequestDiscontinueAnchorSaveSchema, { ...body, ...patch })).toBe(false);
    }
  });

  test("item ids are required UUIDs", () => {
    for (const patch of [{ fg_item_id: "" }, { fg_item_id: "fg-a" }, { anchor_item_id: "" }, { anchor_item_id: "rm-a" }]) {
      expect(ok(RequestDiscontinueAnchorSaveSchema, { ...body, ...patch })).toBe(false);
    }
  });

  test("is strict: the client cannot send created_by, the equivalent FG, or ids (S10)", () => {
    for (const extra of [{ created_by: "x" }, { equivalent_fg: 3 }, { fg_id: "id" }, { anchor_rm_id: "id" }, { fg_slug: "fg-a" }]) {
      expect(ok(RequestDiscontinueAnchorSaveSchema, { ...body, ...extra })).toBe(false);
    }
  });
});

describe("FG row response", () => {
  const row = {
    item_id: "00000000-0000-4000-8000-000000000001", sku: "FG-A", name: "FG A",
    anchor: { item_id: "00000000-0000-4000-8000-000000000002", sku: "RM-A", name: "RM A", uom: "KG", quantity: 100, equivalent_fg: 4, valid: true },
    recipe_materials: [{ item_id: "00000000-0000-4000-8000-000000000002", sku: "RM-A", name: "RM A", item_type: "RM", uom: "KG", effective_quantity: 25 }],
  };

  test("parses a row with and without an anchor", () => {
    expect(ResponseDiscontinueFgSchema.parse(row).anchor?.valid).toBe(true);
    expect(ResponseDiscontinueFgSchema.parse({ ...row, anchor: null }).anchor).toBeNull();
  });

  test("an invalid anchor keeps its quantity and reports equivalent_fg 0 (BR5)", () => {
    expect(ok(ResponseDiscontinueFgSchema, { ...row, anchor: { ...row.anchor, valid: false, equivalent_fg: 0 } })).toBe(true);
    expect(ok(ResponseDiscontinueFgSchema, { ...row, anchor: { ...row.anchor, equivalent_fg: -1 } })).toBe(false);
  });
});

describe("loss response (BR6, BR7)", () => {
  const lossRow = {
    item_id: "00000000-0000-4000-8000-000000000002", sku: "B-1", name: "RM A", item_type: "RM", uom: "KG",
    stock: 10, open_po: 5, need: 25, need_to_buy: 10, remaining: 0,
    unit_price: 1500, remaining_value: 0, purchase_value: 15000,
  };
  const loss = { rows: [lossRow], remaining_value: 0, purchase_value: 15000, missing_prices: 0, anchor_valid: true };

  test("parses rows and totals", () => {
    expect(ResponseDiscontinueLossSchema.parse(loss).rows).toHaveLength(1);
  });

  test("a loss row has no in_qc: stock is the live GOOD total with QC (S9b ID2)", () => {
    expect(ok(ResponseDiscontinueLossSchema, loss)).toBe(true);
    expect(ResponseDiscontinueLossSchema.parse({ ...loss, rows: [{ ...lossRow, in_qc: 4 }] }).rows[0]).not.toHaveProperty("in_qc");
  });

  test("a row without a price has null price and null values (BR7)", () => {
    const unpriced = { ...lossRow, unit_price: null, remaining_value: null, purchase_value: null };
    expect(ok(ResponseDiscontinueLossSchema, { ...loss, rows: [unpriced], missing_prices: 1 })).toBe(true);
  });

  test("quantities are non-negative", () => {
    for (const patch of [{ stock: -1 }, { need_to_buy: -1 }, { remaining: -1 }]) {
      expect(ok(ResponseDiscontinueLossSchema, { ...loss, rows: [{ ...lossRow, ...patch }] })).toBe(false);
    }
    expect(ok(ResponseDiscontinueLossSchema, { ...loss, missing_prices: -1 })).toBe(false);
  });
});

describe("anchor reset response", () => {
  test("is { reset: true }", () => {
    expect(ResponseDiscontinueAnchorResetSchema.parse({ reset: true })).toEqual({ reset: true });
    expect(ok(ResponseDiscontinueAnchorResetSchema, { reset: false })).toBe(false);
  });
});

describe("material list query (BR8, D5 paged)", () => {
  const base = { month: "11", year: "2026" };

  test("defaults page 1, take 20, order asc", () => {
    expect(QueryDiscontinueMaterialSchema.parse(base)).toEqual({ month: 11, year: 2026, page: 1, take: 20, order: "asc" });
  });

  test("sorts only by sku, name, total_need, or recommendation (D05)", () => {
    expect(ok(QueryDiscontinueMaterialSchema, { ...base, sortBy: "code" })).toBe(false);
    for (const sortBy of ["sku", "name", "total_need", "recommendation"]) {
      expect(ok(QueryDiscontinueMaterialSchema, { ...base, sortBy })).toBe(true);
    }
    expect(ok(QueryDiscontinueMaterialSchema, { ...base, sortBy: "stock" })).toBe(false);
  });

  test("take <= 500 and month is required", () => {
    expect(QueryDiscontinueMaterialSchema.parse({ ...base, take: "500" }).take).toBe(500);
    expect(ok(QueryDiscontinueMaterialSchema, { ...base, take: "501" })).toBe(false);
    expect(ok(QueryDiscontinueMaterialSchema, { year: "2026" })).toBe(false);
  });
});

describe("material row response (BR8)", () => {
  const row = {
    item_id: "00000000-0000-4000-8000-000000000002", sku: "RM-A", name: "RM A", item_type: "RM", uom: null,
    stock: 10, open_po: 0, total_need: 30.5, recommendation: 20.5,
    breakdown: [{ item_id: "00000000-0000-4000-8000-000000000001", sku: "FG-A", name: "FG A", need: 30.5 }],
    work_order: { id: 7, status: "DRAFT", quantity: 20.5, version: 2 },
  };

  test("parses a row with and without a Discontinue Work Order", () => {
    expect(ResponseDiscontinueMaterialSchema.parse(row).work_order?.id).toBe(7);
    expect(ResponseDiscontinueMaterialSchema.parse({ ...row, work_order: null }).work_order).toBeNull();
  });

  test("a material row has no in_qc (S9b ID2)", () => {
    expect(ResponseDiscontinueMaterialSchema.parse(row)).not.toHaveProperty("in_qc");
  });

  test("note is optional and nullable (rm-notes BR1, H06)", () => {
    const note = { text: "Cek MOQ", version: 2, updated_by: "a@b.c", updated_at: "2026-11-11T07:00:00.000Z" };
    expect(ResponseDiscontinueMaterialSchema.parse(row).note).toBeUndefined();
    expect(ResponseDiscontinueMaterialSchema.parse({ ...row, note: null }).note).toBeNull();
    expect(ResponseDiscontinueMaterialSchema.parse({ ...row, note }).note?.text).toBe("Cek MOQ");
    expect(ok(ResponseDiscontinueMaterialSchema, { ...row, note: "Cek MOQ" })).toBe(false);
  });

  test("the Work Order status is DRAFT or APPROVED", () => {
    expect(ok(ResponseDiscontinueMaterialSchema, { ...row, work_order: { ...row.work_order, status: "APPROVED" } })).toBe(true);
    expect(ok(ResponseDiscontinueMaterialSchema, { ...row, work_order: { ...row.work_order, status: "RESET" } })).toBe(false);
  });

  test("the recommendation is non-negative (BR8)", () => {
    expect(ok(ResponseDiscontinueMaterialSchema, { ...row, recommendation: -1 })).toBe(false);
  });
});

describe("Work Order save body (BR9, S11)", () => {
  const body = { month: 11, year: 2026, idempotency_key: KEY };

  test("accepts month, year, and a UUID idempotency_key", () => {
    expect(RequestDiscontinueWorkOrderSaveSchema.parse(body)).toEqual(body);
  });

  test("needs a UUID idempotency_key", () => {
    expect(ok(RequestDiscontinueWorkOrderSaveSchema, { month: 11, year: 2026 })).toBe(false);
    expect(ok(RequestDiscontinueWorkOrderSaveSchema, { ...body, idempotency_key: "abc" })).toBe(false);
  });

  test("bounds month and year", () => {
    for (const patch of [{ month: 0 }, { month: 13 }, { year: 1999 }, { year: 2101 }, { month: "11" }]) {
      expect(ok(RequestDiscontinueWorkOrderSaveSchema, { ...body, ...patch })).toBe(false);
    }
  });

  test("is strict: the client cannot send quantities or rows; the server recomputes them (S10)", () => {
    for (const extra of [{ rows: [] }, { quantity: 5 }, { item_id: "x" }, { status: "APPROVED" }]) {
      expect(ok(RequestDiscontinueWorkOrderSaveSchema, { ...body, ...extra })).toBe(false);
    }
  });
});

describe("Work Order save response (BR9)", () => {
  const result = { created: 1, updated: 2, deleted: 0, skipped: [{ item_id: "00000000-0000-4000-8000-000000000002", sku: "RM-A", code: "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS" }], replayed: false };

  test("parses counts, skipped rows with a code, and replayed", () => {
    expect(ResponseDiscontinueWorkOrderSaveSchema.parse(result).skipped).toHaveLength(1);
    expect(ResponseDiscontinueWorkOrderSaveSchema.parse({ ...result, replayed: true }).replayed).toBe(true);
  });

  test("skip codes are a closed list", () => {
    expect([...DISCONTINUE_WORK_ORDER_SKIP_CODES]).toEqual(["WORK_ORDER_APPROVED", "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS", "ITEM_PERIOD_FINALIZED"]);
    expect(ok(ResponseDiscontinueWorkOrderSaveSchema, { ...result, skipped: [{ item_id: "00000000-0000-4000-8000-000000000002", sku: "RM-A", code: "OTHER" }] })).toBe(false);
  });

  test("counts are non-negative integers", () => {
    expect(ok(ResponseDiscontinueWorkOrderSaveSchema, { ...result, created: -1 })).toBe(false);
    expect(ok(ResponseDiscontinueWorkOrderSaveSchema, { ...result, updated: 1.5 })).toBe(false);
  });
});

describe("material report request (BR12, S18)", () => {
  const query = { month: 11, year: 2026 };

  test("ALL takes the filter and sort query without page or take", () => {
    expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "ALL", query })).toBe(true);
    expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "ALL", query: { ...query, search: "rm", sortBy: "recommendation", order: "desc" } })).toBe(true);
    for (const extra of [{ page: 1 }, { take: 20 }, { visibleColumns: "code" }]) {
      expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "ALL", query: { ...query, ...extra } })).toBe(false);
    }
  });

  test("both scopes need the query, because the period picks the material view", () => {
    expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "ALL" })).toBe(false);
    expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "SELECTED", selected_ids: ["00000000-0000-4000-8000-000000000002"] })).toBe(false);
  });

  test("the report query needs month and year as JSON numbers", () => {
    expect(ok(QueryDiscontinueMaterialReportSchema, { year: 2026 })).toBe(false);
    expect(ok(QueryDiscontinueMaterialReportSchema, { month: "11", year: 2026 })).toBe(false);
    expect(ok(QueryDiscontinueMaterialReportSchema, { ...query, sortBy: "stock" })).toBe(false);
  });

  test("SELECTED takes 1 or more unique item UUIDs (S9b BR14)", () => {
    expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "SELECTED", query, selected_ids: ["00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000003"] })).toBe(true);
    expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "SELECTED", query, selected_ids: [] })).toBe(false);
    expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "SELECTED", query, selected_ids: ["00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000002"] })).toBe(false);
    expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "ALL", query, selected_ids: ["00000000-0000-4000-8000-000000000002"] })).toBe(false);
  });

  test("columns come from DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS and are unique", () => {
    expect(DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS).toContain("recommendation");
    expect(DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS.indexOf("open_po")).toBe(DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS.indexOf("stock") + 1);
    expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "ALL", query, columns: ["sku", "in_qc"] })).toBe(false);
    // rm-notes A1: the "Catatan" column of the material CSV, last in the display order.
    expect(DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS.at(-1)).toBe("note");
    expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "ALL", query, columns: ["sku", "recommendation"] })).toBe(true);
    expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "ALL", query, columns: ["unknown"] })).toBe(false);
    expect(ok(RequestDiscontinueMaterialReportSchema, { scope: "ALL", query, columns: ["sku", "sku"] })).toBe(false);
  });
});

describe("barrel", () => {
  test("index.ts re-exports the contract", () => {
    expect(barrel.RequestDiscontinueAnchorSaveSchema).toBe(RequestDiscontinueAnchorSaveSchema);
    expect(barrel.RequestDiscontinueMaterialReportSchema).toBe(RequestDiscontinueMaterialReportSchema);
  });
});

describe("anchor quantity decimal message (BR10, AC16)", () => {
  const body = { fg_item_id: "00000000-0000-4000-8000-000000000001", month: 11, year: 2026, anchor_item_id: "00000000-0000-4000-8000-000000000002", quantity: 1 };

  test("refuses one decimal too many with the same message and accepts six decimals", () => {
    const tooLong = RequestDiscontinueAnchorSaveSchema.safeParse({ ...body, quantity: 1.1234567 });
    expect(tooLong.error?.issues.map((issue) => issue.message)).toContain("Kuantitas maksimal 6 angka desimal");
    expect(RequestDiscontinueAnchorSaveSchema.safeParse({ ...body, quantity: 1.123456 }).success).toBe(true);
  });
});

describe("S9b discontinue contract on items (BR4, BR14, ID2, ID6)", () => {
  const FG = "00000000-0000-4000-8000-000000000001";
  const MAT = "00000000-0000-4000-8000-000000000002";
  test("the FG item is a path param and the anchor body names items by id", () => {
    expect(ParamDiscontinueFgSchema.safeParse({ fg_item_id: FG }).success).toBe(true);
    expect(ParamDiscontinueFgSchema.safeParse({ fg_slug: "x" }).success).toBe(false);
    expect(RequestDiscontinueAnchorSaveSchema.safeParse({ fg_item_id: FG, anchor_item_id: MAT, month: 1, year: 2027, quantity: 10 }).success).toBe(true);
    expect(RequestDiscontinueAnchorSaveSchema.safeParse({ fg_slug: "x", anchor_rm_slug: "y", month: 1, year: 2027, quantity: 10 }).success).toBe(false);
  });
  test("an FG row carries the anchor with sku, uom, equivalent_fg, valid and the recipe materials", () => {
    const row = {
      item_id: FG, sku: "KTP-X", name: "Kertas Tester",
      anchor: { item_id: MAT, sku: "KA-0.6MM", name: "Kertas Absorb", uom: "KG", quantity: 10, equivalent_fg: 2320, valid: true },
      recipe_materials: [{ item_id: MAT, sku: "KA-0.6MM", name: "Kertas Absorb", item_type: "RM", uom: "KG", effective_quantity: 0.0043 }],
    };
    expect(ResponseDiscontinueFgSchema.safeParse(row).success).toBe(true);
  });
  test("loss and material rows have no in_qc and name items by id (ID2)", () => {
    const material = { item_id: MAT, sku: "KA-0.6MM", name: "Kertas Absorb", item_type: "RM", uom: "KG", stock: 1, open_po: 0, total_need: 2, recommendation: 1, breakdown: [{ item_id: FG, sku: "KTP-X", name: "Kertas Tester", need: 2 }], work_order: null };
    expect(ResponseDiscontinueMaterialSchema.safeParse(material).success).toBe(true);
    expect(ResponseDiscontinueMaterialSchema.parse({ ...material, in_qc: 3 })).not.toHaveProperty("in_qc");
  });
  test("skip codes and report keys use items (BR9, BR14)", () => {
    expect(DISCONTINUE_WORK_ORDER_SKIP_CODES).toContain("ITEM_PERIOD_FINALIZED");
    expect(DISCONTINUE_WORK_ORDER_SKIP_CODES).not.toContain("RM_PERIOD_FINALIZED");
    expect(DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS.slice(0, 2)).toEqual(["sku", "name"]);
    expect(DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS).not.toContain("in_qc");
    expect(DISCONTINUE_MATERIAL_SORT_KEYS).toEqual(["sku", "name", "total_need", "recommendation"]);
    expect(ResponseDiscontinueWorkOrderSaveSchema.safeParse({ created: 0, updated: 0, deleted: 0, skipped: [{ item_id: MAT, sku: "KA-0.6MM", code: "ITEM_PERIOD_FINALIZED" }], replayed: false }).success).toBe(true);
  });
  test("report selected ids are item UUIDs", () => {
    const base = { scope: "SELECTED", query: { month: 1, year: 2027 }, columns: ["sku"] };
    expect(RequestDiscontinueMaterialReportSchema.safeParse({ ...base, selected_ids: [MAT] }).success).toBe(true);
    expect(RequestDiscontinueMaterialReportSchema.safeParse({ ...base, selected_ids: ["rm-slug"] }).success).toBe(false);
  });
});

describe("material Priority (recommendation-approval BR2, api.md → Changed behavior)", () => {
  const row = {
    item_id: "00000000-0000-4000-8000-000000000002", sku: "RM-A", name: "RM A", item_type: "RM", uom: null,
    stock: 10, open_po: 0, total_need: 30.5, recommendation: 20.5,
    breakdown: [{ item_id: "00000000-0000-4000-8000-000000000001", sku: "FG-A", name: "FG A", need: 30.5 }],
    work_order: { id: 7, status: "DRAFT", quantity: 20.5, version: 2 },
  };

  test("the list query keeps priority and refuses a value outside the enum", () => {
    expect(QueryDiscontinueMaterialSchema.parse({ month: "1", year: "2027", priority: "PRIORITY" }).priority).toBe("PRIORITY");
    expect(ok(QueryDiscontinueMaterialSchema, { month: "1", year: "2027", priority: "HIGH" })).toBe(false);
    expect(QueryDiscontinueMaterialSchema.parse({ month: "1", year: "2027" })).not.toHaveProperty("priority");
  });

  test("the row keeps work_order_priority and has_allocation with their values, false included", () => {
    const parsed = ResponseDiscontinueMaterialSchema.parse({ ...row, work_order_priority: "NON_PRIORITY", has_allocation: false });
    expect(parsed.work_order_priority).toBe("NON_PRIORITY");
    expect(parsed.has_allocation).toBe(false);
    expect(ResponseDiscontinueMaterialSchema.parse({ ...row, work_order: null, work_order_priority: null, has_allocation: false }).work_order_priority).toBeNull();
  });

  test("an old row without the two fields still parses; a wrong Priority is refused", () => {
    const parsed = ResponseDiscontinueMaterialSchema.parse(row);
    expect(parsed).not.toHaveProperty("work_order_priority");
    expect(parsed).not.toHaveProperty("has_allocation");
    expect(ok(ResponseDiscontinueMaterialSchema, { ...row, work_order_priority: "HIGH" })).toBe(false);
  });

  test("the material report query keeps priority and refuses a value outside the enum (R3-R1-F10)", () => {
    expect(QueryDiscontinueMaterialReportSchema.parse({ month: 1, year: 2027, priority: "PRIORITY" }).priority).toBe("PRIORITY");
    expect(QueryDiscontinueMaterialReportSchema.parse({ month: 1, year: 2027, priority: "NON_PRIORITY" }).priority).toBe("NON_PRIORITY");
    expect(ok(QueryDiscontinueMaterialReportSchema, { month: 1, year: 2027, priority: "HIGH" })).toBe(false);
    expect(QueryDiscontinueMaterialReportSchema.parse({ month: 1, year: 2027 })).not.toHaveProperty("priority");
    expect(RequestDiscontinueMaterialReportSchema.parse({ scope: "ALL", query: { month: 1, year: 2027, priority: "PRIORITY" } }).query?.priority).toBe("PRIORITY");
  });

  test("the report column keys hold work_order_priority after work_order_quantity; note stays last", () => {
    expect([...DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS]).toEqual([
      "sku", "name", "uom", "stock", "open_po", "total_need", "recommendation",
      "work_order_status", "work_order_quantity", "work_order_priority", "note",
    ]);
  });
});
