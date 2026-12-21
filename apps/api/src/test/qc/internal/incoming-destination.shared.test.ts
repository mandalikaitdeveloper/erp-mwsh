import { describe, expect, test } from "bun:test";
import { assertDestinationFitsItem, destinationKindOfItem } from "../../../modules/application/qc/incoming/internal/incoming-destination.shared.js";

// T6a (design → Revision R2, BR13): the destination rule of #995 on the item type. An FG item goes to an FG destination, an RM item to an
// RM destination. No FG pair on an item: a Kertas Tester lot is its own FG item.
describe("destination rule on the item type (BR13)", () => {
    test("an FG item has the FG destination kind and an RM item the RM kind", () => {
        expect(destinationKindOfItem("FG")).toBe("FG");
        expect(destinationKindOfItem("RM")).toBe("RM");
    });

    test("accepts the destination kind of the item type", () => {
        expect(() => assertDestinationFitsItem("FG", "FG")).not.toThrow();
        expect(() => assertDestinationFitsItem("RM", "RM")).not.toThrow();
    });

    test("refuses an FG destination for an RM item and an RM destination for an FG item with QC_DESTINATION_MISMATCH", () => {
        expect(() => assertDestinationFitsItem("RM", "FG")).toThrow(expect.objectContaining({ statusCode: 400, code: "QC_DESTINATION_MISMATCH" }));
        expect(() => assertDestinationFitsItem("FG", "RM")).toThrow(expect.objectContaining({ statusCode: 400, code: "QC_DESTINATION_MISMATCH" }));
    });

    test("refuses an item without a destination kind", () => {
        expect(() => assertDestinationFitsItem("RM", null)).toThrow(expect.objectContaining({ code: "QC_DESTINATION_MISMATCH" }));
    });
});
