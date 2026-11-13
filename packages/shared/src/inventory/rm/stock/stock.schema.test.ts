import { describe, expect, test } from "bun:test";
import {
    QueryRMStockSchema,
    QueryRMStockSummarySchema,
    RequestAdjustRMStockSchema,
    ResponseRMStockAdjustSchema,
    ResponseRMStockSchema,
    ResponseRMStockSummarySchema,
} from "./stock.schema.js";

const KEY = "11111111-1111-4111-8111-111111111111";
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
    schema.safeParse(value).success;

const adjust = { rm_slug: "rm-a", location_slug: "gudang-rm", mode: "IN", qty: 5, reason: "Stock opname", idempotency_key: KEY } as const;

describe("RequestAdjustRMStockSchema", () => {
    test("requires a UUID idempotency_key", () => {
        expect(RequestAdjustRMStockSchema.parse(adjust)).toEqual(adjust);
        const { idempotency_key: _key, ...withoutKey } = adjust;
        expect(ok(RequestAdjustRMStockSchema, withoutKey)).toBe(false);
        expect(ok(RequestAdjustRMStockSchema, { ...adjust, idempotency_key: "retry-1" })).toBe(false);
    });

    test("targets GOOD on the server: stock_condition is not accepted", () => {
        expect(ok(RequestAdjustRMStockSchema, { ...adjust, stock_condition: "HOLD" })).toBe(false);
        expect(ok(RequestAdjustRMStockSchema, { ...adjust, stock_condition: "GOOD" })).toBe(false);
    });

    test("RM quantity keeps at most two decimals", () => {
        expect(ok(RequestAdjustRMStockSchema, { ...adjust, qty: 1.25 })).toBe(true);
        expect(ok(RequestAdjustRMStockSchema, { ...adjust, qty: 1.255 })).toBe(false);
        expect(ok(RequestAdjustRMStockSchema, { ...adjust, qty: 0 })).toBe(false);
        expect(ok(RequestAdjustRMStockSchema, { ...adjust, qty: 1_000_000_001 })).toBe(false);
    });
});

const location = {
    location_code: "gudang-rm",
    location_name: "Gudang RM",
    qty: 65,
    good_qty: 50,
    hold_qty: 10,
    reject_qty: 5,
    physical_qty: 65,
    available_qty: 50,
};

const row = {
    slug: "rm-a",
    barcode: "RM-A",
    name: "RM A",
    total: 85,
    good_qty: 70,
    hold_qty: 10,
    reject_qty: 5,
    physical_qty: 85,
    available_qty: 50,
    locations: [location, { ...location, location_code: "gudang-qc", location_name: "Gudang QC", qty: 20, good_qty: 20, hold_qty: 0, reject_qty: 0, physical_qty: 20, available_qty: 0 }],
    updated_at: null,
};

describe("ResponseRMStockSchema", () => {
    test("keeps total and qty as physical and adds condition and available balances", () => {
        const parsed = ResponseRMStockSchema.parse(row);
        expect(parsed.total).toBe(parsed.physical_qty);
        expect(parsed.locations[0]).toMatchObject({ qty: 65, good_qty: 50, hold_qty: 10, reject_qty: 5, available_qty: 50 });
    });

    test("rejects a response without condition fields or with a negative balance", () => {
        const { hold_qty: _hold, ...withoutHold } = row;
        expect(ok(ResponseRMStockSchema, withoutHold)).toBe(false);
        const { available_qty: _available, ...locationWithoutAvailable } = location;
        expect(ok(ResponseRMStockSchema, { ...row, locations: [locationWithoutAvailable] })).toBe(false);
        expect(ok(ResponseRMStockSchema, { ...row, reject_qty: -1 })).toBe(false);
    });

    test("aggregate balances above the command cap parse with two decimals", () => {
        const big = { good_qty: 1_200_000_000.55, hold_qty: 8_456_892.37, reject_qty: 0, physical_qty: 1_208_456_892.92, available_qty: 1_200_000_000.55 };
        const parsed = ResponseRMStockSchema.parse({ ...row, total: 1_208_456_892.92, ...big, locations: [{ ...location, qty: 1_208_456_892.92, ...big }] });
        expect(parsed.good_qty).toBe(1_200_000_000.55);
        expect(ok(ResponseRMStockSchema, { ...row, good_qty: 1_200_000_000.555 })).toBe(false);
        const month = { period_month: "2026-10", total_qty: 1_208_456_892.92, ...big };
        expect(ok(ResponseRMStockSummarySchema, { slug: "rm-a", barcode: "RM-A", name: "RM A", months: [month] })).toBe(true);
    });

    test("summary month cells carry condition balances next to total_qty", () => {
        const month = { period_month: "2026-10", total_qty: 85, good_qty: 70, hold_qty: 10, reject_qty: 5, physical_qty: 85, available_qty: 50 };
        expect(ResponseRMStockSummarySchema.parse({ slug: "rm-a", barcode: null, name: "RM A", months: [month] }).months[0])
            .toMatchObject({ hold_qty: 10, available_qty: 50 });
        const { good_qty: _good, ...withoutGood } = month;
        expect(ok(ResponseRMStockSummarySchema, { slug: "rm-a", barcode: null, name: "RM A", months: [withoutGood] })).toBe(false);
    });

    test("adjust response reports replay", () => {
        const result = { rm_name: "RM A", location_code: "gudang-rm", period_month: "2026-10", qty: 55, qty_before: 50, movement_id: 7 };
        expect(ResponseRMStockAdjustSchema.parse({ ...result, replayed: true }).replayed).toBe(true);
        expect(ok(ResponseRMStockAdjustSchema, result)).toBe(false);
    });
});

describe("QueryRMStockSchema", () => {
    test("filters by RM condition", () => {
        expect(QueryRMStockSchema.parse({ stock_condition: "HOLD" }).stock_condition).toBe("HOLD");
        expect(ok(QueryRMStockSchema, { stock_condition: "DAMAGED" })).toBe(false);
    });
});

describe("QueryRMStockSummarySchema period range (#140)", () => {
    test("accepts YYYY-MM for period_month and period_month_to", () => {
        const r = QueryRMStockSummarySchema.safeParse({ period_month: "2026-04", period_month_to: "2026-10" });
        expect(r.success).toBe(true);
    });
    test("rejects a bad month format", () => {
        expect(QueryRMStockSummarySchema.safeParse({ period_month: "2026-13" }).success).toBe(false);
        expect(QueryRMStockSummarySchema.safeParse({ period_month_to: "202610" }).success).toBe(false);
    });
});

describe("ResponseRMStockSchema last_balance (rm-stock BR8, H06)", () => {
    const field = ResponseRMStockSchema.shape.last_balance;

    test("is optional and nullable, so an older response still parses", () => {
        expect(ok(field, undefined)).toBe(true);
        expect(ok(field, null)).toBe(true);
    });

    test("holds the month and the physical quantity of the latest earlier balance", () => {
        expect(field.parse({ period_month: "2026-10", physical_qty: 3119.5 })).toEqual({ period_month: "2026-10", physical_qty: 3119.5 });
        expect(ok(field, { period_month: "2026-10" })).toBe(false);
        expect(ok(field, { period_month: "Okt 2026", physical_qty: 1 })).toBe(false);
    });
});
