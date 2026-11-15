import { describe, expect, test } from "bun:test";
import {
  FG_REPORT_COLUMN_KEYS,
  FGBulkStatusBlockedDetailsSchema,
  QueryFGSchema,
  RequestFGBulkStatusSchema,
  RequestFGSchema,
  ResponseFGDeleteSchema,
  ResponseFGSchema,
} from "./fg.schema.js";
import { RequestFGBuilderSchema, ResponseFGBuilderSchema } from "./builder/builder.schema.js";
import { FG_IMPORT_HEADERS, FGImportRowSchema } from "./import/import.schema.js";
import { ResponseRejectFGSchema } from "./stock/reject/reject.schema.js";
import { ResponseIntegrationFGSchema } from "../../integration/catalog/fg/fg.schema.js";

const responseFG = {
  sku: "FG-001",
  slug: "fg-001",
  name: "Rose 100",
  forecast_group: null,
  gender: "UNISEX" as const,
  status: "ACTIVE" as const,
  size: 100,
  category: "Parfum",
  unit: "PCS",
  description: null,
  is_others: false,
  updated_by: null,
  created_at: new Date(),
  updated_at: new Date(),
  deleted_at: null,
  forecast_param: null,
  roles: ["FG"] as ("FG" | "RM")[],
};

describe("FG item contract (IM1b, IM3, IM19)", () => {
  test("create takes sku, not code", () => {
    expect(RequestFGSchema.parse({ sku: " FG-001 ", name: "Rose", size: 100 }).sku).toBe("FG-001");
    expect(RequestFGSchema.safeParse({ code: "FG-001", name: "Rose", size: 100 }).success).toBe(false);
  });

  test("pair fields and the paired stock setting leave the request", () => {
    const parsed = RequestFGSchema.parse({
      sku: "FG-001", name: "Rose", size: 100,
      paired_rm: { mode: "NEW" }, count_fg_stock_in_rm_planning: true,
    });
    expect(parsed).not.toHaveProperty("paired_rm");
    expect(parsed).not.toHaveProperty("count_fg_stock_in_rm_planning");
  });

  test.each(["ACTIVE", "NEW_LAUNCHING", "DISCONTINUE"])("status %s is accepted everywhere", (status) => {
    expect(RequestFGSchema.safeParse({ sku: "FG-001", name: "Rose", size: 1, status }).success).toBe(true);
    expect(QueryFGSchema.safeParse({ status, exclude_status: status }).success).toBe(true);
    expect(RequestFGBulkStatusSchema.safeParse({ slugs: ["fg-001"], status }).success).toBe(true);
    expect(ResponseFGSchema.safeParse({ ...responseFG, status }).success).toBe(true);
  });

  test.each(["PENDING", "FAVOURITE"])("removed status %s is refused everywhere", (status) => {
    expect(RequestFGSchema.safeParse({ sku: "FG-001", name: "Rose", size: 1, status }).success).toBe(false);
    expect(QueryFGSchema.safeParse({ status }).success).toBe(false);
    expect(QueryFGSchema.safeParse({ exclude_status: status }).success).toBe(false);
    expect(RequestFGBulkStatusSchema.safeParse({ slugs: ["fg-001"], status }).success).toBe(false);
    expect(ResponseFGSchema.safeParse({ ...responseFG, status }).success).toBe(false);
  });

  test("the response has sku and roles and no pair fields", () => {
    const parsed = ResponseFGSchema.parse({ ...responseFG, roles: ["FG", "RM"], paired_rm: null, count_fg_stock_in_rm_planning: true });
    expect(parsed.roles).toEqual(["FG", "RM"]);
    expect(parsed).not.toHaveProperty("paired_rm");
    expect(parsed).not.toHaveProperty("count_fg_stock_in_rm_planning");
    expect(ResponseFGSchema.safeParse({ ...responseFG, roles: undefined }).success).toBe(false);
    const { sku: _sku, ...withoutSku } = responseFG;
    expect(ResponseFGSchema.safeParse({ ...withoutSku, code: "FG-001" }).success).toBe(false);
  });

  test("sort, report columns, bulk blocker, and delete use sku", () => {
    expect(QueryFGSchema.safeParse({ sortBy: "sku" }).success).toBe(true);
    expect(QueryFGSchema.safeParse({ sortBy: "code" }).success).toBe(false);
    expect(FG_REPORT_COLUMN_KEYS).toContain("sku");
    expect(FG_REPORT_COLUMN_KEYS).not.toContain("code");
    expect(FGBulkStatusBlockedDetailsSchema.safeParse({
      blocked: [{ slug: "fg-locked", sku: "FG-002", reason: "PRODEV_OPEN_MEMBER" }],
    }).success).toBe(true);
    expect(FGBulkStatusBlockedDetailsSchema.safeParse({
      blocked: [{ slug: "fg-locked", code: "FG-002", reason: "PRODEV_OPEN_MEMBER" }],
    }).success).toBe(false);
    expect(ResponseFGDeleteSchema.parse({ slug: "fg-001", paired_rm: null })).toEqual({ slug: "fg-001" });
  });
});

describe("FG builder without pair fields", () => {
  const body = {
    fg: { sku: "FG-001", name: "Rose", size: 100, unit: "PCS" },
    recipe: { items: [{ mode: "EXISTING", rm_slug: "rm-a", quantity: 1 }] },
  };

  test("drops create_paired_rm and the paired RM fields", () => {
    const parsed = RequestFGBuilderSchema.safeParse({ ...body, create_paired_rm: true, paired_rm_quantity: 1 });
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty("create_paired_rm");
    expect(parsed.data).not.toHaveProperty("paired_rm_quantity");
    expect(ResponseFGBuilderSchema.shape).not.toHaveProperty("paired_rm_slug");
  });
});

describe("FG import header SKU (IM1b)", () => {
  test("the row key is SKU", () => {
    expect(FG_IMPORT_HEADERS.sku).toBe("SKU");
    expect(FGImportRowSchema.safeParse({ SKU: "FG-001", NAME: "Rose", SIZE: "100" }).success).toBe(true);
    expect(FGImportRowSchema.safeParse({ CODE: "FG-001", NAME: "Rose", SIZE: "100" }).success).toBe(false);
  });
});

describe("FG reject document names the item by sku", () => {
  test("the fg reference carries sku", () => {
    const fg = ResponseRejectFGSchema.shape.fg;
    expect(fg.safeParse({ slug: "fg-001", sku: "FG-001", name: "Rose" }).success).toBe(true);
    expect(fg.safeParse({ slug: "fg-001", code: "FG-001", name: "Rose" }).success).toBe(false);
  });
});

describe("integration catalog keeps its wire shape (Q4)", () => {
  const wireFG = {
    slug: "fg-001", code: "FG-001", name: "Rose", gender: "UNISEX", status: "FAVOURITE", size: 100,
    category: "Parfum", unit: "PCS", description: null, is_others: false,
    created_at: new Date(), updated_at: new Date(), deleted_at: null,
  };

  test("still sends code and the old status values, strict", () => {
    expect(Object.keys(ResponseIntegrationFGSchema.shape).sort()).toEqual([
      "category", "code", "created_at", "deleted_at", "description", "gender", "is_others",
      "name", "size", "slug", "status", "unit", "updated_at",
    ]);
    expect(ResponseIntegrationFGSchema.safeParse(wireFG).success).toBe(true);
    expect(ResponseIntegrationFGSchema.safeParse({ ...wireFG, status: "PENDING" }).success).toBe(true);
    expect(ResponseIntegrationFGSchema.safeParse({ ...wireFG, sku: "FG-001" }).success).toBe(false);
  });
});
