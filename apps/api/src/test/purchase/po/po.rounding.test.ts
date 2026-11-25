import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { round2, roundUnitPrice } from "../../../modules/application/purchase/internal/purchase-order.shared.js";

const d = (value: string): Prisma.Decimal => new Prisma.Decimal(value);

describe("purchase order rounding primitives", () => {
    test("round2 rounds a half cent up, away from zero, in Decimal", () => {
        expect(round2(d("1.005")).toFixed(2)).toBe("1.01");
        expect(round2(d("-1.005")).toFixed(2)).toBe("-1.01");
    });

    test("float arithmetic loses the half cent that Decimal keeps", () => {
        // Why the Decimal primitive exists: 1.005 is stored as 1.00499999... in float.
        expect(Math.round(1.005 * 100) / 100).toBe(1);
    });

    test("roundUnitPrice keeps 4 decimals and rounds the fifth half up", () => {
        expect(roundUnitPrice(d("0.00005")).toString()).toBe("0.0001");
    });
});
