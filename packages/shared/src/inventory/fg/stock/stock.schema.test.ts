import { describe, expect, test } from "bun:test";
import {
    QueryFGStockSchema,
    QueryFGStockSummarySchema,
    RequestAdjustFGStockSchema,
    ResponseFGStockAdjustSchema,
    ResponseFGStockSchema,
    ResponseFGStockSummarySchema,
} from "./stock.schema.js";

const KEY = "11111111-1111-4111-8111-111111111111";
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
    schema.safeParse(value).success;

const adjust = { fg_slug: "fg-1", location_slug: "gudang-fg", mode: "OUT", qty: 2, reason: "Stock opname", idempotency_key: KEY } as const;

describe("RequestAdjustFGStockSchema", () => {
    test("requires a UUID idempotency_key", () => {
        expect(RequestAdjustFGStockSchema.parse(adjust)).toEqual(adjust);
        const { idempotency_key: _key, ...withoutKey } = adjust;
        expect(ok(RequestAdjustFGStockSchema, withoutKey)).toBe(false);
        expect(ok(RequestAdjustFGStockSchema, { ...adjust, idempotency_key: "12345" })).toBe(false);
    });

    test("does not accept stock_condition and keeps FG quantities whole", () => {
        expect(ok(RequestAdjustFGStockSchema, { ...adjust, stock_condition: "REJECT" })).toBe(false);
        expect(ok(RequestAdjustFGStockSchema, { ...adjust, qty: 1.5 })).toBe(false);
    });

    test("caps qty at 1,000,000,000 like the other FG stock commands (#143)", () => {
        expect(ok(RequestAdjustFGStockSchema, { ...adjust, qty: 1_000_000_000 })).toBe(true);
        expect(ok(RequestAdjustFGStockSchema, { ...adjust, qty: 1_000_000_001 })).toBe(false);
    });
});

const location = {
    location_code: "gudang-fg",
    location_name: "Gudang FG",
    qty: 50,
    good_qty: 47,
    hold_qty: 0,
    reject_qty: 3,
    physical_qty: 50,
    available_qty: 47,
};

const row = {
    slug: "fg-1",
    sku: "FG-1",
    name: "FG 1",
    total: 50,
    good_qty: 47,
    hold_qty: 0,
    reject_qty: 3,
    physical_qty: 50,
    available_qty: 47,
    locations: [location],
    updated_at: "2026-10-16T04:00:00.000Z",
};

