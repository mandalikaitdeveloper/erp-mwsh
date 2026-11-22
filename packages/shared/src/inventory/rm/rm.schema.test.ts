import { describe, test, expect } from "bun:test";
import { MAX_RM_SUPPLIERS, MAX_RM_UPDATE_SUPPLIER_ROWS, QueryRMSchema, RequestRMSchema, RequestRMSupplierRowsSchema, ResponseRMSchema, ResponseSupplierMaterialSchema } from "./rm.schema.ts";
import { RM_IMPORT_HEADERS, RMImportJobPayloadSchema, RMImportRowSchema } from "./import/import.schema.ts";

describe("RM forecast param field", () => {
  test("import fragrance capability cannot be supplied as a string", () => {
    const schema = RMImportJobPayloadSchema.pick({ can_read_fragrance: true });
    expect(schema.safeParse({ can_read_fragrance: "true" }).success).toBe(false);
    expect(schema.parse({ can_read_fragrance: false }).can_read_fragrance).toBe(false);
    expect(schema.parse({}).can_read_fragrance).toBeUndefined();
  });
  test("RM edit capability is a strict optional boolean", () => {
    const schema = ResponseRMSchema.pick({ can_edit: true });
    expect(schema.parse({ can_edit: false }).can_edit).toBe(false);
    expect(schema.safeParse({ can_edit: "false" }).success).toBe(false);
    expect(schema.safeParse({}).success).toBe(true);
  });
  test("supplier unit_price accepts up to 4 decimals and rejects a fifth (no silent rounding)", () => {
    const rm = (unit_price: number) => RequestRMSchema.safeParse({ name: "Ambroxan", unit: "Gram", suppliers: [{ supplier_slug: "supplier-a", unit_price, currency: "IDR", is_preferred: true }] }).success;
    expect(rm(0.0035)).toBe(true);
    expect(rm(0.00001)).toBe(false);
  });
  test("RM import PRICE accepts up to 4 decimals and rejects a fifth", () => {
    const price = RMImportRowSchema.shape[RM_IMPORT_HEADERS.price];
    expect(price.safeParse("0.0035").success).toBe(true);
    expect(price.safeParse("0.00001").success).toBe(false);
  });
  test("RequestRMSchema rejects more than one preferred supplier", () => {
    const supplier = (slug: string) => ({
      supplier_slug: slug,
      unit_price: 1,
      is_preferred: true,
    });
    expect(RequestRMSchema.safeParse({
      name: "Kain Katun",
      unit: "Meter",
      suppliers: [supplier("supplier-a"), supplier("supplier-b")],
    }).success).toBe(false);
  });
  test("RequestRMSchema accepts an optional z_value override", () => {
    expect(RequestRMSchema.safeParse({ name: "Kain Katun", unit: "Meter", z_value: 1.8 }).success).toBe(true);
  });

  test("RequestRMSchema still accepts omitting z_value entirely", () => {
    expect(RequestRMSchema.safeParse({ name: "Kain Katun", unit: "Meter" }).success).toBe(true);
  });

  test("RequestRMSchema preserves omitted z_value for the service layer default", () => {
    // The schema keeps omission as undefined so the service can distinguish
    // an omitted update (preserve the current value) from an explicit clear
    // (restore the service-owned default).
    const parsed = RequestRMSchema.parse({ name: "Kain Katun", unit: "Meter" });
    expect(parsed.z_value).toBeUndefined();
  });

  test("ResponseRMSchema includes a nullable z_value", () => {
    const parsed = ResponseRMSchema.safeParse({
      slug: "kain-katun",
      barcode: null,
      name: "Kain Katun",
      min_stock: null,
      unit: "Meter",
      raw_mat_category: null,
      suppliers: [],
      updated_by: null,
      created_at: new Date(),
      updated_at: null,
      deleted_at: null,
      is_others: true,
      z_value: null,
    });
    expect(parsed.success).toBe(true);
  });
});

describe("RM supplier link currency (BR1, BR3, AB1)", () => {
  const request = (supplier: Record<string, unknown>) => RequestRMSchema.safeParse({
    name: "Ambroxan",
    unit: "Gram",
    suppliers: [{ supplier_slug: "supplier-a", unit_price: 1, is_preferred: true, ...supplier }],
  });
  const responseSupplier = {
    supplier_slug: "supplier-a",
    supplier_name: "Supplier A",
    supplier_country: null,
    supplier_source: "IMPORT",
    supplier_currency: "IDR",
    unit_price: 0.0035,
    min_buy: null,
    lead_time: null,
    is_preferred: true,
  };

  test("AB1: a request refuses a currency outside SupplierCurrency", () => {
    const parsed = request({ currency: "GBP" });

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.path).toEqual(["suppliers", 0, "currency"]);
  });

  test("a request keeps the link currency, also when it differs from the supplier currency", () => {
    const parsed = request({ currency: "USD" });

    expect(parsed.success).toBe(true);
    expect(parsed.data?.suppliers?.[0]?.currency).toBe("USD");
  });

  test("AC3: a request refuses a supplier row without currency (H06)", () => {
    const parsed = request({});

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.path).toEqual(["suppliers", 0, "currency"]);
  });

  test("a response carries the link currency next to supplier_currency", () => {
    const parsed = ResponseSupplierMaterialSchema.safeParse({ ...responseSupplier, currency: "USD" });

    expect(parsed.success).toBe(true);
    expect(parsed.data).toMatchObject({ currency: "USD", supplier_currency: "IDR" });
  });

  test("a response refuses a currency outside SupplierCurrency", () => {
    expect(ResponseSupplierMaterialSchema.safeParse({ ...responseSupplier, currency: "GBP" }).success).toBe(false);
  });

  test("a response refuses a supplier row without currency (H06)", () => {
    const parsed = ResponseSupplierMaterialSchema.safeParse(responseSupplier);

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.path).toEqual(["currency"]);
  });
});

