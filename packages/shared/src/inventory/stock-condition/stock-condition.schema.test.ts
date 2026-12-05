import { describe, expect, test } from "bun:test";
import {
    ConditionDocumentOperation,
    ConditionDocumentStatus,
    FGStockCondition,
    FGStockConditionEnumSchema,
    RMStockCondition,
    RMStockConditionEnumSchema,
    StockCondition,
    WarehouseStockRole,
} from "../../enums.js";
import {
    FGStockBalanceQuantitySchema,
    FGStockNonnegativeQuantitySchema,
    FGStockQuantitySchema,
    ParamStockConditionSchema,
    QueryStockConditionSchema,
    ResponseStockConditionSchema,
    RMStockBalanceQuantitySchema,
    RMStockNonnegativeQuantitySchema,
    RMStockQuantitySchema,
    StockBusinessDateSchema,
    StockNotesSchema,
    StockReasonSchema,
} from "./stock-condition.schema.js";

const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
    schema.safeParse(value).success;

describe("stock condition enums", () => {
    test("RM allows GOOD/HOLD/REJECT and FG has no HOLD", () => {
        expect([...RMStockCondition]).toEqual(["GOOD", "HOLD", "REJECT"]);
        expect([...FGStockCondition]).toEqual(["GOOD", "REJECT"]);
        expect([...StockCondition]).toEqual(["GOOD", "HOLD", "REJECT", "RETURN"]);
        expect(ok(RMStockConditionEnumSchema, "HOLD")).toBe(true);
        expect(ok(FGStockConditionEnumSchema, "HOLD")).toBe(false);
        expect(ok(FGStockConditionEnumSchema, "REJECT")).toBe(true);
    });

    test("warehouse role and document enums match the contract", () => {
        expect([...WarehouseStockRole]).toEqual(["STANDARD", "QC_INCOMING", "IN_TRANSIT"]);
        expect([...ConditionDocumentStatus]).toEqual(["POSTED", "REVERSED"]);
        expect([...ConditionDocumentOperation]).toEqual(["RECLASSIFY", "REVERSAL"]);
    });
});

describe("stock quantity rules", () => {
    test("RM quantity is 0.01 to 1,000,000,000 with at most two decimals", () => {
        expect(ok(RMStockQuantitySchema, 0.01)).toBe(true);
        expect(ok(RMStockQuantitySchema, 12.5)).toBe(true);
        expect(ok(RMStockQuantitySchema, 1_000_000_000)).toBe(true);
        for (const bad of [0, -1, 0.005, 1.234, 1_000_000_000.01, Number.NaN, Number.POSITIVE_INFINITY, "1"]) {
            expect(ok(RMStockQuantitySchema, bad)).toBe(false);
        }
    });

    test("RM nonnegative quantity accepts zero but keeps the two-decimal rule", () => {
        expect(ok(RMStockNonnegativeQuantitySchema, 0)).toBe(true);
        expect(ok(RMStockNonnegativeQuantitySchema, 3.25)).toBe(true);
        expect(ok(RMStockNonnegativeQuantitySchema, -0.01)).toBe(false);
        expect(ok(RMStockNonnegativeQuantitySchema, 3.255)).toBe(false);
    });

    test("FG quantity is a positive integer; the nonnegative form accepts zero", () => {
        expect(ok(FGStockQuantitySchema, 3)).toBe(true);
        for (const bad of [0, -1, 1.5, 1_000_000_001, "3"]) expect(ok(FGStockQuantitySchema, bad)).toBe(false);
        expect(ok(FGStockNonnegativeQuantitySchema, 0)).toBe(true);
        expect(ok(FGStockNonnegativeQuantitySchema, 0.5)).toBe(false);
        expect(ok(FGStockNonnegativeQuantitySchema, -1)).toBe(false);
    });
});

