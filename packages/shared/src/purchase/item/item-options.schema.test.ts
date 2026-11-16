import { describe, expect, test } from "bun:test";
import {
  ITEM_OPTIONS_MAX_TAKE,
  QueryItemOptionsSchema,
  ResponseItemOptionSchema,
  ResponseItemOptionsSchema,
} from "./item-options.schema.js";

describe("PO line picker query (IM15, api.md)", () => {
  test("defaults to page 1 and take 25 and trims the search", () => {
    expect(QueryItemOptionsSchema.parse({})).toEqual({ page: 1, take: 25 });
    expect(QueryItemOptionsSchema.parse({ search: "  atomizer ", supplier_slug: "sup-a", page: "2", take: "10" })).toEqual({
      search: "atomizer", supplier_slug: "sup-a", page: 2, take: 10,
    });
  });

  test("take is capped at 100 and page starts at 1", () => {
    expect(ITEM_OPTIONS_MAX_TAKE).toBe(100);
    expect(QueryItemOptionsSchema.parse({ take: "100" }).take).toBe(100);
    expect(QueryItemOptionsSchema.safeParse({ take: "101" }).success).toBe(false);
    expect(QueryItemOptionsSchema.safeParse({ take: "0" }).success).toBe(false);
    expect(QueryItemOptionsSchema.safeParse({ page: "0" }).success).toBe(false);
    expect(QueryItemOptionsSchema.safeParse({ page: "1.5" }).success).toBe(false);
  });

  test("refuses an unknown key and a long search", () => {
    expect(QueryItemOptionsSchema.safeParse({ sortBy: "name" }).success).toBe(false);
    expect(QueryItemOptionsSchema.safeParse({ search: "x".repeat(101) }).success).toBe(false);
  });
});

describe("PO line picker paged response", () => {
  const row = { slug: "atomizer", sku: "ATM-5", name: "Atomizer 5ml", unit: null, item_kind: "GENERAL", roles: [], suppliers: [] };

  test("uses the PaginatedResponse envelope", () => {
    const parsed = ResponseItemOptionsSchema.parse({ items: [row], total: 1, page: 1, take: 25, query: { page: 1, take: 25 } });
    expect(parsed.items).toHaveLength(1);
    expect(ResponseItemOptionsSchema.safeParse([row]).success).toBe(false);
    expect(ResponseItemOptionsSchema.safeParse({ items: [row], total: -1, page: 1, take: 25, query: { page: 1, take: 25 } }).success).toBe(false);
  });
});

describe("PO line picker response", () => {
  const option = {
    slug: "atomizer", sku: "ATM-5", name: "Atomizer 5ml", unit: "PCS", item_kind: "ROLE", roles: ["FG", "RM"],
    suppliers: [{ supplier_slug: "sup-a", supplier_name: "Sup A", currency: "IDR", unit_price: 1500, is_preferred: true, lead_time: 7 }],
  };

  test("a role item and a general item both parse", () => {
    expect(ResponseItemOptionSchema.safeParse(option).success).toBe(true);
    expect(ResponseItemOptionSchema.safeParse({ ...option, item_kind: "GENERAL", roles: [], suppliers: [] }).success).toBe(true);
  });

  test("refuses an unknown kind, a duplicate role, and a stray key", () => {
    expect(ResponseItemOptionSchema.safeParse({ ...option, item_kind: "FG" }).success).toBe(false);
    expect(ResponseItemOptionSchema.safeParse({ ...option, roles: ["FG", "FG"] }).success).toBe(false);
    expect(ResponseItemOptionSchema.safeParse({ ...option, status: "ACTIVE" }).success).toBe(false);
  });
});
