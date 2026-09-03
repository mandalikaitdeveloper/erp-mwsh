import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import {
    calculatePurchaseOrderCharges,
    calculatePurchaseOrderTotals,
} from "../../../modules/application/purchase/po/po.service.js";

const d = (value: string): Prisma.Decimal => new Prisma.Decimal(value);

describe("purchase order charge calculations", () => {
    test("rounds every charge independently against the item subtotal", () => {
        const result = calculatePurchaseOrderCharges(d("333.33"), d("16000"), [
            { label: "PPN", charge_type: "PERCENT", percent_value: 11 },
            { label: "Freight", charge_type: "FIXED", fixed_amount: 10 },
        ]);

        expect(result.charges.map((charge) => charge.amount.toFixed(2))).toEqual(["36.67", "10.00"]);
        expect(result.charges.map((charge) => charge.amountIdr.toFixed(2))).toEqual(["586720.00", "160000.00"]);
    });

    test("adds charges to the grand total while preserving the item subtotal", () => {
        const result = calculatePurchaseOrderTotals(
            [{ orderedQty: d("10"), unitPrice: d("1000") }],
            d("1"),
            [{ label: "PPN", charge_type: "PERCENT", percent_value: 11 }],
        );

        expect(result.subtotalAmount.toFixed(2)).toBe("10000.00");
        expect(result.totalAmount.toFixed(2)).toBe("11100.00");
    });
});