describe("response balance quantities", () => {
    test("FG balance is a nonnegative integer above the command cap, up to the safe integer limit", () => {
        expect(ok(FGStockBalanceQuantitySchema, 0)).toBe(true);
        expect(ok(FGStockBalanceQuantitySchema, 1_200_000_000)).toBe(true);
        expect(ok(FGStockBalanceQuantitySchema, Number.MAX_SAFE_INTEGER)).toBe(true);
        for (const bad of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, "1"]) {
            expect(ok(FGStockBalanceQuantitySchema, bad)).toBe(false);
        }
    });

    test("RM balance is a nonnegative two-decimal number above the command cap", () => {
        for (const value of [0, 3.25, 8_456_892.37, 163_170_507.45, 1_200_000_000.55]) {
            expect(ok(RMStockBalanceQuantitySchema, value)).toBe(true);
        }
        for (const bad of [-0.01, 3.255, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Number.POSITIVE_INFINITY, "1"]) {
            expect(ok(RMStockBalanceQuantitySchema, bad)).toBe(false);
        }
    });

    test("the command quantities keep the 1,000,000,000 cap", () => {
        expect(ok(FGStockQuantitySchema, 1_000_000_001)).toBe(false);
        expect(ok(FGStockNonnegativeQuantitySchema, 1_000_000_001)).toBe(false);
        expect(ok(RMStockQuantitySchema, 1_000_000_001)).toBe(false);
        expect(ok(RMStockNonnegativeQuantitySchema, 1_000_000_001)).toBe(false);
    });
});

describe("stock text and date rules", () => {
    test("business date is a real YYYY-MM-DD calendar date", () => {
        expect(StockBusinessDateSchema.parse("2026-10-16")).toBe("2026-10-16");
        for (const bad of ["2026-02-30", "2026-13-01", "2026-1-01", "16-10-2026", "2026-10-16T00:00:00Z", ""]) {
            expect(ok(StockBusinessDateSchema, bad)).toBe(false);
        }
    });

    test("reason is trimmed 1-500 and notes are trimmed up to 2,000", () => {
        expect(StockReasonSchema.parse("  Cacat kemasan  ")).toBe("Cacat kemasan");
        expect(ok(StockReasonSchema, "   ")).toBe(false);
        expect(ok(StockReasonSchema, "x".repeat(501))).toBe(false);
        expect(StockNotesSchema.parse("  Catatan ")).toBe("Catatan");
        expect(ok(StockNotesSchema, "x".repeat(2001))).toBe(false);
    });
});

const rmDocument = {
    slug: "scd-2026-10-0001",
    document_number: "SCD-202610-0001",
    version: 1,
    status: "POSTED",
    operation: "RECLASSIFY",
    entity_type: "RM",
    item: { slug: "rm-a", code: "RM-A", name: "RM A" },
    location: { type: "WAREHOUSE", slug: "gudang-rm", name: "Gudang RM" },
    from_condition: "HOLD",
    to_condition: "GOOD",
    qty: 12.5,
    occurred_on: "2026-10-16",
    reason: "Lulus QC",
    notes: null,
    posting_group_id: "11111111-1111-4111-8111-111111111111",
    balances: {
        from: { before: 20, after: 7.5 },
        to: { before: 30, after: 42.5 },
    },
    movements: [
        { stock_condition: "HOLD", type: "OUT", qty: 12.5, qty_before: 20, qty_after: 7.5 },
        { stock_condition: "GOOD", type: "IN", qty: 12.5, qty_before: 30, qty_after: 42.5 },
    ],
    reversal_of: null,
    reversed_by: null,
    created_by: "staff@test.local",
    created_at: "2026-10-16T04:00:00.000Z",
};

