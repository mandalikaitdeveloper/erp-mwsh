import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  BulkOthersItemSchema, QueryFgItemSchema, QueryRmItemSchema, RequestPrintFgItemSchema, RequestPrintRmItemSchema,
  ResponseBulkOthersItemSchema, ResponsePrintFgItemSchema, ResponsePrintRmItemSchema,
  BulkStatusItemSchema, QueryItemSchema, ResponseCleanTrashItemSchema, ResponseBulkStatusItemSchema, RequestCreateFgItemSchema, RequestCreateRmItemSchema,
  RequestReportFgItemSchema, RequestReportRmItemSchema, RequestUpdateFgItemSchema, RequestUpdateRmItemSchema, ResponseItemSchema, ResponseReportFgItemSchema, ResponseReportRmItemSchema,
  BulkPlanPurchaseItemSchema, ResponseBulkPlanPurchaseItemSchema, RequestCreateFgItemBodySchema, RequestUpdateFgItemBodySchema,
  ITEM_FG_REPORT_COLUMN_KEYS, ITEM_RM_REPORT_COLUMN_KEYS, ITEM_REQUIRED_REPORT_COLUMN_KEYS,
  QueryTrashFgItemSchema, RequestItemForecastChangeSchema,
} from "./item.schema.ts";

const fg = { sku: "A10M-GOR", name: "Gorgeous", category: "Perfume", unit: "Pcs", size: 30, gender: "UNISEX" };
const rm = { sku: "RM-001", name: "Ambroxan", category: "Aroma", unit: "Gram" };

describe("item SKU rule (BR4)", () => {
  test("AC6: a SKU that starts with a formula character is refused", () => {
    for (const sku of ["=SUM(A1)", "+1", "-1", "@x", "'x", "\tx", "\rx"]) {
      const result = RequestCreateFgItemSchema.safeParse({ ...fg, sku });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["sku"]);
    }
  });
  test("AC7: 101 characters are refused, 100 are accepted", () => {
    expect(RequestCreateRmItemSchema.safeParse({ ...rm, sku: "a".repeat(101) }).success).toBe(false);
    expect(RequestCreateRmItemSchema.safeParse({ ...rm, sku: "a".repeat(100) }).success).toBe(true);
  });
  test("a bad SKU yields one issue, not two", () => {
    for (const sku of ["=SUM(A1)", "\tx", "a".repeat(101), "   "]) {
      const result = RequestCreateRmItemSchema.safeParse({ ...rm, sku });
      expect(result.error?.issues.filter((issue) => issue.path[0] === "sku")).toHaveLength(1);
    }
  });
  test("the SKU is trimmed and must not be empty", () => {
    expect(RequestCreateRmItemSchema.parse({ ...rm, sku: "  RM-002  " }).sku).toBe("RM-002");
    expect(RequestCreateRmItemSchema.safeParse({ ...rm, sku: "   " }).success).toBe(false);
  });
});

describe("item create (BR5, BR6, BR7)", () => {
  test("an FG item needs a size and a gender; status defaults to ACTIVE", () => {
    expect(RequestCreateFgItemSchema.parse(fg).status).toBe("ACTIVE");
    expect(RequestCreateFgItemSchema.safeParse({ ...fg, size: undefined }).success).toBe(false);
    expect(RequestCreateFgItemSchema.safeParse({ ...fg, gender: undefined }).success).toBe(false);
  });
  test("AC2: an RM item with a size is refused with a field error", () => {
    const result = RequestCreateRmItemSchema.safeParse({ ...rm, size: 30 });
    expect(result.success).toBe(false);
  });
  test("an RM item with a gender is refused; an FG item with an RM field is refused", () => {
    expect(RequestCreateRmItemSchema.safeParse({ ...rm, gender: "MEN" }).success).toBe(false);
    expect(RequestCreateFgItemSchema.safeParse({ ...fg, min_stock: 1 }).success).toBe(false);
  });
  test("AC2a, BR6: Others is a common field; it defaults to false for FG and RM", () => {
    expect(RequestCreateFgItemSchema.parse(fg).is_others).toBe(false);
    expect(RequestCreateFgItemSchema.parse({ ...fg, is_others: true }).is_others).toBe(true);
    expect(RequestCreateRmItemSchema.parse({ ...rm, is_others: true }).is_others).toBe(true);
    expect(RequestCreateFgItemSchema.safeParse({ ...fg, is_others: "yes" }).success).toBe(false);
  });
  test("an item never takes a type or a version on create", () => {
    expect(RequestCreateRmItemSchema.safeParse({ ...rm, type: "FG" }).success).toBe(false);
    expect(RequestCreateRmItemSchema.safeParse({ ...rm, version: 1 }).success).toBe(false);
  });
  test("RM: Others defaults to false; min stock is not negative", () => {
    expect(RequestCreateRmItemSchema.parse(rm).is_others).toBe(false);
    expect(RequestCreateRmItemSchema.safeParse({ ...rm, min_stock: -1 }).success).toBe(false);
    expect(RequestCreateRmItemSchema.parse({ ...rm, min_stock: 2.5 }).min_stock).toBe(2.5);
  });
  test("status accepts only an ItemStatus value", () => {
    expect(RequestCreateRmItemSchema.safeParse({ ...rm, status: "PENDING" }).success).toBe(false);
    expect(RequestCreateRmItemSchema.parse({ ...rm, status: "DISCONTINUE" }).status).toBe("DISCONTINUE");
  });
});

const { sku: _fgSku, ...fgBody } = fg;
const { sku: _rmSku, ...rmBody } = rm;

describe("item update (D12, BR20)", () => {
  test("the update carries the expected version", () => {
    expect(RequestUpdateFgItemSchema.safeParse(fgBody).success).toBe(false);
    expect(RequestUpdateFgItemSchema.parse({ ...fgBody, version: 3 }).version).toBe(3);
    expect(RequestUpdateRmItemSchema.safeParse({ ...rmBody, version: 0 }).success).toBe(false);
  });
  test("an update refuses a field of the other type", () => {
    expect(RequestUpdateRmItemSchema.safeParse({ ...rmBody, version: 1, size: 30 }).success).toBe(false);
    expect(RequestUpdateFgItemSchema.safeParse({ ...fgBody, version: 1, min_stock: 1 }).success).toBe(false);
  });
  test("AC22, BR20: an update refuses a sku, even the same one", () => {
    for (const result of [
      RequestUpdateFgItemSchema.safeParse({ ...fgBody, sku: "GOR-31", version: 1 }),
      RequestUpdateRmItemSchema.safeParse({ ...rmBody, sku: "RM-001", version: 1 }),
    ]) {
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.code).toBe("unrecognized_keys");
    }
  });
  test("Others is part of the update for FG and RM", () => {
    expect(RequestUpdateFgItemSchema.parse({ ...fgBody, version: 1, is_others: true }).is_others).toBe(true);
    expect(RequestUpdateRmItemSchema.parse({ ...rmBody, version: 1 }).is_others).toBe(false);
  });
});

