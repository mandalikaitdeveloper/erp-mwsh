import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { conditionMoveText, reverseInsufficientMessage } from "@/features/warehouse/item-stock/condition/condition-view";

describe("conditionMoveText", () => {
    it.each([
        ["GOOD", "REJECT", "Good → Reject"],
        ["GOOD", "RETURN", "Good → Return"],
        ["RETURN", "REJECT", "Return → Reject"],
    ] as const)("shows %s to %s of a move", (from, to, text) => {
        expect(conditionMoveText({ operation: "RECLASSIFY", from_condition: from, to_condition: to })).toBe(text);
    });
    it("shows a reversal with Balik and the direction the stock moves back", () => {
        expect(conditionMoveText({ operation: "REVERSAL", from_condition: "RETURN", to_condition: "GOOD" })).toBe("Balik: Return → Good");
    });
});

describe("reverseInsufficientMessage (AC131)", () => {
    it("names the condition and the Sisa from the details", () => {
        const error = new ApiClientError(400, "x", { code: "STOCK_INSUFFICIENT", details: [{ on_hand_qty: 1, reserved_qty: 0, available_qty: 1 }] });
        expect(reverseInsufficientMessage(error, "RETURN")).toBe("Tidak dapat dibalik: sisa Return tidak cukup (Sisa: 1)");
    });
    it("falls back to Sisa 0 when the details have no value", () => {
        expect(reverseInsufficientMessage(new ApiClientError(400, "x", { code: "STOCK_INSUFFICIENT" }), "REJECT")).toBe("Tidak dapat dibalik: sisa Reject tidak cukup (Sisa: 0)");
    });
});
