import { describe, expect, test } from "bun:test";
import { ResponseCleanWarehouseSchema } from "./warehouse.schema.ts";

// Plan note N3: the clean response had no shared schema. `skipped` is additive (H06): the Warehouses
// that stay in Trash because they have item stock history (BR48).
describe("ResponseCleanWarehouseSchema", () => {
  test("accepts the answer with deleted and skipped", () => {
    expect(ResponseCleanWarehouseSchema.parse({ deleted: 3, skipped: 2 })).toEqual({ deleted: 3, skipped: 2 });
  });

  test("a batch with only protected Warehouses has deleted 0 (AC79)", () => {
    expect(ResponseCleanWarehouseSchema.parse({ deleted: 0, skipped: 4 })).toEqual({ deleted: 0, skipped: 4 });
  });

  test("skipped is optional, so the old answer { deleted } still parses (H06)", () => {
    expect(ResponseCleanWarehouseSchema.parse({ deleted: 5 })).toEqual({ deleted: 5 });
  });

  test("deleted is required", () => {
    expect(ResponseCleanWarehouseSchema.safeParse({ skipped: 1 }).success).toBe(false);
    expect(ResponseCleanWarehouseSchema.safeParse({}).success).toBe(false);
  });

  test("deleted and skipped are integers of at least 0", () => {
    for (const bad of [{ deleted: -1 }, { deleted: 1.5 }, { deleted: 1, skipped: -1 }, { deleted: 1, skipped: 0.5 }, { deleted: "1" }, { deleted: 1, skipped: "1" }, { deleted: Number.NaN }]) {
      expect(ResponseCleanWarehouseSchema.safeParse(bad).success).toBe(false);
    }
  });
});