describe("ResponseStockConditionSchema", () => {
    test("parses an RM document and converts created_at to Date", () => {
        const parsed = ResponseStockConditionSchema.parse(rmDocument);
        expect(parsed.created_at).toBeInstanceOf(Date);
        expect(parsed.balances.to.after).toBe(42.5);
        expect(parsed.movements).toHaveLength(2);
    });

    test("an FG document cannot carry HOLD and must keep integer quantities", () => {
        const fgDocument = {
            ...rmDocument,
            entity_type: "FG",
            from_condition: "GOOD",
            to_condition: "REJECT",
            qty: 3,
            balances: { from: { before: 50, after: 47 }, to: { before: 0, after: 3 } },
            movements: [
                { stock_condition: "GOOD", type: "OUT", qty: 3, qty_before: 50, qty_after: 47 },
                { stock_condition: "REJECT", type: "IN", qty: 3, qty_before: 0, qty_after: 3 },
            ],
        };
        expect(ok(ResponseStockConditionSchema, fgDocument)).toBe(true);
        expect(ok(ResponseStockConditionSchema, { ...fgDocument, to_condition: "HOLD" })).toBe(false);
        expect(ok(ResponseStockConditionSchema, { ...fgDocument, qty: 1.5 })).toBe(false);
    });

    test("balances and movement balances may exceed the command cap; the document qty may not", () => {
        const large = {
            ...rmDocument,
            balances: { from: { before: 1_200_000_012.55, after: 1_200_000_000.05 }, to: { before: 0, after: 12.5 } },
            movements: [
                { stock_condition: "HOLD", type: "OUT", qty: 12.5, qty_before: 1_200_000_012.55, qty_after: 1_200_000_000.05 },
                { stock_condition: "GOOD", type: "IN", qty: 12.5, qty_before: 0, qty_after: 12.5 },
            ],
        };
        expect(ok(ResponseStockConditionSchema, large)).toBe(true);
        expect(ok(ResponseStockConditionSchema, { ...large, qty: 1_000_000_001 })).toBe(false);
        expect(ok(ResponseStockConditionSchema, {
            ...large,
            movements: [{ stock_condition: "HOLD", type: "OUT", qty: 1_000_000_001, qty_before: 1_200_000_012.55, qty_after: 199_999_999.55 }],
        })).toBe(false);
    });

    test("rejects a response without condition fields, a bad version, or an unknown location type", () => {
        const { from_condition: _from, ...withoutCondition } = rmDocument;
        expect(ok(ResponseStockConditionSchema, withoutCondition)).toBe(false);
        expect(ok(ResponseStockConditionSchema, { ...rmDocument, version: 0 })).toBe(false);
        expect(ok(ResponseStockConditionSchema, { ...rmDocument, location: { ...rmDocument.location, type: "GLOBAL" } })).toBe(false);
        expect(ok(ResponseStockConditionSchema, { ...rmDocument, posting_group_id: "group-1" })).toBe(false);
    });
});

describe("QueryStockConditionSchema and ParamStockConditionSchema", () => {
    test("query applies list defaults and parses URL strings", () => {
        expect(QueryStockConditionSchema.parse({})).toEqual({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" });
        expect(QueryStockConditionSchema.parse({
            page: "2", take: "100", entity_type: "FG", status: "REVERSED", location_type: "OUTLET",
            location_slug: "toko-a", item_slug: "fg-1", date_from: "2026-10-01", date_to: "2026-10-31",
        })).toMatchObject({ page: 2, take: 100, entity_type: "FG", status: "REVERSED", location_type: "OUTLET" });
    });

    test("query rejects take above 100, page 0, and unknown sort or filter values", () => {
        for (const bad of [
            { take: "101" }, { take: "0" }, { page: "0" }, { sortBy: "qty" }, { sortOrder: "up" },
            { entity_type: "WIP" }, { status: "DRAFT" }, { location_type: "GLOBAL" }, { date_from: "2026-02-30" },
            { search: "x".repeat(101) },
        ]) {
            expect(ok(QueryStockConditionSchema, bad)).toBe(false);
        }
    });

    test("param requires a trimmed slug of 1-255 characters", () => {
        expect(ParamStockConditionSchema.parse({ slug: " scd-1 " }).slug).toBe("scd-1");
        expect(ok(ParamStockConditionSchema, { slug: "  " })).toBe(false);
        expect(ok(ParamStockConditionSchema, { slug: "x".repeat(256) })).toBe(false);
    });
});

describe("RMStockBalanceQuantitySchema decimal message (BR10, AC16)", () => {
  test("refuses one decimal too many with the same message and accepts two decimals", () => {
    const tooLong = RMStockBalanceQuantitySchema.safeParse(3.255);
    expect(tooLong.error?.issues.map((issue) => issue.message)).toContain("Maksimal 2 angka desimal");
    expect(RMStockBalanceQuantitySchema.safeParse(3.25).success).toBe(true);
  });
});
