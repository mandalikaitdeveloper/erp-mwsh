import { describe, expect, it } from "vitest";
import {
    RMStockQuantitySchema,
    RMStockNonnegativeQuantitySchema,
    FGStockQuantitySchema,
    FGStockNonnegativeQuantitySchema,
    StockBusinessDateSchema,
} from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import {
    RMStockConditionEnumSchema,
    FGStockConditionEnumSchema,
    WarehouseStockRoleEnumSchema,
} from "@erp/shared/enums";
import { RequestRejectFGSchema } from "@erp/shared/inventory/fg/stock/reject/reject.schema";
import { RequestAdjustRMStockSchema } from "@erp/shared/inventory/rm/stock/stock.schema";
import { RequestAdjustFGStockSchema } from "@erp/shared/inventory/fg/stock/stock.schema";

describe("stock contract schemas and precision rules", () => {
    describe("RM quantity rules", () => {
        it("accepts valid RM quantities with up to 2 decimal places", () => {
            expect(RMStockQuantitySchema.safeParse(10).success).toBe(true);
            expect(RMStockQuantitySchema.safeParse(0.25).success).toBe(true);
            expect(RMStockQuantitySchema.safeParse(100.5).success).toBe(true);
            expect(RMStockNonnegativeQuantitySchema.safeParse(0).success).toBe(true);
        });

        it("rejects RM quantities with more than 2 decimal places or negative values", () => {
            expect(RMStockQuantitySchema.safeParse(0.123).success).toBe(false);
            expect(RMStockQuantitySchema.safeParse(-5).success).toBe(false);
            expect(RMStockQuantitySchema.safeParse(0).success).toBe(false);
            expect(RMStockNonnegativeQuantitySchema.safeParse(-0.01).success).toBe(false);
        });
    });

    describe("FG quantity rules", () => {
        it("accepts positive integer FG quantities", () => {
            expect(FGStockQuantitySchema.safeParse(1).success).toBe(true);
            expect(FGStockQuantitySchema.safeParse(50).success).toBe(true);
            expect(FGStockNonnegativeQuantitySchema.safeParse(0).success).toBe(true);
        });

        it("rejects fractional or negative FG quantities", () => {
            expect(FGStockQuantitySchema.safeParse(1.5).success).toBe(false);
            expect(FGStockQuantitySchema.safeParse(0.1).success).toBe(false);
            expect(FGStockQuantitySchema.safeParse(-1).success).toBe(false);
            expect(FGStockQuantitySchema.safeParse(0).success).toBe(false);
            expect(FGStockNonnegativeQuantitySchema.safeParse(2.5).success).toBe(false);
            expect(FGStockNonnegativeQuantitySchema.safeParse(-1).success).toBe(false);
        });
    });

    describe("stock condition enums", () => {
        it("supports GOOD, HOLD, REJECT for RM", () => {
            expect(RMStockConditionEnumSchema.safeParse("GOOD").success).toBe(true);
            expect(RMStockConditionEnumSchema.safeParse("HOLD").success).toBe(true);
            expect(RMStockConditionEnumSchema.safeParse("REJECT").success).toBe(true);
            expect(RMStockConditionEnumSchema.safeParse("OTHER").success).toBe(false);
        });

        it("supports GOOD, REJECT for FG and strictly rejects HOLD", () => {
            expect(FGStockConditionEnumSchema.safeParse("GOOD").success).toBe(true);
            expect(FGStockConditionEnumSchema.safeParse("REJECT").success).toBe(true);
            expect(FGStockConditionEnumSchema.safeParse("HOLD").success).toBe(false);
        });

        it("supports STANDARD and QC_INCOMING for warehouse stock role", () => {
            expect(WarehouseStockRoleEnumSchema.safeParse("STANDARD").success).toBe(true);
            expect(WarehouseStockRoleEnumSchema.safeParse("QC_INCOMING").success).toBe(true);
            expect(WarehouseStockRoleEnumSchema.safeParse("OTHER").success).toBe(false);
        });
    });

    describe("StockBusinessDateSchema", () => {
        it("accepts valid calendar dates in YYYY-MM-DD", () => {
            expect(StockBusinessDateSchema.safeParse("2026-10-16").success).toBe(true);
            expect(StockBusinessDateSchema.safeParse("2024-02-29").success).toBe(true);
        });

        it("rejects invalid calendar dates or non-matching formats", () => {
            expect(StockBusinessDateSchema.safeParse("2026-02-31").success).toBe(false);
            expect(StockBusinessDateSchema.safeParse("2026-13-01").success).toBe(false);
            expect(StockBusinessDateSchema.safeParse("16-10-2026").success).toBe(false);
            expect(StockBusinessDateSchema.safeParse("2026/10/16").success).toBe(false);
        });
    });

    describe("RequestRejectFGSchema", () => {
        it("validates complete reject FG payload with UUID idempotency key", () => {
            const valid = {
                fg_slug: "parfum-vanilla",
                location_type: "WAREHOUSE",
                location_slug: "gudang-utama",
                occurred_on: "2026-10-16",
                qty: 12,
                reason: "Kemasan bocor",
                notes: "Lot 89",
                idempotency_key: "11111111-1111-4111-8111-111111111111",
            };
            expect(RequestRejectFGSchema.safeParse(valid).success).toBe(true);
        });

        it("rejects payload missing idempotency key or non-UUID key", () => {
            const missingKey = {
                fg_slug: "parfum-vanilla",
                location_type: "WAREHOUSE",
                location_slug: "gudang-utama",
                occurred_on: "2026-10-16",
                qty: 12,
                reason: "Kemasan bocor",
            };
            expect(RequestRejectFGSchema.safeParse(missingKey).success).toBe(false);

            const invalidKey = {
                ...missingKey,
                idempotency_key: "not-a-uuid",
            };
            expect(RequestRejectFGSchema.safeParse(invalidKey).success).toBe(false);
        });
    });

    describe("Adjustment schemas idempotency requirements", () => {
        it("requires valid UUID idempotency_key on RM adjust", () => {
            const validRM = {
                rm_slug: "rm-alcohol",
                location_slug: "wh-rm",
                mode: "IN",
                qty: 5.5,
                reason: "Restock",
                idempotency_key: "22222222-2222-4222-8222-222222222222",
            };
            expect(RequestAdjustRMStockSchema.safeParse(validRM).success).toBe(true);
            expect(RequestAdjustRMStockSchema.safeParse({ ...validRM, idempotency_key: undefined }).success).toBe(false);
            expect(RequestAdjustRMStockSchema.safeParse({ ...validRM, idempotency_key: "abc" }).success).toBe(false);
        });

        it("requires valid UUID idempotency_key on FG adjust", () => {
            const validFG = {
                fg_slug: "fg-parfum",
                location_slug: "wh-fg",
                mode: "OUT",
                qty: 2,
                reason: "Sample",
                idempotency_key: "33333333-3333-4333-8333-333333333333",
            };
            expect(RequestAdjustFGStockSchema.safeParse(validFG).success).toBe(true);
            expect(RequestAdjustFGStockSchema.safeParse({ ...validFG, idempotency_key: undefined }).success).toBe(false);
            expect(RequestAdjustFGStockSchema.safeParse({ ...validFG, idempotency_key: "123" }).success).toBe(false);
        });
    });

    describe("Production quantity number boundaries reaching service schemas", () => {
        it("accepts valid 2-decimal RM adjustment and rejects 3+ decimals or non-positive", () => {
            const baseRM = {
                rm_slug: "rm-alcohol",
                location_slug: "wh-rm",
                mode: "IN" as const,
                reason: "Penerimaan PO",
                idempotency_key: "22222222-2222-4222-8222-222222222222",
            };
            expect(RequestAdjustRMStockSchema.safeParse({ ...baseRM, qty: 10.55 }).success).toBe(true);
            expect(RequestAdjustRMStockSchema.safeParse({ ...baseRM, qty: 10 }).success).toBe(true);
            expect(RequestAdjustRMStockSchema.safeParse({ ...baseRM, qty: 0.01 }).success).toBe(true);

            expect(RequestAdjustRMStockSchema.safeParse({ ...baseRM, qty: 10.555 }).success).toBe(false);
            expect(RequestAdjustRMStockSchema.safeParse({ ...baseRM, qty: 0 }).success).toBe(false);
            expect(RequestAdjustRMStockSchema.safeParse({ ...baseRM, qty: -5 }).success).toBe(false);
        });

        it("accepts integer FG adjustment and reject, and rejects decimal numbers", () => {
            const baseFG = {
                fg_slug: "fg-parfum",
                location_slug: "wh-fg",
                mode: "OUT" as const,
                reason: "Sampel",
                idempotency_key: "33333333-3333-4333-8333-333333333333",
            };
            expect(RequestAdjustFGStockSchema.safeParse({ ...baseFG, qty: 42 }).success).toBe(true);
            expect(RequestAdjustFGStockSchema.safeParse({ ...baseFG, qty: 1 }).success).toBe(true);

            expect(RequestAdjustFGStockSchema.safeParse({ ...baseFG, qty: 42.5 }).success).toBe(false);
            expect(RequestAdjustFGStockSchema.safeParse({ ...baseFG, qty: 42.9 }).success).toBe(false);
            expect(RequestAdjustFGStockSchema.safeParse({ ...baseFG, qty: 0 }).success).toBe(false);

            const baseReject = {
                fg_slug: "fg-parfum",
                location_type: "WAREHOUSE" as const,
                location_slug: "wh-fg",
                occurred_on: "2026-10-16",
                reason: "Kemasan rusak",
                idempotency_key: "44444444-4444-4444-8444-444444444444",
            };
            expect(RequestRejectFGSchema.safeParse({ ...baseReject, qty: 5 }).success).toBe(true);
            expect(RequestRejectFGSchema.safeParse({ ...baseReject, qty: 5.5 }).success).toBe(false);
            expect(RequestRejectFGSchema.safeParse({ ...baseReject, qty: 0 }).success).toBe(false);
        });
    });
});
