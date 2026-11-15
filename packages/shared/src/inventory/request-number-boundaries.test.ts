import { describe, expect, test } from "bun:test";
import { RequestFGSchema, QueryFGSchema } from "./fg/fg.schema.js";
import { RequestRMSchema, QueryRMSchema } from "./rm/rm.schema.js";
import { RequestWarehouseSchema, QueryWarehouseSchema } from "../warehouse/warehouse.schema.js";
import { RequestOutletSchema, QueryOutletSchema } from "../outlet/outlet.schema.js";

describe("inventory/location request JSON number boundaries", () => {
  test("FG request numbers reject strings while query numbers still accept them", () => {
    const base = { code: "FG-001", name: "Test FG", size: 100 };
    expect(RequestFGSchema.safeParse({ ...base, size: "100" }).success).toBe(false);
    expect(RequestFGSchema.safeParse({ ...base, z_value: "1.65" }).success).toBe(false);
    expect(RequestFGSchema.safeParse({ ...base, lead_time: "30" }).success).toBe(false);
    expect(RequestFGSchema.safeParse({ ...base, distribution_percentage: "10" }).success).toBe(false);
    expect(RequestFGSchema.safeParse({ ...base, safety_percentage: "10" }).success).toBe(false);
    expect(QueryFGSchema.parse({ page: "2" }).page).toBe(2);
  });

  test("RM request numbers reject strings while nullable blanks remain null", () => {
    const base = { sku: "RM-KAIN-01", name: "Kain Katun", unit: "Meter" };
    expect(RequestRMSchema.safeParse({ ...base, min_stock: "1" }).success).toBe(false);
    expect(RequestRMSchema.safeParse({ ...base, z_value: "1.65" }).success).toBe(false);
    expect(RequestRMSchema.safeParse({
      ...base,
      suppliers: [{ supplier_slug: "supplier-a", unit_price: "100", min_buy: "2", lead_time: "3" }],
    }).success).toBe(false);
    expect(RequestRMSchema.safeParse({ ...base, min_stock: null, z_value: null }).success).toBe(true);
    expect(QueryRMSchema.parse({ page: "2" }).page).toBe(2);
  });

  test("warehouse/outlet coordinates require numbers or null while queries accept strings", () => {
    const warehouse = { name: "Gudang A", type: ["RAW_MATERIAL"] };
    expect(RequestWarehouseSchema.safeParse({ ...warehouse, latitude: "-6.2" }).success).toBe(false);
    expect(RequestWarehouseSchema.safeParse({ ...warehouse, latitude: null, longitude: null }).success).toBe(true);
    expect(QueryWarehouseSchema.parse({ page: "2" }).page).toBe(2);

    const outlet = { name: "Toko A", supply_warehouse_slugs: ["gudang-a"] };
    expect(RequestOutletSchema.safeParse({ ...outlet, longitude: "106.8" }).success).toBe(false);
    expect(RequestOutletSchema.safeParse({ ...outlet, latitude: null, longitude: null }).success).toBe(true);
    expect(QueryOutletSchema.parse({ page: "2" }).page).toBe(2);
  });
});
