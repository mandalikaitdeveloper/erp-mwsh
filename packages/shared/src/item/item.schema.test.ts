import { describe, expect, test } from "bun:test";
import {
  BulkOthersItemSchema, QueryFgItemSchema, QueryRmItemSchema, RequestPrintFgItemSchema, RequestPrintRmItemSchema,
  ResponseBulkOthersItemSchema, ResponsePrintFgItemSchema, ResponsePrintRmItemSchema,
  BulkStatusItemSchema, QueryItemSchema, ResponseCleanTrashItemSchema, ResponseBulkStatusItemSchema, RequestCreateFgItemSchema, RequestCreateRmItemSchema,
  RequestReportFgItemSchema, RequestReportRmItemSchema, RequestUpdateFgItemSchema, RequestUpdateRmItemSchema, ResponseItemSchema, ResponseReportFgItemSchema, ResponseReportRmItemSchema,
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
  test("refuses a take over 100, an unknown sort key, and an unknown view", () => {
    expect(QueryItemSchema.safeParse({ take: "101" }).success).toBe(false);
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
