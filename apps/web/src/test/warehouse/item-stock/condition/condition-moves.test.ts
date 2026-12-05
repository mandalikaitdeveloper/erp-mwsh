import { describe, expect, it } from "vitest";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { conditionSourceQty } from "@/features/warehouse/item-stock/condition/condition-moves";

type Balance = ResponseItemStockItemDTO["balances"][number];
const balance: Balance = { location_slug: "wh-1", good_qty: 7, hold_qty: 0, reject_qty: 4, total_qty: 12, good_reserved_qty: 4, good_available_qty: 3, return_qty: 5, return_reserved_qty: 2, return_available_qty: 3 };

describe("conditionSourceQty (FD09: only the server field)", () => {
    it("reads Tersedia of Good and Sisa of Return from the server fields", () => {
        expect(conditionSourceQty(balance, "GOOD")).toBe(3);
        expect(conditionSourceQty(balance, "RETURN")).toBe(3);
    });
    it("shows nothing when the server sent no Sisa of Return, even if the raw balance is there", () => {
        expect(conditionSourceQty({ ...balance, return_available_qty: undefined }, "RETURN")).toBeUndefined();
    });
    it("has no value without a balance, and none for Reject (no move starts there)", () => {
        expect(conditionSourceQty(undefined, "GOOD")).toBeUndefined();
        expect(conditionSourceQty(balance, "REJECT")).toBeUndefined();
    });
});
