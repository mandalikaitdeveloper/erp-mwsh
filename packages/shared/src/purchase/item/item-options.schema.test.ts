import { describe, expect, test } from "bun:test";
import {
  ITEM_OPTIONS_MAX_TAKE,
  QueryItemOptionsSchema,
  ResponseItemOptionSchema,
} from "./item-options.schema.js";

describe("PO line picker query (IM15)", () => {
  test("defaults to 25 and trims the search", () => {
    expect(QueryItemOptionsSchema.parse({})).toEqual({ take: 25 });
    expect(QueryItemOptionsSchema.parse({ search: "  atomizer ", supplier_slug: "sup-a", take: "10" })).toEqual({
      search: "atomizer", supplier_slug: "sup-a", take: 10,
    });
  });

  test("caps take and refuses unknown keys", () => {
    expect(QueryItemOptionsSchema.safeParse({ take: String(ITEM_OPTIONS_MAX_TAKE + 1) }).success).toBe(false);
    expect(QueryItemOptionsSchema.safeParse({ take: "0" }).success).toBe(false);
    expect(QueryItemOptionsSchema.safeParse({ page: "2" }).success).toBe(false);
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
