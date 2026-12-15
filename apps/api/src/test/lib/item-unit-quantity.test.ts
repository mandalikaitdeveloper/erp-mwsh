import { describe, expect, it } from "bun:test";
import { itemUnitQuantity } from "../../lib/item-unit-quantity.js";

// S4-2b T10 (N8, BR15): the item-unit quantity of a line (quantity × n ÷ d) is whole for an FG item and has at most 2
// decimals for an RM item. The caller names the error code; the default is the PO code of S4-1.
const FG = { type: "FG" as const, unit: { name: "PCS" } };
const RM = { type: "RM" as const, unit: { name: "PCS" } };
const ROLL = { n: "500", d: "1" };
const ONE = { n: "1", d: "1" };
const HALF = { n: "1", d: "2" };

describe("itemUnitQuantity", () => {
    it("returns the exact item-unit quantity of a whole conversion", () => {
        expect(itemUnitQuantity(RM, 3, ROLL, "ROLL", ["qty"]).toString()).toBe("1500");
        expect(itemUnitQuantity(FG, 10, ONE, "PCS", ["qty"]).toString()).toBe("10");
    });

    it("keeps 2 decimals for an RM item and refuses 3 decimals", () => {
        expect(itemUnitQuantity(RM, 1.5, ONE, "KG", ["qty"]).toString()).toBe("1.5");
        expect(() => itemUnitQuantity(RM, "1.005", ONE, "KG", ["qty"])).toThrow(
            expect.objectContaining({ statusCode: 422, code: "VALIDATION_ERROR" }),
        );
    });

    it("refuses a fraction for an FG item with the message and the path of the caller", () => {
        let thrown: unknown;
        try {
            itemUnitQuantity(FG, 10.5, ONE, "PCS", ["items", 2, "received_qty"]);
        } catch (error) {
            thrown = error;
        }
        expect(thrown).toMatchObject({
            statusCode: 422,
            code: "VALIDATION_ERROR",
            message: "Jumlah 10.5 PCS = 10.5 PCS; jumlah dalam satuan item harus bilangan bulat",
            details: [{ path: ["items", 2, "received_qty"], message: "Jumlah 10.5 PCS = 10.5 PCS; jumlah dalam satuan item harus bilangan bulat" }],
        });
    });

    it("applies the factor before the check, so 1 line unit of 1/2 gives a fraction for FG", () => {
        expect(() => itemUnitQuantity(FG, 1, HALF, "BOX", ["qty"])).toThrow(expect.objectContaining({ statusCode: 422 }));
        expect(itemUnitQuantity(FG, 2, HALF, "BOX", ["qty"]).toString()).toBe("1");
    });

    it("answers with the error code of the caller", () => {
        expect(() => itemUnitQuantity(FG, 10.5, ONE, "PCS", ["qty"], "QC_ITEM_UNIT_QTY_INVALID")).toThrow(
            expect.objectContaining({ statusCode: 422, code: "QC_ITEM_UNIT_QTY_INVALID" }),
        );
    });
});
