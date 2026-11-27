import { describe, expect, test } from "bun:test";
import {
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
    expect(RequestCreateFgItemSchema.safeParse({ ...fg, is_others: false }).success).toBe(false);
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

describe("item update (D12)", () => {
  test("the update carries the expected version", () => {
    expect(RequestUpdateFgItemSchema.safeParse(fg).success).toBe(false);
    expect(RequestUpdateFgItemSchema.parse({ ...fg, version: 3 }).version).toBe(3);
    expect(RequestUpdateRmItemSchema.safeParse({ ...rm, version: 0 }).success).toBe(false);
  });
  test("an update refuses a field of the other type", () => {
    expect(RequestUpdateRmItemSchema.safeParse({ ...rm, version: 1, size: 30 }).success).toBe(false);
    expect(RequestUpdateFgItemSchema.safeParse({ ...fg, version: 1, is_others: true }).success).toBe(false);
  });
});

describe("item list query", () => {
  test("defaults and URL strings", () => {
    const query = QueryItemSchema.parse({});
    expect(query).toMatchObject({ page: 1, take: 25, view: "main", sortBy: "updated_at", sortOrder: "desc" });
    const parsed = QueryItemSchema.parse({ page: "2", take: "50", category_id: "7", status: "ACTIVE", search: " abc " });
    expect(parsed).toMatchObject({ page: 2, take: 50, category_id: 7, status: "ACTIVE", search: "abc" });
  });
  test("refuses a take over 100, an unknown sort key, and an unknown view", () => {
    expect(QueryItemSchema.safeParse({ take: "101" }).success).toBe(false);
    expect(QueryItemSchema.safeParse({ sortBy: "code" }).success).toBe(false);
    expect(QueryItemSchema.safeParse({ view: "all" }).success).toBe(false);
  });
  test("refuses a page outside the list window (ADR 0013)", () => {
    expect(QueryItemSchema.safeParse({ page: "100000", take: "100" }).success).toBe(false);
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
    expect(RequestReportFgItemSchema.safeParse({ scope: "ALL", columns: ["is_others"] }).success).toBe(false);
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
    expect(ResponseCleanTrashItemSchema.parse({ count: 3 })).toEqual({ count: 3 });
    expect(ResponseBulkStatusItemSchema.parse({ count: 0 })).toEqual({ count: 0 });
  });
  test("a count must be a non-negative integer", () => {
    expect(ResponseCleanTrashItemSchema.safeParse({ count: -1 }).success).toBe(false);
    expect(ResponseBulkStatusItemSchema.safeParse({ count: 1.5 }).success).toBe(false);
    expect(ResponseBulkStatusItemSchema.safeParse({}).success).toBe(false);
  });
});
