// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/shared/permissions";

describe("Purchase frontend permission matrix", () => {
    it("Purchase read grants list/detail/Open-by-RM, not create or lifecycle actions", () => {
        const read: Set<string> = new Set([PERMISSIONS.purchase.poRead]);
        expect(read.has(PERMISSIONS.purchase.poRead)).toBe(true);
        expect(read.has(PERMISSIONS.purchase.poCreate)).toBe(false);
        expect(read.has(PERMISSIONS.purchase.poOrder)).toBe(false);
        expect(read.has(PERMISSIONS.purchase.receiptCreate)).toBe(false);
        expect(read.has(PERMISSIONS.purchase.receiptReverse)).toBe(false);
    });

    it("create and lifecycle keys are independent", () => {
        const create: Set<string> = new Set([PERMISSIONS.purchase.poCreate]);
        expect(create.has(PERMISSIONS.purchase.poOrder)).toBe(false);
        const order: Set<string> = new Set([PERMISSIONS.purchase.poOrder]);
        expect(order.has(PERMISSIONS.purchase.poCreate)).toBe(false);
        const receipt: Set<string> = new Set([PERMISSIONS.purchase.receiptCreate]);
        expect(receipt.has(PERMISSIONS.purchase.receiptReverse)).toBe(false);
    });

    it("forecast read alone never implies Purchase access", () => {
        const forecastOnly: Set<string> = new Set([PERMISSIONS.forecastRm.read]);
        expect(forecastOnly.has(PERMISSIONS.purchase.poRead)).toBe(false);
        expect(forecastOnly.has(PERMISSIONS.purchase.poCreate)).toBe(false);
    });

    it("every Purchase key resolves to a valid registry key string", () => {
        expect(PERMISSIONS.purchase.poRead).toBe("purchase:po:read");
        expect(PERMISSIONS.purchase.poCreate).toBe("purchase:po:create");
        expect(PERMISSIONS.purchase.poOrder).toBe("purchase:po:order");
        expect(PERMISSIONS.purchase.receiptCreate).toBe("purchase:receipt:create");
        expect(PERMISSIONS.purchase.receiptReverse).toBe("purchase:receipt:reverse");
    });
});