describe("item list query", () => {
  test("defaults and URL strings", () => {
    const query = QueryItemSchema.parse({});
    expect(query).toMatchObject({ page: 1, take: 25, view: "main", sortBy: "updated_at", sortOrder: "desc" });
    const parsed = QueryItemSchema.parse({ page: "2", take: "50", category_id: "7", status: "ACTIVE", search: " abc " });
    expect(parsed).toMatchObject({ page: 2, take: 50, category_id: 7, status: "ACTIVE", search: "abc" });
  });
  test("search holds at most 100 characters in the FG, RM, and base list queries (S22)", () => {
    for (const schema of [QueryItemSchema, QueryFgItemSchema, QueryRmItemSchema]) {
      expect(schema.safeParse({ search: "a".repeat(100) }).success).toBe(true);
      expect(schema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
    }
  });
  test("BR1: the FG and RM list queries take 1 to 500 and default to 25; 501 and 0 are refused", () => {
    for (const schema of [QueryItemSchema, QueryFgItemSchema, QueryRmItemSchema]) {
      expect(schema.parse({ take: "500" })).toMatchObject({ take: 500 });
      expect(schema.parse({})).toMatchObject({ take: 25 });
      expect(schema.safeParse({ take: "501" }).success).toBe(false);
      expect(schema.safeParse({ take: "0" }).success).toBe(false);
    }
  });
  test("refuses an unknown sort key and an unknown view", () => {
    expect(QueryItemSchema.safeParse({ sortBy: "code" }).success).toBe(false);
    expect(QueryItemSchema.safeParse({ view: "all" }).success).toBe(false);
  });
  test("refuses a page outside the list window (ADR 0013)", () => {
    expect(QueryItemSchema.safeParse({ page: "100000", take: "100" }).success).toBe(false);
    expect(QueryFgItemSchema.safeParse({ page: "100000", take: "100" }).success).toBe(false);
    expect(QueryRmItemSchema.safeParse({ page: "100000", take: "100" }).success).toBe(false);
  });
  test("BR27: unit, Others, and the category sort key", () => {
    for (const schema of [QueryFgItemSchema, QueryRmItemSchema]) {
      expect(schema.parse({ unit_id: "3", is_others: "true", sortBy: "category" })).toMatchObject({ unit_id: 3, is_others: true, sortBy: "category" });
      expect(schema.parse({ is_others: "false" }).is_others).toBe(false);
      expect(schema.safeParse({ is_others: "maybe" }).success).toBe(false);
      expect(schema.safeParse({ unit_id: "0" }).success).toBe(false);
    }
  });
  test("BR27: size and gender are FG only; the RM query refuses them", () => {
    expect(QueryFgItemSchema.parse({ size: "4", gender: "MEN" })).toMatchObject({ size: 4, gender: "MEN" });
    expect(QueryFgItemSchema.safeParse({ size: "0" }).success).toBe(false);
    expect(QueryFgItemSchema.safeParse({ size: "1.5" }).success).toBe(false);
    expect(QueryFgItemSchema.safeParse({ size_id: "4" }).success).toBe(false);
    expect(QueryFgItemSchema.safeParse({ gender: "ROBOT" }).success).toBe(false);
    expect(QueryRmItemSchema.safeParse({ size: "4" }).success).toBe(false);
    expect(QueryRmItemSchema.safeParse({ gender: "MEN" }).success).toBe(false);
  });
});

describe("bulk status and report", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  test("bulk status: 1 to 500 unique ids", () => {
    expect(BulkStatusItemSchema.safeParse({ ids: [id], status: "DISCONTINUE" }).success).toBe(true);
    expect(BulkStatusItemSchema.safeParse({ ids: [], status: "ACTIVE" }).success).toBe(false);
    const many = Array.from({ length: 501 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`);
    expect(BulkStatusItemSchema.safeParse({ ids: many, status: "ACTIVE" }).success).toBe(false);
    expect(BulkStatusItemSchema.safeParse({ ids: [id, id], status: "ACTIVE" }).success).toBe(false);
  });
  test("BR22: bulk Others takes 1 to 500 unique ids and a boolean; the response is a count", () => {
    expect(BulkOthersItemSchema.parse({ ids: [id], is_others: true })).toEqual({ ids: [id], is_others: true });
    expect(BulkOthersItemSchema.safeParse({ ids: [id] }).success).toBe(false);
    expect(BulkOthersItemSchema.safeParse({ ids: [], is_others: true }).success).toBe(false);
    expect(BulkOthersItemSchema.safeParse({ ids: [id, id], is_others: true }).success).toBe(false);
    expect(BulkOthersItemSchema.safeParse({ ids: [id], is_others: true, status: "ACTIVE" }).success).toBe(false);
    const many = Array.from({ length: 501 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`);
    expect(BulkOthersItemSchema.safeParse({ ids: many, is_others: false }).success).toBe(false);
    expect(ResponseBulkOthersItemSchema.parse({ count: 2 })).toEqual({ count: 2 });
    expect(ResponseBulkOthersItemSchema.safeParse({ count: -1 }).success).toBe(false);
  });
  test("BR25: print request and response follow the report contract, per type", () => {
    expect(RequestPrintFgItemSchema.safeParse({ scope: "ALL", columns: ["sku", "is_others"] }).success).toBe(true);
    expect(RequestPrintFgItemSchema.safeParse({ scope: "ALL", columns: ["min_stock"] }).success).toBe(false);
    expect(RequestPrintRmItemSchema.safeParse({ scope: "SELECTED", selected_ids: [id], columns: ["min_stock"] }).success).toBe(true);
    expect(RequestPrintRmItemSchema.safeParse({ scope: "SELECTED" }).success).toBe(false);
    expect(RequestPrintRmItemSchema.safeParse({ scope: "ALL", columns: ["size"] }).success).toBe(false);
    const report = (key: string) => ({ title: "t", columns: [{ key, label: key }], rows: [{ [key]: 1 }], total: 1 });
    expect(ResponsePrintFgItemSchema.safeParse(report("gender")).success).toBe(true);
    expect(ResponsePrintFgItemSchema.safeParse(report("min_stock")).success).toBe(false);
    expect(ResponsePrintRmItemSchema.safeParse(report("min_stock")).success).toBe(true);
    expect(ResponsePrintRmItemSchema.safeParse(report("size")).success).toBe(false);
  });
  test("report filters accept the BR27 list filters; FG only for size and gender", () => {
    expect(RequestReportFgItemSchema.safeParse({ scope: "ALL", query: { unit_id: 2, is_others: true, size: 3, gender: "MEN", sortBy: "category" } }).success).toBe(true);
    expect(RequestReportRmItemSchema.safeParse({ scope: "ALL", query: { unit_id: 2, is_others: true } }).success).toBe(true);
    expect(RequestReportRmItemSchema.safeParse({ scope: "ALL", query: { size: 3 } }).success).toBe(false);
  });
  test("BR25, BR12: both report queries take supplier_slug; FG also takes plan_purchase, RM refuses it", () => {
    const fgQuery = RequestReportFgItemSchema.safeParse({ scope: "ALL", query: { supplier_slug: " kaca-jaya ", plan_purchase: true } });
    expect(fgQuery.success).toBe(true);
    expect(fgQuery.data?.query?.supplier_slug).toBe("kaca-jaya");
    const rmQuery = RequestReportRmItemSchema.safeParse({ scope: "ALL", query: { supplier_slug: "kaca-jaya" } });
    expect(rmQuery.success).toBe(true);
    expect(rmQuery.data?.query?.supplier_slug).toBe("kaca-jaya");
    expect(RequestReportRmItemSchema.safeParse({ scope: "ALL", query: { plan_purchase: true } }).success).toBe(false);
    for (const schema of [RequestReportFgItemSchema, RequestReportRmItemSchema]) {
      expect(schema.safeParse({ scope: "ALL", query: { supplier_slug: "a".repeat(256) } }).success).toBe(false);
    }
  });
  test("report: scope ALL or SELECTED", () => {
    for (const schema of [RequestReportFgItemSchema, RequestReportRmItemSchema]) {
      expect(schema.safeParse({ scope: "ALL" }).success).toBe(true);
      expect(schema.safeParse({ scope: "SELECTED", selected_ids: [id] }).success).toBe(true);
      expect(schema.safeParse({ scope: "SELECTED" }).success).toBe(false);
    }
  });
  test("report columns split by type (BR6, N7): the other type's column is refused", () => {
    expect(RequestReportFgItemSchema.safeParse({ scope: "ALL", columns: ["sku", "size", "gender"] }).success).toBe(true);
    expect(RequestReportRmItemSchema.safeParse({ scope: "ALL", columns: ["sku", "min_stock", "is_others"] }).success).toBe(true);
    expect(RequestReportFgItemSchema.safeParse({ scope: "ALL", columns: ["sku", "min_stock"] }).success).toBe(false);
    expect(RequestReportFgItemSchema.safeParse({ scope: "ALL", columns: ["sku", "is_others"] }).success).toBe(true);
    expect(RequestReportRmItemSchema.safeParse({ scope: "ALL", columns: ["size"] }).success).toBe(false);
    expect(RequestReportRmItemSchema.safeParse({ scope: "ALL", columns: ["gender"] }).success).toBe(false);
  });
  test("forecast_group report column is FG only", () => {
    expect(RequestReportFgItemSchema.safeParse({ scope: "ALL", columns: ["sku", "forecast_group"] }).success).toBe(true);
    expect(RequestReportRmItemSchema.safeParse({ scope: "ALL", columns: ["sku", "forecast_group"] }).success).toBe(false);
  });
  test("S2B BR1, BR10: the report keys add the purchase keys after the slice 1 keys, in CSV order", () => {
    expect([...ITEM_FG_REPORT_COLUMN_KEYS]).toEqual([
      "sku", "name", "category", "unit", "status", "size", "gender", "is_others",
      "plan_purchase", "special_test_required", "supplier_code", "supplier_name", "unit_price", "currency", "min_buy", "lead_time",
      "forecast_group",
    ]);
    expect([...ITEM_RM_REPORT_COLUMN_KEYS]).toEqual([
      "sku", "name", "category", "unit", "status", "min_stock", "is_others", "special_test_required",
      "supplier_code", "supplier_name", "unit_price", "currency", "min_buy", "lead_time",
    ]);
  });
  test("BR7: a report body with description is refused with 400, for both types", () => {
    expect(RequestReportFgItemSchema.safeParse({ scope: "ALL", columns: ["sku", "description"] }).success).toBe(false);
    expect(RequestReportRmItemSchema.safeParse({ scope: "ALL", columns: ["sku", "description"] }).success).toBe(false);
  });
  test("BR5: the required report keys per type are the keys of the required CSV columns", () => {
    expect([...ITEM_REQUIRED_REPORT_COLUMN_KEYS.FG]).toEqual(["sku", "name", "category", "unit", "size", "gender"]);
    expect([...ITEM_REQUIRED_REPORT_COLUMN_KEYS.RM]).toEqual(["sku", "name", "category", "unit"]);
    for (const key of ITEM_REQUIRED_REPORT_COLUMN_KEYS.FG) expect(ITEM_FG_REPORT_COLUMN_KEYS as readonly string[]).toContain(key);
    for (const key of ITEM_REQUIRED_REPORT_COLUMN_KEYS.RM) expect(ITEM_RM_REPORT_COLUMN_KEYS as readonly string[]).toContain(key);
  });
  test("BR7: the create schemas keep description", () => {
    expect(RequestCreateRmItemSchema.parse({ ...rm, description: "Note" })).toMatchObject({ description: "Note" });
  });
  test("S2B: the report request and response accept the purchase keys; plan_purchase is FG only", () => {
    const purchase = ["supplier_code", "supplier_name", "unit_price", "currency", "min_buy", "lead_time"];
    for (const schema of [RequestReportFgItemSchema, RequestReportRmItemSchema]) {
      expect(schema.safeParse({ scope: "ALL", columns: purchase }).success).toBe(true);
    }
    expect(RequestReportFgItemSchema.safeParse({ scope: "ALL", columns: ["plan_purchase"] }).success).toBe(true);
    expect(RequestReportRmItemSchema.safeParse({ scope: "ALL", columns: ["plan_purchase"] }).success).toBe(false);
    const report = (key: string) => ({ title: "t", columns: [{ key, label: key }], rows: [{ [key]: 1 }], total: 1 });
    expect(ResponseReportFgItemSchema.safeParse(report("plan_purchase")).success).toBe(true);
    expect(ResponseReportRmItemSchema.safeParse(report("plan_purchase")).success).toBe(false);
    expect(ResponsePrintRmItemSchema.safeParse(report("supplier_name")).success).toBe(true);
  });
  test("report response refuses a column of the other type", () => {
    const report = (key: string) => ({ title: "t", columns: [{ key, label: key }], rows: [{ [key]: 1 }], total: 1 });
    expect(ResponseReportFgItemSchema.safeParse(report("size")).success).toBe(true);
    expect(ResponseReportFgItemSchema.safeParse(report("min_stock")).success).toBe(false);
    expect(ResponseReportRmItemSchema.safeParse(report("min_stock")).success).toBe(true);
    expect(ResponseReportRmItemSchema.safeParse(report("size")).success).toBe(false);
  });
});

describe("item response", () => {
  test("carries sku and version, no code or barcode", () => {
    const parsed = ResponseItemSchema.parse({
      id: "11111111-1111-4111-8111-111111111111", sku: "RM-001", type: "RM", name: "N",
      category: { id: 1, slug: "aroma", name: "Aroma" }, unit: "Gram", status: "ACTIVE", description: null,
      size: null, gender: null, min_stock: 1, is_others: false, version: 1, updated_by: null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted_at: null,
    });
    expect(parsed.version).toBe(1);
    expect("code" in parsed).toBe(false);
  });
});

describe("state action response bodies (plan 1 N7)", () => {
  test("clean trash and bulk status answer a count of items", () => {
    expect(ResponseCleanTrashItemSchema.parse({ count: 3, skipped: 0 })).toEqual({ count: 3, skipped: 0 });
    expect(ResponseBulkStatusItemSchema.parse({ count: 0 })).toEqual({ count: 0 });
  });
  test("BR13, N4: clean trash also reports how many items it skipped", () => {
    expect(ResponseCleanTrashItemSchema.parse({ count: 3, skipped: 2 })).toEqual({ count: 3, skipped: 2 });
    expect(ResponseCleanTrashItemSchema.safeParse({ count: 3 }).success).toBe(true);
    expect(ResponseCleanTrashItemSchema.safeParse({ count: 3, skipped: -1 }).success).toBe(false);
    expect(ResponseCleanTrashItemSchema.safeParse({ count: 3, skipped: 1.5 }).success).toBe(false);
  });
  test("a count must be a non-negative integer", () => {
    expect(ResponseCleanTrashItemSchema.safeParse({ count: -1 }).success).toBe(false);
    expect(ResponseBulkStatusItemSchema.safeParse({ count: 1.5 }).success).toBe(false);
    expect(ResponseBulkStatusItemSchema.safeParse({}).success).toBe(false);
  });
});

describe("item purchase data (S2: BR1, BR2, BR4, BR6, BR10)", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  // S2B BR9: a list with rows needs one preferred row; each fixture list holds one row, so the row is preferred.
  const supplier = (slug: string, isPreferred = true) => ({ supplier_slug: slug, unit_price: 10, currency: "IDR", is_preferred: isPreferred });

  test("BR1: FG create defaults plan_purchase to false and takes no suppliers by default", () => {
    const parsed = RequestCreateFgItemSchema.parse(fg);
    expect(parsed.plan_purchase).toBe(false);
    expect(parsed.suppliers).toBeUndefined();
  });
  test("FG create accepts plan_purchase true with supplier rows", () => {
    const parsed = RequestCreateFgItemSchema.parse({ ...fg, plan_purchase: true, suppliers: [supplier("kaca-jaya")] });
    expect(parsed.plan_purchase).toBe(true);
    expect(parsed.suppliers).toHaveLength(1);
  });
  test("BR6: the create Body schema refuses rows with plan_purchase off, on the suppliers path", () => {
    for (const body of [{ ...fg, suppliers: [supplier("a")] }, { ...fg, plan_purchase: false, suppliers: [supplier("a")] }]) {
      const result = RequestCreateFgItemBodySchema.safeParse(body);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["suppliers"]);
    }
    expect(RequestCreateFgItemBodySchema.safeParse({ ...fg, plan_purchase: false, suppliers: [] }).success).toBe(true);
    expect(RequestCreateFgItemBodySchema.safeParse({ ...fg, plan_purchase: true, suppliers: [supplier("a")] }).success).toBe(true);
    expect(RequestCreateFgItemBodySchema.parse(fg).plan_purchase).toBe(false);
  });
  test("L212: the plain FG request objects stay extendable for the web form", () => {
    expect(() => RequestCreateFgItemSchema.extend({ size: z.string(), gender: z.string() })).not.toThrow();
    expect(() => RequestUpdateFgItemSchema.extend({ size: z.string() })).not.toThrow();
    expect(RequestCreateFgItemSchema.extend({ size: z.string() }).safeParse({ ...fg, size: "30" }).success).toBe(true);
  });
  test("FG create refuses a non-boolean plan_purchase and 6 rows", () => {
    expect(RequestCreateFgItemSchema.safeParse({ ...fg, plan_purchase: "yes" }).success).toBe(false);
    const six = Array.from({ length: 6 }, (_, index) => supplier(`s-${index}`));
    expect(RequestCreateFgItemSchema.safeParse({ ...fg, plan_purchase: true, suppliers: six }).success).toBe(false);
  });
  test("FG update: plan_purchase has no default, so an omitted field stays omitted", () => {
    const parsed = RequestUpdateFgItemSchema.parse({ ...fgBody, version: 1 });
    expect("plan_purchase" in parsed).toBe(false);
    expect("suppliers" in parsed).toBe(false);
    expect(RequestUpdateFgItemSchema.parse({ ...fgBody, version: 1, plan_purchase: false }).plan_purchase).toBe(false);
  });
  test("BR6: the update Body schema refuses rows with plan_purchase false, on the suppliers path", () => {
    const result = RequestUpdateFgItemBodySchema.safeParse({ ...fgBody, version: 1, plan_purchase: false, suppliers: [supplier("a")] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["suppliers"]);
  });
  test("BR6: the update Body schema passes rows alone, or plan_purchase off with no rows", () => {
    expect(RequestUpdateFgItemBodySchema.safeParse({ ...fgBody, version: 1, suppliers: [supplier("a")] }).success).toBe(true);
    expect(RequestUpdateFgItemBodySchema.safeParse({ ...fgBody, version: 1, plan_purchase: false, suppliers: [] }).success).toBe(true);
    expect(RequestUpdateFgItemBodySchema.safeParse({ ...fgBody, version: 1, plan_purchase: true, suppliers: [supplier("a")] }).success).toBe(true);
    expect("plan_purchase" in RequestUpdateFgItemBodySchema.parse({ ...fgBody, version: 1 })).toBe(false);
  });
  test("the plain FG request objects carry no cross-field rule; the Body schemas add it", () => {
    expect(RequestCreateFgItemSchema.safeParse({ ...fg, suppliers: [supplier("a")] }).success).toBe(true);
    expect(RequestUpdateFgItemSchema.safeParse({ ...fgBody, version: 1, plan_purchase: false, suppliers: [supplier("a")] }).success).toBe(true);
  });
  test("AC2, BR1: RM create and update refuse plan_purchase; they accept suppliers", () => {
    for (const result of [
      RequestCreateRmItemSchema.safeParse({ ...rm, plan_purchase: true }),
      RequestCreateRmItemSchema.safeParse({ ...rm, plan_purchase: false }),
      RequestUpdateRmItemSchema.safeParse({ ...rmBody, version: 1, plan_purchase: true }),
    ]) {
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.code).toBe("unrecognized_keys");
    }
    expect(RequestCreateRmItemSchema.safeParse({ ...rm, suppliers: [supplier("a")] }).success).toBe(true);
    expect(RequestUpdateRmItemSchema.safeParse({ ...rmBody, version: 1, suppliers: [supplier("a")] }).success).toBe(true);
  });
  test("AC6, AC7, AC8: RM edit applies the supplier row rules", () => {
    const six = Array.from({ length: 6 }, (_, index) => supplier(`s-${index}`));
    const limit = RequestUpdateRmItemSchema.safeParse({ ...rmBody, version: 1, suppliers: six });
    expect(limit.error?.issues.map((issue) => issue.message)).toContain("Maksimal 5 supplier per item");
    const preferred = RequestUpdateRmItemSchema.safeParse({
      ...rmBody, version: 1, suppliers: [{ ...supplier("a"), is_preferred: true }, { ...supplier("b"), is_preferred: true }],
    });
    expect(preferred.error?.issues.map((issue) => issue.message)).toContain("Hanya satu supplier yang boleh preferred");
    const twice = RequestUpdateRmItemSchema.safeParse({ ...rmBody, version: 1, suppliers: [supplier("kaca-jaya"), supplier("kaca-jaya")] });
    expect(twice.error?.issues.find((issue) => issue.message === "Supplier sudah dipilih di baris lain")?.path).toEqual(["suppliers", 1, "supplier_slug"]);
  });
  test("N3: the response holds plan_purchase, suppliers, and can_edit_suppliers as optional fields", () => {
    const base = {
      id, sku: "GOR-30", type: "FG", name: "N", category: { id: 1, slug: "perfume", name: "Perfume" }, unit: "Pcs",
      status: "ACTIVE", description: null, size: 30, gender: "UNISEX", min_stock: null, is_others: false, version: 1,
      updated_by: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted_at: null,
    };
    const old = ResponseItemSchema.parse(base);
    expect(old.plan_purchase).toBeUndefined();
    expect(old.suppliers).toBeUndefined();
    expect(old.can_edit_suppliers).toBeUndefined();
    const parsed = ResponseItemSchema.parse({
      ...base, plan_purchase: true, can_edit_suppliers: false,
      suppliers: [{
        supplier_slug: "kaca-jaya", supplier_name: "PT Kaca Jaya", supplier_country: "Indonesia", supplier_source: "LOCAL",
        supplier_currency: "IDR", currency: "IDR", unit_price: 10, min_buy: null, lead_time: null, is_preferred: true,
      }],
    });
    expect(parsed.plan_purchase).toBe(true);
    expect(parsed.suppliers).toHaveLength(1);
    expect(parsed.can_edit_suppliers).toBe(false);
    expect(ResponseItemSchema.safeParse({ ...base, plan_purchase: "yes" }).success).toBe(false);
  });
  test("BR11, BR12: the FG list query takes supplier_slug and plan_purchase", () => {
    expect(QueryFgItemSchema.parse({ supplier_slug: " kaca-jaya ", plan_purchase: "true" })).toMatchObject({ supplier_slug: "kaca-jaya", plan_purchase: true });
    expect(QueryFgItemSchema.parse({ plan_purchase: "false" }).plan_purchase).toBe(false);
    expect(QueryFgItemSchema.safeParse({ plan_purchase: "maybe" }).success).toBe(false);
    expect(QueryFgItemSchema.safeParse({ supplier_slug: "a".repeat(256) }).success).toBe(false);
    expect(QueryFgItemSchema.safeParse({ supplier_slug: "a".repeat(255) }).success).toBe(true);
  });
  test("BR12, AC2: the RM list query takes supplier_slug and refuses plan_purchase", () => {
    expect(QueryRmItemSchema.parse({ supplier_slug: "kaca-jaya" }).supplier_slug).toBe("kaca-jaya");
    expect(QueryRmItemSchema.safeParse({ plan_purchase: "true" }).success).toBe(false);
  });
  test("BR10, AC20: bulk plan purchase takes 1 to 500 unique ids and a boolean", () => {
    expect(BulkPlanPurchaseItemSchema.parse({ ids: [id], plan_purchase: true })).toEqual({ ids: [id], plan_purchase: true });
    expect(BulkPlanPurchaseItemSchema.safeParse({ ids: [id] }).success).toBe(false);
    expect(BulkPlanPurchaseItemSchema.safeParse({ ids: [], plan_purchase: true }).success).toBe(false);
    expect(BulkPlanPurchaseItemSchema.safeParse({ ids: [id, id], plan_purchase: true }).success).toBe(false);
    expect(BulkPlanPurchaseItemSchema.safeParse({ ids: [id], plan_purchase: true, is_others: true }).success).toBe(false);
    const ids = (count: number) => Array.from({ length: count }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`);
    expect(BulkPlanPurchaseItemSchema.safeParse({ ids: ids(500), plan_purchase: false }).success).toBe(true);
    expect(BulkPlanPurchaseItemSchema.safeParse({ ids: ids(501), plan_purchase: false }).success).toBe(false);
    expect(ResponseBulkPlanPurchaseItemSchema.parse({ count: 2 })).toEqual({ count: 2 });
    expect(ResponseBulkPlanPurchaseItemSchema.safeParse({ count: -1 }).success).toBe(false);
  });
});

describe("production recipe additions (BR26, BR36)", () => {
  const itemBase = {
    id: "00000000-0000-4000-8000-000000000001", sku: "GOR-30", type: "FG", name: "N", category: { id: 1, slug: "perfume", name: "Perfume" }, unit: "Pcs",
    status: "ACTIVE", description: null, size: 30, gender: "UNISEX", min_stock: null, is_others: false, version: 1,
    updated_by: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted_at: null,
  };

  test("N3: the response holds recipe_line_count as an optional nullable integer", () => {
    expect(ResponseItemSchema.parse(itemBase).recipe_line_count).toBeUndefined();
    expect(ResponseItemSchema.parse({ ...itemBase, recipe_line_count: 0 }).recipe_line_count).toBe(0);
    expect(ResponseItemSchema.parse({ ...itemBase, recipe_line_count: 12 }).recipe_line_count).toBe(12);
    expect(ResponseItemSchema.parse({ ...itemBase, recipe_line_count: null }).recipe_line_count).toBeNull();
    expect(ResponseItemSchema.safeParse({ ...itemBase, recipe_line_count: -1 }).success).toBe(false);
    expect(ResponseItemSchema.safeParse({ ...itemBase, recipe_line_count: 1.5 }).success).toBe(false);
    expect(ResponseItemSchema.safeParse({ ...itemBase, recipe_line_count: "3" }).success).toBe(false);
  });

  test("AC82: a Trash request without delete_recipe needs no version, as before", () => {
    expect(QueryTrashFgItemSchema.parse({})).toEqual({ delete_recipe: false });
    expect(QueryTrashFgItemSchema.parse({ delete_recipe: "false" })).toEqual({ delete_recipe: false });
  });

  test("AC82: delete_recipe without version is refused with the issue on version", () => {
    const result = QueryTrashFgItemSchema.safeParse({ delete_recipe: "true" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["version"]);
  });

  test("AC82: version without delete_recipe is refused", () => {
    expect(QueryTrashFgItemSchema.safeParse({ version: "3" }).success).toBe(false);
    expect(QueryTrashFgItemSchema.safeParse({ delete_recipe: "false", version: "3" }).success).toBe(false);
  });

  test("BR36: delete_recipe with a version of 1 or more is accepted; the query strings convert", () => {
    expect(QueryTrashFgItemSchema.parse({ delete_recipe: "true", version: "3" })).toEqual({ delete_recipe: true, version: 3 });
    expect(QueryTrashFgItemSchema.parse({ delete_recipe: true, version: 1 })).toEqual({ delete_recipe: true, version: 1 });
  });

  test("BR36: a bad version, a bad boolean, and an unknown field are refused", () => {
    for (const version of ["0", "-1", "1.5", "abc"]) {
      expect(QueryTrashFgItemSchema.safeParse({ delete_recipe: "true", version }).success).toBe(false);
    }
    expect(QueryTrashFgItemSchema.safeParse({ delete_recipe: "maybe" }).success).toBe(false);
    expect(QueryTrashFgItemSchema.safeParse({ delete_recipe: "true", version: "1", extra: "x" }).success).toBe(false);
  });
});

describe("item unit conversion (unit-conversion BR7, BR14, BR16; N3)", () => {
  const unitConversionResponse = {
    id: "11111111-1111-4111-8111-111111111111", sku: "RM-001", type: "RM", name: "N",
    category: { id: 1, slug: "aroma", name: "Aroma" }, unit: "Gram", status: "ACTIVE", description: null,
    size: null, gender: null, min_stock: 1, is_others: false, version: 1, updated_by: null,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted_at: null,
  };

  test("the four request schemas accept a positive integer, null, or no unit_conversion_id", () => {
    const cases = [
      { schema: RequestCreateFgItemSchema, body: fg },
      { schema: RequestCreateRmItemSchema, body: rm },
      { schema: RequestUpdateFgItemSchema, body: { ...fgBody, version: 1 } },
      { schema: RequestUpdateRmItemSchema, body: { ...rmBody, version: 1 } },
    ];
    for (const { schema, body } of cases) {
      expect(schema.safeParse({ ...body, unit_conversion_id: 7 }).success).toBe(true);
      expect(schema.safeParse({ ...body, unit_conversion_id: null }).success).toBe(true);
      expect(schema.safeParse(body).success).toBe(true);
    }
  });

  test("N3: an omitted unit_conversion_id stays absent, null stays null (edit keeps or clears)", () => {
    expect("unit_conversion_id" in RequestUpdateRmItemSchema.parse({ ...rmBody, version: 1 })).toBe(false);
    expect("unit_conversion_id" in RequestCreateRmItemSchema.parse(rm)).toBe(false);
    expect(RequestUpdateRmItemSchema.parse({ ...rmBody, version: 1, unit_conversion_id: null }).unit_conversion_id).toBeNull();
    expect(RequestUpdateFgItemSchema.parse({ ...fgBody, version: 1, unit_conversion_id: 3 }).unit_conversion_id).toBe(3);
  });

  test("a zero, negative, fractional, or string unit_conversion_id is refused on the four schemas", () => {
    const bodies = [
      [RequestCreateFgItemSchema, fg], [RequestCreateRmItemSchema, rm],
      [RequestUpdateFgItemSchema, { ...fgBody, version: 1 }], [RequestUpdateRmItemSchema, { ...rmBody, version: 1 }],
    ] as const;
    for (const [schema, body] of bodies) {
      for (const unit_conversion_id of [0, -1, 1.5, "3"]) {
        const result = schema.safeParse({ ...body, unit_conversion_id });
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.path).toEqual(["unit_conversion_id"]);
      }
    }
  });

  test("the FG body schemas keep the plan purchase refinement with the new field", () => {
    expect(RequestCreateFgItemBodySchema.safeParse({ ...fg, unit_conversion_id: 2 }).success).toBe(true);
    expect(RequestUpdateFgItemBodySchema.safeParse({ ...fgBody, version: 1, unit_conversion_id: null }).success).toBe(true);
  });

  test("the response carries an optional unit_conversion (id, name) or null", () => {
    expect(ResponseItemSchema.parse(unitConversionResponse).unit_conversion).toBeUndefined();
    expect(ResponseItemSchema.parse({ ...unitConversionResponse, unit_conversion: null }).unit_conversion).toBeNull();
    expect(ResponseItemSchema.parse({ ...unitConversionResponse, unit_conversion: { id: 4, name: "Kertas" } }).unit_conversion)
      .toEqual({ id: 4, name: "Kertas" });
    expect(ResponseItemSchema.safeParse({ ...unitConversionResponse, unit_conversion: { id: 4 } }).success).toBe(false);
  });
});

describe("FG item request recipe (F2: BR27, BR50, BR51, BR55)", () => {
  const componentId = "11111111-1111-4111-8111-111111111111";
  const existingLine = { component_item_id: componentId, quantity: 2, use_size_calc: false };
  const newLine = (sku: string, name: string) => ({ new_item: { sku, name, category: "Botol", unit: "PCS" }, quantity: 1, use_size_calc: false });
  const withRecipe = (items: unknown[], extra: Record<string, unknown> = {}) => ({ ...fg, recipe: { description: "Resep", items }, ...extra });
  const updateWithRecipe = (items: unknown[], extra: Record<string, unknown> = {}) => ({ ...fgBody, version: 1, recipe: { items }, ...extra });

  test("a create or update without `recipe` stays valid", () => {
    expect(RequestCreateFgItemBodySchema.safeParse(fg).success).toBe(true);
    expect(RequestUpdateFgItemBodySchema.safeParse({ ...fgBody, version: 1 }).success).toBe(true);
  });
  test("a valid recipe with an existing and a new component is accepted", () => {
    const body = withRecipe([existingLine, newLine("BTL-NEW", "BOTOL BARU")]);
    const result = RequestCreateFgItemBodySchema.safeParse(body);
    expect(result.success).toBe(true);
    expect(RequestUpdateFgItemBodySchema.safeParse(updateWithRecipe([newLine("BTL-NEW", "BOTOL BARU")])).success).toBe(true);
  });
  test("the base request schemas accept `recipe` and stay extendable (L397)", () => {
    expect(RequestCreateFgItemSchema.safeParse(withRecipe([existingLine])).success).toBe(true);
    expect(RequestUpdateFgItemSchema.safeParse(updateWithRecipe([existingLine])).success).toBe(true);
    const extended = RequestCreateFgItemSchema.extend({ recipe: z.object({ rows: z.array(z.string()) }).optional() });
    expect(extended.safeParse({ ...fg, recipe: { rows: ["a"] } }).success).toBe(true);
  });
  test("AC110: a recipe with zero lines is refused", () => {
    for (const result of [
      RequestCreateFgItemBodySchema.safeParse(withRecipe([])),
      RequestUpdateFgItemBodySchema.safeParse(updateWithRecipe([])),
    ]) {
      expect(result.success).toBe(false);
      expect(result.error?.issues.some((issue) => issue.path.join(".") === "recipe.items")).toBe(true);
    }
  });
  test("a recipe holds at most 100 lines", () => {
    const lines = Array.from({ length: 101 }, () => existingLine);
    expect(RequestCreateFgItemBodySchema.safeParse(withRecipe(lines)).success).toBe(false);
  });
  test("AC112: a repeat new SKU is refused at the path of the second line", () => {
    const result = RequestCreateFgItemBodySchema.safeParse(withRecipe([newLine("BTL-NEW", "BOTOL A"), newLine("BTL-NEW", "BOTOL B")]));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["recipe.items.1.new_item.sku"]);
  });
  test("AC112: a repeat new name is refused, trimmed and case-insensitive", () => {
    const result = RequestUpdateFgItemBodySchema.safeParse(updateWithRecipe([newLine("BTL-1", "BOTOL BARU"), newLine("BTL-2", "  botol baru ")]));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["recipe.items.1.new_item.name"]);
  });
  test("a repeat existing component stays allowed (BR35)", () => {
    expect(RequestCreateFgItemBodySchema.safeParse(withRecipe([existingLine, existingLine])).success).toBe(true);
  });
  test("a new SKU equal to the FG SKU is refused on create", () => {
    const result = RequestCreateFgItemBodySchema.safeParse(withRecipe([newLine(fg.sku, "BOTOL BARU")]));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["recipe.items.0.new_item.sku"]);
  });
  test("AC113: a new line takes no `unit_id` and no `component_item_id`", () => {
    for (const extra of [{ unit_id: 3 }, { component_item_id: componentId }]) {
      expect(RequestCreateFgItemBodySchema.safeParse(withRecipe([{ ...newLine("BTL-NEW", "BOTOL BARU"), ...extra }])).success).toBe(false);
    }
  });
  test("an existing line keeps its optional `unit_id` (BR37)", () => {
    expect(RequestCreateFgItemBodySchema.safeParse(withRecipe([{ ...existingLine, unit_id: 3 }])).success).toBe(true);
    expect(RequestCreateFgItemBodySchema.safeParse(withRecipe([{ ...existingLine, extra: 1 }])).success).toBe(false);
  });
  test("AB25: extra fields on the new RM item are refused", () => {
    for (const extra of [{ suppliers: [] }, { unit_conversion_id: 1 }, { is_others: true }, { status: "ACTIVE" }, { min_stock: 1 }]) {
      const line = { ...newLine("BTL-NEW", "BOTOL BARU"), new_item: { ...newLine("BTL-NEW", "BOTOL BARU").new_item, ...extra } };
      expect(RequestCreateFgItemBodySchema.safeParse(withRecipe([line])).success).toBe(false);
    }
  });
  test("a new RM item needs SKU, name, category, and unit; the SKU follows the item SKU rule", () => {
    for (const patch of [{ sku: "" }, { sku: "=SUM(A1)" }, { name: "" }, { category: "" }, { unit: "" }]) {
      const line = { ...newLine("BTL-NEW", "BOTOL BARU"), new_item: { ...newLine("BTL-NEW", "BOTOL BARU").new_item, ...patch } };
      expect(RequestCreateFgItemBodySchema.safeParse(withRecipe([line])).success).toBe(false);
    }
  });
  test("AC119: `recipe` with the status NEW_LAUNCHING is refused at path `recipe`", () => {
    for (const result of [
      RequestCreateFgItemBodySchema.safeParse(withRecipe([existingLine], { status: "NEW_LAUNCHING" })),
      RequestUpdateFgItemBodySchema.safeParse(updateWithRecipe([existingLine], { status: "NEW_LAUNCHING" })),
    ]) {
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((issue) => issue.path.join("."))).toContain("recipe");
    }
    expect(RequestCreateFgItemBodySchema.safeParse({ ...fg, status: "NEW_LAUNCHING" }).success).toBe(true);
    expect(RequestCreateFgItemBodySchema.safeParse(withRecipe([existingLine], { status: "DISCONTINUE" })).success).toBe(true);
  });
  test("the recipe body takes no `version` and no extra field (S10)", () => {
    expect(RequestCreateFgItemBodySchema.safeParse({ ...fg, recipe: { items: [existingLine], version: 1 } }).success).toBe(false);
    expect(RequestCreateFgItemBodySchema.safeParse({ ...fg, recipe: { items: [existingLine], description: "x".repeat(501) } }).success).toBe(false);
    expect(RequestCreateFgItemBodySchema.safeParse({ ...fg, recipe: { items: [existingLine], description: null } }).success).toBe(true);
  });
});

describe("FG item forecast parameters (S8: BR6, BR12)", () => {
  const GROUP_ID = "3f2c8a14-7b6d-4e0a-9c55-1d2e3f4a5b6c";
  const forecast = { group: { id: GROUP_ID, version: 2, role: "MAIN_BOTTLE" as const }, z_value: 1.65, lead_time: 30, safety_percentage: 0 };

  test("create without `forecast` stays valid; with it, the group may be null", () => {
    expect(RequestCreateFgItemSchema.safeParse(fg).success).toBe(true);
    expect(RequestCreateFgItemSchema.parse({ ...fg, forecast }).forecast).toEqual(forecast);
    expect(RequestCreateFgItemSchema.parse({ ...fg, forecast: { ...forecast, group: null } }).forecast?.group).toBeNull();
    expect(RequestCreateFgItemBodySchema.safeParse({ ...fg, forecast }).success).toBe(true);
  });
  test("create defaults z value 1.65, lead time 30, and safety 0 inside `forecast`", () => {
    expect(RequestCreateFgItemSchema.parse({ ...fg, forecast: { group: null } }).forecast).toEqual({ group: null, z_value: 1.65, lead_time: 30, safety_percentage: 0 });
  });
  test("create ranges follow the old FG: z value above 0, lead time whole and not negative, safety 0 to 200", () => {
    const parse = (patch: object) => RequestCreateFgItemSchema.safeParse({ ...fg, forecast: { ...forecast, ...patch } }).success;
    expect(parse({ z_value: 0 })).toBe(false);
    expect(parse({ z_value: -1 })).toBe(false);
    expect(parse({ z_value: 0.01 })).toBe(true);
    expect(parse({ lead_time: -1 })).toBe(false);
    expect(parse({ lead_time: 1.5 })).toBe(false);
    expect(parse({ lead_time: 0 })).toBe(true);
    expect(parse({ safety_percentage: -0.01 })).toBe(false);
    expect(parse({ safety_percentage: 200.01 })).toBe(false);
    expect(parse({ safety_percentage: 200 })).toBe(true);
    expect(parse({ z_value: "1.65" })).toBe(false);
  });
  test("create refuses a group id that is not a uuid, an unknown field, and a flat forecast field", () => {
    expect(RequestCreateFgItemSchema.safeParse({ ...fg, forecast: { ...forecast, group: { ...forecast.group, id: "g1" } } }).success).toBe(false);
    expect(RequestCreateFgItemSchema.safeParse({ ...fg, forecast: { ...forecast, distribution_percentage: 10 } }).success).toBe(false);
    expect(RequestCreateFgItemSchema.safeParse({ ...fg, z_value: 1.65 }).success).toBe(false);
  });
  test("update takes `forecast_change` and optional parameters; absent stays absent", () => {
    const base = { name: "N", category: "C", unit: "U", size: 30, gender: "UNISEX", version: 1 };
    expect(RequestUpdateFgItemSchema.parse(base)).not.toHaveProperty("forecast_change");
    expect(RequestUpdateFgItemSchema.parse(base)).not.toHaveProperty("z_value");
    const change = { current: { id: GROUP_ID, version: 2 }, next: { id: GROUP_ID, version: 2, role: "MAIN_BOTTLE" } };
    expect(RequestUpdateFgItemSchema.parse({ ...base, forecast_change: change, z_value: 2, lead_time: 10, safety_percentage: 5 })).toMatchObject({ forecast_change: change, z_value: 2, lead_time: 10, safety_percentage: 5 });
    expect(RequestUpdateFgItemSchema.safeParse({ ...base, forecast_change: { current: null, next: null } }).success).toBe(true);
    expect(RequestUpdateFgItemBodySchema.safeParse({ ...base, forecast_change: change }).success).toBe(true);
  });
  test("update refuses a change with a stale same-group version, a bad shape, and out-of-range parameters", () => {
    const base = { name: "N", category: "C", unit: "U", size: 30, gender: "UNISEX", version: 1 };
    const sameGroup = { current: { id: GROUP_ID, version: 2 }, next: { id: GROUP_ID, version: 3, role: null } };
    expect(RequestUpdateFgItemSchema.safeParse({ ...base, forecast_change: sameGroup }).success).toBe(false);
    expect(RequestUpdateFgItemSchema.safeParse({ ...base, forecast_change: { current: null } }).success).toBe(false);
    expect(RequestUpdateFgItemSchema.safeParse({ ...base, forecast_change: { current: { id: GROUP_ID, version: 2, role: null }, next: null } }).success).toBe(false);
    expect(RequestUpdateFgItemSchema.safeParse({ ...base, z_value: 0 }).success).toBe(false);
    expect(RequestUpdateFgItemSchema.safeParse({ ...base, lead_time: -1 }).success).toBe(false);
    expect(RequestUpdateFgItemSchema.safeParse({ ...base, safety_percentage: 201 }).success).toBe(false);
  });
  test("an RM item refuses every forecast field (AC2)", () => {
    expect(RequestCreateRmItemSchema.safeParse({ ...rm, forecast }).success).toBe(false);
    expect(RequestUpdateRmItemSchema.safeParse({ name: "N", category: "C", unit: "U", version: 1, forecast_change: { current: null, next: null } }).success).toBe(false);
    expect(RequestUpdateRmItemSchema.safeParse({ name: "N", category: "C", unit: "U", version: 1, z_value: 1.65 }).success).toBe(false);
  });
  test("the response carries an optional `forecast` with the group name and role (L212)", () => {
    const base = {
      id: "11111111-1111-4111-8111-111111111111", sku: "GOR-30", type: "FG", name: "N", category: { id: 1, slug: "perfume", name: "Perfume" }, unit: "Pcs",
      status: "ACTIVE", description: null, size: 30, gender: "UNISEX", min_stock: null, is_others: false, version: 1, updated_by: null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted_at: null,
    };
    expect(ResponseItemSchema.parse(base)).not.toHaveProperty("forecast");
    const withGroup = { group: { id: GROUP_ID, name: "EDP", role: "MAIN_BOTTLE" as const }, z_value: 1.65, lead_time: 30, safety_percentage: 0 };
    expect(ResponseItemSchema.parse({ ...base, forecast: withGroup }).forecast).toEqual(withGroup);
    expect(ResponseItemSchema.parse({ ...base, forecast: { ...withGroup, group: null } }).forecast?.group).toBeNull();
    expect(ResponseItemSchema.safeParse({ ...base, forecast: { ...withGroup, group: { id: GROUP_ID, name: "EDP" } } }).success).toBe(false);
    expect(ResponseItemSchema.safeParse({ ...base, forecast: { ...withGroup, z_value: "1.65" } }).success).toBe(false);
  });
  test("the response refuses `forecast` on an RM item and keeps it on an FG item", () => {
    const base = {
      id: "11111111-1111-4111-8111-111111111111", sku: "RM-1", type: "RM", name: "N", category: { id: 1, slug: "bahan", name: "Bahan" }, unit: "Kg",
      status: "ACTIVE", description: null, size: null, gender: null, min_stock: null, is_others: false, version: 1, updated_by: null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted_at: null,
    };
    const withGroup = { group: null, z_value: 1.65, lead_time: 30, safety_percentage: 0 };
    expect(ResponseItemSchema.safeParse(base).success).toBe(true);
    expect(ResponseItemSchema.safeParse({ ...base, forecast: withGroup }).success).toBe(false);
    expect(ResponseItemSchema.safeParse({ ...base, type: "FG", forecast: withGroup }).success).toBe(true);
  });
  test("the FG list query filters by `forecast_group_id` (uuid or none); the RM query refuses it", () => {
    expect(QueryFgItemSchema.parse({ forecast_group_id: GROUP_ID }).forecast_group_id).toBe(GROUP_ID);
    expect(QueryFgItemSchema.parse({ forecast_group_id: "none" }).forecast_group_id).toBe("none");
    expect(QueryFgItemSchema.safeParse({ forecast_group_id: "g1" }).success).toBe(false);
    expect(QueryRmItemSchema.safeParse({ forecast_group_id: GROUP_ID }).success).toBe(false);
  });
});

// The change object moved here from the old FG grouping schema (S8 BR12, BR13). The cases are the old ones.
describe("RequestItemForecastChangeSchema", () => {
  const current = { id: "11111111-1111-4111-8111-111111111111", version: 2 };
  const next = { ...current, role: "MAIN_BOTTLE" };

  test.each([
    { current: null, next: null },
    { current: null, next },
    { current, next: null },
    { current, next },
    { current, next: { ...next, id: "22222222-2222-4222-8222-222222222222", version: 3 } },
    { current, next: { ...next, role: "VIAL" } },
    { current, next: { ...next, role: null } },
  ])("accepts explicit current/next boundaries: %j", (value) => {
    expect(RequestItemForecastChangeSchema.safeParse(value).success).toBe(true);
  });

  test.each([
    {}, { current }, { next }, null,
    { current, next, extra: true },
    { current: { ...current, extra: true }, next },
    { current, next: { ...next, extra: true } },
    { current: { ...current, id: "invalid" }, next },
    { current: { ...current, version: "2" }, next },
    { current: { ...current, version: 0 }, next },
    { current: { ...current, version: 1.5 }, next },
    { current, next: { ...next, version: "2" } },
    { current, next: { ...next, role: "INVALID" } },
    { current, next: { ...next, mirror_source_fg_slug: "fg-source" } },
    { current, next: { ...next, version: 3 } },
  ])("rejects malformed or inconsistent change: %j", (value) => {
    expect(RequestItemForecastChangeSchema.safeParse(value).success).toBe(false);
  });

  test("reports same-group version mismatch at next.version", () => {
    const result = RequestItemForecastChangeSchema.safeParse({ current, next: { ...next, version: 3 } });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["next", "version"]);
  });

  test.each([{}, { current, next, extra: true }, { current: { ...current, extra: true }, next },
    { current, next: { ...next, version: 0 } }, { current, next: { ...next, role: "INVALID" } },
    { current, next: { ...next, mirror_source_fg_slug: 1 } }])("uses Indonesian messages: %j", (value) => {
    const result = RequestItemForecastChangeSchema.safeParse(value);
    expect(result.success).toBe(false);
    if (!result.success) for (const issue of result.error.issues) {
      expect(issue.message).not.toMatch(/Invalid|Too small|Too big|Unrecognized|expected|received/);
    }
  });
});

describe("S9a FG item detail: Prodev membership (BR14, N2)", () => {
  test("prodev_projection is optional and nullable", () => {
    const shape = ResponseItemSchema.shape.prodev_projection;
    expect(shape.safeParse(undefined).success).toBe(true);
    expect(shape.safeParse(null).success).toBe(true);
    expect(shape.safeParse({ id: "00000000-0000-4000-8000-000000000001", name: "MAGNETISM" }).success).toBe(true);
  });
});

describe("special test required flag (qc special-test-required BR1, BR4; H06)", () => {
  const update = { name: "N", category: "C", unit: "Pcs", version: 1 };
  test("BR1: the four create and update schemas take an optional boolean; omitted stays undefined (service keeps or defaults)", () => {
    expect(RequestCreateRmItemSchema.parse({ ...rm, special_test_required: true }).special_test_required).toBe(true);
    expect(RequestCreateRmItemSchema.parse(rm).special_test_required).toBeUndefined();
    expect(RequestCreateFgItemSchema.parse({ ...fg, special_test_required: false }).special_test_required).toBe(false);
    expect(RequestCreateFgItemSchema.parse(fg).special_test_required).toBeUndefined();
    expect(RequestUpdateRmItemSchema.parse({ ...update, special_test_required: true }).special_test_required).toBe(true);
    expect(RequestUpdateRmItemSchema.parse(update).special_test_required).toBeUndefined();
    expect(RequestUpdateFgItemSchema.parse({ ...update, size: 30, gender: "UNISEX", special_test_required: true }).special_test_required).toBe(true);
    expect(RequestUpdateFgItemSchema.parse({ ...update, size: 30, gender: "UNISEX" }).special_test_required).toBeUndefined();
  });
  test("BR1: a non-boolean value is refused", () => {
    expect(RequestCreateRmItemSchema.safeParse({ ...rm, special_test_required: "yes" }).success).toBe(false);
    expect(RequestCreateFgItemSchema.safeParse({ ...fg, special_test_required: 1 }).success).toBe(false);
  });
  test("H06: the response field is optional and boolean", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const base = {
      id, sku: "RM-001", type: "RM", name: "N", category: { id: 1, slug: "aroma", name: "Aroma" }, unit: "Gram",
      status: "ACTIVE", description: null, size: null, gender: null, min_stock: null, is_others: false, version: 1,
      updated_by: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted_at: null,
    };
    expect(ResponseItemSchema.parse(base).special_test_required).toBeUndefined();
    expect(ResponseItemSchema.parse({ ...base, special_test_required: true }).special_test_required).toBe(true);
    expect(ResponseItemSchema.safeParse({ ...base, special_test_required: "yes" }).success).toBe(false);
  });
  test("BR4: the report keys list special_test_required after the Others and plan purchase keys", () => {
    expect(ITEM_FG_REPORT_COLUMN_KEYS.indexOf("special_test_required" as never)).toBe(ITEM_FG_REPORT_COLUMN_KEYS.indexOf("plan_purchase") + 1);
    expect(ITEM_RM_REPORT_COLUMN_KEYS.indexOf("special_test_required" as never)).toBe(ITEM_RM_REPORT_COLUMN_KEYS.indexOf("is_others") + 1);
    for (const schema of [RequestReportFgItemSchema, RequestReportRmItemSchema]) {
      expect(schema.safeParse({ scope: "ALL", columns: ["sku", "special_test_required"] }).success).toBe(true);
    }
    const report = (key: string) => ({ title: "t", columns: [{ key, label: key }], rows: [{ [key]: "Ya" }], total: 1 });
    expect(ResponseReportFgItemSchema.safeParse(report("special_test_required")).success).toBe(true);
    expect(ResponseReportRmItemSchema.safeParse(report("special_test_required")).success).toBe(true);
  });
});
