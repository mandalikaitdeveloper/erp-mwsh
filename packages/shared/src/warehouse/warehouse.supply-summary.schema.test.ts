import { describe, expect, test } from "bun:test";
import { ResponseWarehouseSchema, WarehouseSupplySummarySchema } from "./warehouse.schema.js";

// Warehouse ux-flow slice 1 (docs/modules/warehouse/ux-flow/api.md, C1): each list row may carry
// supply_summary. active_transfer_count is present only for a holder of warehouse:transfer:read (BR2).
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
    schema.safeParse(value).success;

const response: Record<string, unknown> = {
    slug: "gfg-sby",
    name: "Pusat SBY",
    type: ["FINISH_GOODS"],
    stock_role: "STANDARD",
    opname_tolerance_pct: 0,
    address: null,
    latitude: null,
    longitude: null,
    updated_by: null,
    created_at: "2026-11-28T04:00:00.000Z",
    updated_at: "2026-11-28T04:00:00.000Z",
    deleted_at: null,
    main_kind: null,
};

const summary = { supplied_from_count: 0, supplies_to_count: 1, outlet_count: 1 };

describe("ResponseWarehouseSchema supply_summary", () => {
    test("stays optional: a response without it parses", () => {
        const parsed = ResponseWarehouseSchema.parse(response);
        expect(parsed.supply_summary).toBeUndefined();
    });

    test("accepts the three counts without active_transfer_count", () => {
        const parsed = ResponseWarehouseSchema.parse({ ...response, supply_summary: summary });
        expect(parsed.supply_summary).toEqual(summary);
        expect("active_transfer_count" in (parsed.supply_summary ?? {})).toBe(false);
    });

    test("accepts active_transfer_count, including 0", () => {
        expect(ok(ResponseWarehouseSchema, { ...response, supply_summary: { ...summary, active_transfer_count: 1 } })).toBe(true);
        expect(ok(ResponseWarehouseSchema, { ...response, supply_summary: { ...summary, active_transfer_count: 0 } })).toBe(true);
    });

    test("refuses a negative count", () => {
        expect(ok(WarehouseSupplySummarySchema, { ...summary, supplied_from_count: -1 })).toBe(false);
        expect(ok(WarehouseSupplySummarySchema, { ...summary, supplies_to_count: -1 })).toBe(false);
        expect(ok(WarehouseSupplySummarySchema, { ...summary, outlet_count: -1 })).toBe(false);
        expect(ok(WarehouseSupplySummarySchema, { ...summary, active_transfer_count: -1 })).toBe(false);
    });

    test("refuses a non-integer count", () => {
        expect(ok(WarehouseSupplySummarySchema, { ...summary, outlet_count: 1.5 })).toBe(false);
        expect(ok(WarehouseSupplySummarySchema, { ...summary, active_transfer_count: 0.5 })).toBe(false);
    });

    test("refuses a summary with a missing required count", () => {
        expect(ok(WarehouseSupplySummarySchema, { supplied_from_count: 0, supplies_to_count: 0 })).toBe(false);
    });
});
