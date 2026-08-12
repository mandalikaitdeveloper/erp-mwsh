import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import {
    assertCancellationDistribution,
    derivePurchaseOrderSource,
    derivePurchaseOrderStatus,
} from "../../../modules/application/purchase/po/internal/po-invariants.shared.js";

describe("Purchase domain invariants", () => {
    test("derives source and lifecycle status", () => {
        expect(derivePurchaseOrderSource([{ ordered: "10", allocated: "10" }])).toBe("FORECAST_WORK_ORDER");
        expect(derivePurchaseOrderSource([{ ordered: "10", allocated: "0" }])).toBe("MANUAL");
        expect(derivePurchaseOrderSource([{ ordered: "10", allocated: "6" }])).toBe("MIXED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "10", netReceived: "0" }])).toBe("CANCELLED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "0", netReceived: "0" }])).toBe("ORDERED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "0", netReceived: "4" }])).toBe("PARTIALLY_RECEIVED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "0", netReceived: "10" }])).toBe("RECEIVED");
    });

    test("requires exact cancellation distribution", () => {
        expect(() => assertCancellationDistribution({
            itemCancelQty: new Prisma.Decimal(10),
            allocationCancelQty: new Prisma.Decimal(6),
            manualCancelQty: new Prisma.Decimal(3),
        })).toThrow("Distribusi pembatalan harus sama dengan pembatalan item");
    });
});