describe("ResponseFGStockSchema", () => {
    test("adds GOOD/HOLD/REJECT, physical, and available balances (IM10)", () => {
        const parsed = ResponseFGStockSchema.parse(row);
        expect(parsed).toMatchObject({ total: 50, good_qty: 47, hold_qty: 0, reject_qty: 3, physical_qty: 50, available_qty: 47 });
        expect(parsed.locations[0]?.hold_qty).toBe(0);
    });

    test("rejects missing condition fields and fractional balances", () => {
        const { reject_qty: _reject, ...withoutReject } = row;
        expect(ok(ResponseFGStockSchema, withoutReject)).toBe(false);
        const { hold_qty: _hold, ...withoutHold } = row;
        expect(ok(ResponseFGStockSchema, withoutHold)).toBe(false);
        expect(ok(ResponseFGStockSchema, { ...row, hold_qty: -1 })).toBe(false);
        expect(ok(ResponseFGStockSchema, { ...row, good_qty: 46.5 })).toBe(false);
        expect(ok(ResponseFGStockSchema, { ...row, locations: [{ ...location, reject_qty: -1 }] })).toBe(false);
    });

    test("a negative GOOD balance from a stock document parses; REJECT stays nonnegative (BR19)", () => {
        const negative = { good_qty: -1, reject_qty: 0, physical_qty: -1, available_qty: -1 };
        expect(ok(ResponseFGStockSchema, { ...row, total: -1, ...negative, locations: [{ ...location, qty: -1, ...negative }] })).toBe(true);
        expect(ok(ResponseFGStockSchema, { ...row, reject_qty: -1 })).toBe(false);
    });

    test("aggregate balances above the command cap parse", () => {
        const big = { good_qty: 1_200_000_000, hold_qty: 0, reject_qty: 0, physical_qty: 1_200_000_000, available_qty: 1_200_000_000 };
        const parsed = ResponseFGStockSchema.parse({ ...row, total: 1_200_000_000, ...big, locations: [{ ...location, qty: 1_200_000_000, ...big }] });
        expect(parsed.physical_qty).toBe(1_200_000_000);
        const month = { period_month: "2026-10", total_qty: 1_200_000_000, ...big };
        expect(ok(ResponseFGStockSummarySchema, { slug: "fg-1", sku: "FG-1", name: "FG 1", months: [month] })).toBe(true);
    });

    test("summary month cells carry GOOD/HOLD/REJECT balances", () => {
        const month = { period_month: "2026-10", total_qty: 50, good_qty: 47, hold_qty: 0, reject_qty: 3, physical_qty: 50, available_qty: 47 };
        expect(ResponseFGStockSummarySchema.parse({ slug: "fg-1", sku: "FG-1", name: "FG 1", months: [month] }).months[0])
            .toMatchObject({ reject_qty: 3 });
        const { physical_qty: _physical, ...withoutPhysical } = month;
        expect(ok(ResponseFGStockSummarySchema, { slug: "fg-1", sku: "FG-1", name: "FG 1", months: [withoutPhysical] })).toBe(false);
        const { hold_qty: _hold, ...withoutHold } = month;
        expect(ok(ResponseFGStockSummarySchema, { slug: "fg-1", sku: "FG-1", name: "FG 1", months: [withoutHold] })).toBe(false);
    });

    test("adjust response reports replay", () => {
        const result = { fg_sku: "FG-1", location_code: "gudang-fg", period_month: "2026-10", qty: 45, qty_before: 47, movement_id: 9 };
        expect(ResponseFGStockAdjustSchema.parse({ ...result, replayed: false }).replayed).toBe(false);
        expect(ok(ResponseFGStockAdjustSchema, result)).toBe(false);
    });
});

describe("QueryFGStockSchema", () => {
    test("filters by FG condition and rejects HOLD", () => {
        expect(QueryFGStockSchema.parse({ stock_condition: "REJECT" }).stock_condition).toBe("REJECT");
        expect(ok(QueryFGStockSchema, { stock_condition: "HOLD" })).toBe(false);
    });
});

describe("QueryFGStockSummarySchema period range (#140)", () => {
    test("accepts YYYY-MM for period_month and period_month_to", () => {
        const r = QueryFGStockSummarySchema.safeParse({ period_month: "2026-04", period_month_to: "2026-10" });
        expect(r.success).toBe(true);
    });
    test("rejects a bad month format", () => {
        expect(QueryFGStockSummarySchema.safeParse({ period_month: "2026-13" }).success).toBe(false);
        expect(QueryFGStockSummarySchema.safeParse({ period_month_to: "202610" }).success).toBe(false);
    });
});

describe("ResponseFGStockSchema last_balance (rm-stock BR8, H06)", () => {
    const field = ResponseFGStockSchema.shape.last_balance;

    test("is optional and nullable, so an older response still parses", () => {
        expect(ok(field, undefined)).toBe(true);
        expect(ok(field, null)).toBe(true);
    });

    test("holds the month and the integer physical quantity of the latest earlier balance", () => {
        expect(field.parse({ period_month: "2026-10", physical_qty: 120 })).toEqual({ period_month: "2026-10", physical_qty: 120 });
        expect(ok(field, { period_month: "2026-10", physical_qty: 1.5 })).toBe(false);
        expect(ok(field, { period_month: "Okt 2026", physical_qty: 1 })).toBe(false);
    });
});
