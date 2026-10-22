import { describe, expect, test } from "bun:test";
import { warehouseDestinationKind } from "../../lib/warehouse-destination.js";

describe("warehouseDestinationKind (README BR1)", () => {
    const row = (type: Array<"RAW_MATERIAL" | "FINISH_GOODS">, stock_role: "STANDARD" | "QC_INCOMING" = "STANDARD", deleted = false) =>
        ({ type, stock_role, deleted_at: deleted ? new Date() : null });

    test("a STANDARD RAW_MATERIAL warehouse is RM, also when it is FINISH_GOODS too", () => {
        expect(warehouseDestinationKind(row(["RAW_MATERIAL"]))).toBe("RM");
        expect(warehouseDestinationKind(row(["RAW_MATERIAL", "FINISH_GOODS"]))).toBe("RM");
    });

    test("a STANDARD warehouse that is FINISH_GOODS only is FG", () => {
        expect(warehouseDestinationKind(row(["FINISH_GOODS"]))).toBe("FG");
    });

    test("a QC warehouse, a deleted warehouse, or no type is not a destination", () => {
        expect(warehouseDestinationKind(row(["RAW_MATERIAL"], "QC_INCOMING"))).toBeNull();
        expect(warehouseDestinationKind(row(["FINISH_GOODS"], "STANDARD", true))).toBeNull();
        expect(warehouseDestinationKind(row([]))).toBeNull();
    });
});
