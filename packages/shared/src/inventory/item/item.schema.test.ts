import { describe, expect, test } from "bun:test";
import { ItemRolesSchema, ItemSkuSchema } from "./item.fields.js";
import {
  ITEM_ERROR_CODE,
  ItemRoleInUseDetailsSchema,
  ParamItemRoleSchema,
  RequestAddFGRoleSchema,
  RequestAddRMRoleSchema,
  RequestItemSuppliersSchema,
  ResponseItemRoleSchema,
  ResponseItemSuppliersSchema,
  type ResponseItemRoleDTO,
  type ResponseItemSuppliersDTO,
} from "./item.schema.js";

const supplierRow = { supplier_slug: "sup-a", unit_price: 1000, currency: "IDR", is_preferred: true };

describe("SKU (IM1, IM1b)", () => {
  test("trims and accepts a SKU up to 100 characters", () => {
    expect(ItemSkuSchema.parse("  KTB-HOL ")).toBe("KTB-HOL");
    expect(ItemSkuSchema.parse("S".repeat(100))).toBe("S".repeat(100));
  });

  test.each(["", "   ", "S".repeat(101), "=1+1", "+SUM(A1)", "-1", "@cmd", "'KTB"])("rejects %p", (value) => {
    expect(ItemSkuSchema.safeParse(value).success).toBe(false);
  });

  test("names SKU in the Indonesian message", () => {
    const result = ItemSkuSchema.safeParse("");
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain("SKU");
  });
});

describe("roles (IM2)", () => {
  test.each([[["FG"]], [["RM"]], [["FG", "RM"]], [[]]])("accepts %p", (roles) => {
    expect(ItemRolesSchema.safeParse(roles).success).toBe(true);
  });

  test.each([[["FG", "FG"]], [["GENERAL"]], [["FG", "RM", "RM"]]])("rejects %p", (roles) => {
    expect(ItemRolesSchema.safeParse(roles).success).toBe(false);
  });
});

describe("role add and remove contract (api.md New endpoints)", () => {
  test("the RM role body takes only min_stock", () => {
    expect(RequestAddRMRoleSchema.parse({ min_stock: 12.5 })).toEqual({ min_stock: 12.5 });
    expect(RequestAddRMRoleSchema.parse({})).toEqual({});
    expect(RequestAddRMRoleSchema.safeParse({ min_stock: -1 }).success).toBe(false);
    expect(RequestAddRMRoleSchema.safeParse({ min_stock: 1.234 }).success).toBe(false);
    expect(RequestAddRMRoleSchema.safeParse({ sku: "X" }).success).toBe(false);
  });

  test("the FG role body takes size and gender, strict", () => {
    expect(RequestAddFGRoleSchema.parse({ size: 100 })).toEqual({ size: 100, gender: "UNISEX" });
    expect(RequestAddFGRoleSchema.parse({ size: 50, gender: "MEN", description: "x" }))
      .toEqual({ size: 50, gender: "MEN", description: "x" });
    expect(RequestAddFGRoleSchema.safeParse({}).success).toBe(false);
    expect(RequestAddFGRoleSchema.safeParse({ size: 0 }).success).toBe(false);
    expect(RequestAddFGRoleSchema.safeParse({ size: 1.5 }).success).toBe(false);
    expect(RequestAddFGRoleSchema.safeParse({ size: 1, status: "ACTIVE" }).success).toBe(false);
  });

  test("the param takes a slug", () => {
    expect(ParamItemRoleSchema.safeParse({ slug: "ktb-hol" }).success).toBe(true);
    expect(ParamItemRoleSchema.safeParse({ slug: "" }).success).toBe(false);
  });

  test("the response names the item and its active roles", () => {
    const response = {
      slug: "ktb-hol", sku: "KTB-HOL", name: "Kertas Tester Hol", status: "ACTIVE", roles: ["FG", "RM"],
    } satisfies ResponseItemRoleDTO;
    expect(ResponseItemRoleSchema.parse(response)).toEqual(response);
    expect(ResponseItemRoleSchema.safeParse({ ...response, status: "FAVOURITE" }).success).toBe(false);
    expect(ResponseItemRoleSchema.safeParse({ ...response, roles: ["FG", "FG"] }).success).toBe(false);
  });
});

describe("item supplier rows (IM26)", () => {
  test("reuse the RM supplier rows: at most one preferred, at most 5 rows", () => {
    expect(RequestItemSuppliersSchema.safeParse({ suppliers: [supplierRow] }).success).toBe(true);
    expect(RequestItemSuppliersSchema.safeParse({ suppliers: [] }).success).toBe(true);
    expect(RequestItemSuppliersSchema.safeParse({ suppliers: [supplierRow, { ...supplierRow, supplier_slug: "sup-b" }] }).success).toBe(false);
    expect(RequestItemSuppliersSchema.safeParse({
      suppliers: Array.from({ length: 6 }, (_, index) => ({ ...supplierRow, supplier_slug: `s-${index}`, is_preferred: false })),
    }).success).toBe(false);
    expect(RequestItemSuppliersSchema.safeParse({ suppliers: [supplierRow], extra: true }).success).toBe(false);
  });

  test("the response lists the supplier rows of the item", () => {
    const response: ResponseItemSuppliersDTO = {
      slug: "atomizer-5ml",
      suppliers: [{
        supplier_slug: "sup-a", supplier_name: "Sup A", supplier_country: "ID", supplier_source: "LOCAL",
        supplier_currency: "IDR", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: null, is_preferred: true,
      }],
    };
    expect(ResponseItemSuppliersSchema.parse(response)).toEqual(response);
  });
});

describe("error codes fixed in the plan (N7)", () => {
  test("lists every item master code", () => {
    expect(ITEM_ERROR_CODE).toEqual({
      ITEM_NOT_FOUND: "ITEM_NOT_FOUND",
      ITEM_ROLE_ACTIVE: "ITEM_ROLE_ACTIVE",
      ITEM_LAST_ROLE: "ITEM_LAST_ROLE",
      ITEM_ROLE_IN_USE: "ITEM_ROLE_IN_USE",
      ITEM_FRACTIONAL_OBLIGATION: "ITEM_FRACTIONAL_OBLIGATION",
      ITEM_ROLE_FORBIDDEN: "ITEM_ROLE_FORBIDDEN",
      ITEM_SKU_TAKEN: "ITEM_SKU_TAKEN",
      ITEM_SKU_LOCKED: "ITEM_SKU_LOCKED",
      ITEM_DISCONTINUED: "ITEM_DISCONTINUED",
      STOCK_QTY_NOT_WHOLE: "STOCK_QTY_NOT_WHOLE",
      STOCK_HOLD_NOT_ALLOWED: "STOCK_HOLD_NOT_ALLOWED",
    });
  });

  test("ITEM_ROLE_IN_USE names one removal guard in details.reason", () => {
    for (const reason of ["HOLD_BALANCE", "OPEN_QC", "OPEN_PO", "OPEN_WORK_ORDER", "RECIPE_COMPONENT", "FG_DESTINATION_OPEN"]) {
      expect(ItemRoleInUseDetailsSchema.safeParse({ reason }).success).toBe(true);
    }
    expect(ItemRoleInUseDetailsSchema.safeParse({ reason: "OTHER" }).success).toBe(false);
    expect(ItemRoleInUseDetailsSchema.safeParse({ reason: "OPEN_PO", extra: 1 }).success).toBe(false);
  });
});
