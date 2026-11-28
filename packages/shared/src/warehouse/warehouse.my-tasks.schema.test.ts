import { describe, expect, test } from "bun:test";
import { ResponseWarehouseMyTasksCountSchema } from "./warehouse.schema.js";

// Warehouse ux-flow slice 2 (docs/modules/warehouse/ux-flow/api.md, C8): GET /my-tasks/count answers
// `transfer` only with warehouse:transfer:read and `opname` only with warehouse:opname:read.
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
  schema.safeParse(value).success;

describe("ResponseWarehouseMyTasksCountSchema (C8)", () => {
  test("accepts both counts", () => {
    expect(ResponseWarehouseMyTasksCountSchema.parse({ transfer: 1, opname: 0 })).toEqual({ transfer: 1, opname: 0 });
  });

  test("each count is optional: an actor holds one read key, or none", () => {
    expect(ok(ResponseWarehouseMyTasksCountSchema, { transfer: 3 })).toBe(true);
    expect(ok(ResponseWarehouseMyTasksCountSchema, { opname: 2 })).toBe(true);
    expect(ok(ResponseWarehouseMyTasksCountSchema, {})).toBe(true);
  });

  test("a count is an integer of 0 or more", () => {
    expect(ok(ResponseWarehouseMyTasksCountSchema, { transfer: -1 })).toBe(false);
    expect(ok(ResponseWarehouseMyTasksCountSchema, { opname: 1.5 })).toBe(false);
    expect(ok(ResponseWarehouseMyTasksCountSchema, { transfer: "1" })).toBe(false);
    expect(ok(ResponseWarehouseMyTasksCountSchema, { transfer: null })).toBe(false);
  });
});
