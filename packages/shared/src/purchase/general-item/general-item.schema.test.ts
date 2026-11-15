import { describe, expect, test } from "bun:test";
import {
  GENERAL_ITEM_SORT_KEYS,
  GENERAL_ITEM_STATUS,
  ParamGeneralItemSchema,
  QueryGeneralItemSchema,
  RequestGeneralItemSchema,
  RequestGeneralItemStatusSchema,
  RequestGeneralItemSuppliersSchema,
  ResponseGeneralItemSchema,
  type ResponseGeneralItemDTO,
} from "./general-item.schema.js";

const body = { sku: " MSN-01 ", name: " Mesin Press ", unit: "PCS", category: "Mesin" };

describe("general item request (IM24, IM27)", () => {
  test("trims and defaults the status to ACTIVE", () => {
    expect(RequestGeneralItemSchema.parse(body)).toEqual({
      sku: "MSN-01", name: "Mesin Press", unit: "PCS", category: "Mesin", status: "ACTIVE",
    });
  });

  test("refuses NEW_LAUNCHING and the removed statuses", () => {
    expect([...GENERAL_ITEM_STATUS]).toEqual(["ACTIVE", "DISCONTINUE"]);
    expect(RequestGeneralItemSchema.safeParse({ ...body, status: "DISCONTINUE" }).success).toBe(true);
    expect(RequestGeneralItemSchema.safeParse({ ...body, status: "NEW_LAUNCHING" }).success).toBe(false);
    expect(RequestGeneralItemSchema.safeParse({ ...body, status: "FAVOURITE" }).success).toBe(false);
    expect(RequestGeneralItemStatusSchema.safeParse({ status: "NEW_LAUNCHING" }).success).toBe(false);
    expect(RequestGeneralItemStatusSchema.safeParse({ status: "DISCONTINUE" }).success).toBe(true);
  });

  test("requires sku, name, and unit; refuses role fields", () => {
    expect(RequestGeneralItemSchema.safeParse({ ...body, sku: "" }).success).toBe(false);
    expect(RequestGeneralItemSchema.safeParse({ ...body, sku: "=cmd" }).success).toBe(false);
    expect(RequestGeneralItemSchema.safeParse({ ...body, name: " " }).success).toBe(false);
    expect(RequestGeneralItemSchema.safeParse({ ...body, unit: "" }).success).toBe(false);
    expect(RequestGeneralItemSchema.safeParse({ ...body, roles: ["RM"] }).success).toBe(false);
    expect(RequestGeneralItemSchema.safeParse({ ...body, min_stock: 1 }).success).toBe(false);
  });

  test("supplier rows reuse the RM supplier rows", () => {
    const row = { supplier_slug: "sup-a", unit_price: 10, currency: "IDR", is_preferred: true };
    expect(RequestGeneralItemSuppliersSchema.safeParse({ suppliers: [row] }).success).toBe(true);
    expect(RequestGeneralItemSuppliersSchema.safeParse({ suppliers: [row, { ...row, supplier_slug: "sup-b" }] }).success).toBe(false);
  });
});

describe("general item query, param, and response", () => {
  test("pages by 25 and sorts by known keys", () => {
    const parsed = QueryGeneralItemSchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.take).toBe(25);
    expect(GENERAL_ITEM_SORT_KEYS).toContain("sku");
    expect(QueryGeneralItemSchema.safeParse({ sortBy: "price" }).success).toBe(false);
    expect(QueryGeneralItemSchema.safeParse({ take: "101" }).success).toBe(false);
    expect(QueryGeneralItemSchema.parse({ trash: "true", status: "DISCONTINUE" })).toMatchObject({ trash: true, status: "DISCONTINUE" });
    expect(QueryGeneralItemSchema.safeParse({ trash: "yes" }).success).toBe(false);
  });

  test("the param takes a slug", () => {
    expect(ParamGeneralItemSchema.safeParse({ slug: "msn-01" }).success).toBe(true);
    expect(ParamGeneralItemSchema.safeParse({ slug: "" }).success).toBe(false);
  });

  test("the response has no role badge and no stock", () => {
    const response = {
      slug: "msn-01", sku: "MSN-01", name: "Mesin Press", status: "ACTIVE", unit: "PCS",
      category: { slug: "mesin", name: "Mesin" }, updated_by: null,
      created_at: new Date(), updated_at: new Date(), deleted_at: null,
    } satisfies ResponseGeneralItemDTO;
    expect(ResponseGeneralItemSchema.parse(response)).toEqual(response);
    expect(ResponseGeneralItemSchema.shape).not.toHaveProperty("roles");
    expect(ResponseGeneralItemSchema.safeParse({ ...response, status: "NEW_LAUNCHING" }).success).toBe(false);
  });
});