describe("RM pair filters and is_paired (FG paired RM link P3, N2)", () => {
  test("QueryRMSchema parses paired and an exact barcode", () => {
    expect(QueryRMSchema.parse({ paired: "false", barcode: " FG-001 " })).toMatchObject({ paired: false, barcode: "FG-001" });
    expect(QueryRMSchema.parse({ paired: "true" }).paired).toBe(true);
    expect(QueryRMSchema.parse({}).paired).toBeUndefined();
  });

  test("QueryRMSchema refuses a barcode over 50 characters", () => {
    expect(QueryRMSchema.safeParse({ barcode: "X".repeat(51) }).success).toBe(false);
    expect(QueryRMSchema.safeParse({ barcode: "X".repeat(50) }).success).toBe(true);
  });

  test("ResponseRMSchema parses a row with and without is_paired", () => {
    const row = {
      slug: "kertas-tester", barcode: "FG-001", name: "Kertas Tester", min_stock: null, unit: "PCS",
      raw_mat_category: null, suppliers: [], updated_by: null, created_at: "2026-11-11T00:00:00.000Z",
      updated_at: null, deleted_at: null, is_others: false, z_value: 1.65, paired_fg: null,
    };
    expect(ResponseRMSchema.parse(row).is_paired).toBeUndefined();
    expect(ResponseRMSchema.parse({ ...row, is_paired: true }).is_paired).toBe(true);
  });
});

describe("RM supplier limits (rm-supplier-limit README BR1, BR4)", () => {
  const rows = (count: number) => Array.from({ length: count }, (_, index) => ({
    supplier_slug: `supplier-${index}`, unit_price: 1, currency: "IDR" as const, is_preferred: false,
  }));

  test("the limit is 5 and the update request cap is 50", () => {
    expect(MAX_RM_SUPPLIERS).toBe(5);
    expect(MAX_RM_UPDATE_SUPPLIER_ROWS).toBe(50);
  });

  test("AC1: an RM create request accepts 5 supplier rows and refuses 6", () => {
    expect(RequestRMSchema.safeParse({ name: "Ambroxan", unit: "Gram", suppliers: rows(5) }).success).toBe(true);

    const result = RequestRMSchema.safeParse({ name: "Ambroxan", unit: "Gram", suppliers: rows(6) });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path: ["suppliers"], message: "Maksimal 5 supplier per bahan baku" });
  });

  test("AC4: the supplier rows of an RM update accept 50 rows and refuse 51", () => {
    expect(RequestRMSupplierRowsSchema.safeParse(rows(50)).success).toBe(true);

    const result = RequestRMSupplierRowsSchema.safeParse(rows(51));

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path: [], message: "Maksimal 50 supplier per permintaan" });
  });

  test("the supplier rows of an RM update keep the one-preferred rule and the required currency", () => {
    expect(RequestRMSupplierRowsSchema.safeParse(rows(2).map((row) => ({ ...row, is_preferred: true }))).success).toBe(false);
    expect(RequestRMSupplierRowsSchema.safeParse([{ supplier_slug: "supplier-a", unit_price: 1 }]).success).toBe(false);
    expect(RequestRMSupplierRowsSchema.safeParse([]).success).toBe(true);
  });
});

describe("RM barcode formula guard (QA Q9)", () => {
  test("RequestRMSchema refuses a barcode that starts with a formula character", () => {
    for (const barcode of ["=QA-SO-FORMULA", "+1", "-A", "@x", "'=x"]) {
      const parsed = RequestRMSchema.safeParse({ barcode, name: "Kain Katun", unit: "Meter" });
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.path).toEqual(["barcode"]);
    }
  });

  test("RequestRMSchema keeps a plain, empty, or null barcode", () => {
    for (const barcode of ["RM-001", "", null, undefined]) {
      expect(RequestRMSchema.safeParse({ barcode, name: "Kain Katun", unit: "Meter" }).success).toBe(true);
    }
  });
});

describe("RM import barcode formula guard (QA Q9)", () => {
  const row = (barcode: string) => ({
    [RM_IMPORT_HEADERS.barcode]: barcode,
    [RM_IMPORT_HEADERS.name]: "Kain Katun",
    [RM_IMPORT_HEADERS.category]: "Kain",
  });

  test("RMImportRowSchema refuses a barcode that starts with a formula character", () => {
    const parsed = RMImportRowSchema.safeParse(row("=QA-SO-FORMULA"));
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => issue.path[0])).toContain(RM_IMPORT_HEADERS.barcode);
  });

  test("RMImportRowSchema has no barcode issue for a plain barcode", () => {
    const parsed = RMImportRowSchema.safeParse(row("RM-001"));
    expect(parsed.error?.issues.map((issue) => issue.path[0]) ?? []).not.toContain(RM_IMPORT_HEADERS.barcode);
  });
});
