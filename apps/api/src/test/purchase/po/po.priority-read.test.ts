import { describe, expect, test } from "bun:test";
import { linePriority, prioritySummary } from "../../../modules/application/purchase/internal/purchase-order-priority.shared.js";

// PU1 T11 (BR4, BR19; data.md → Line Priority): the Priority of a line is a read, never a stored fact of a WO line.
describe("linePriority", () => {
    test("an allocation snapshot wins over manual_priority", () => {
        expect(linePriority({ manual_priority: "NON_PRIORITY", allocations: [{ work_order_priority: "PRIORITY" }] })).toBe("PRIORITY");
        expect(linePriority({ manual_priority: "PRIORITY", allocations: [{ work_order_priority: "NON_PRIORITY" }] })).toBe("NON_PRIORITY");
    });

    test("one PRIORITY allocation makes the line PRIORITY", () => {
        expect(linePriority({ manual_priority: null, allocations: [{ work_order_priority: "NON_PRIORITY" }, { work_order_priority: "PRIORITY" }] })).toBe("PRIORITY");
    });

    test("a legacy allocation without a snapshot reads NON_PRIORITY, even when manual_priority is PRIORITY (BR4)", () => {
        expect(linePriority({ manual_priority: "PRIORITY", allocations: [{ work_order_priority: null }] })).toBe("NON_PRIORITY");
    });

    test("a manual line reads manual_priority, or NON_PRIORITY when it is null (BR19)", () => {
        expect(linePriority({ manual_priority: "PRIORITY", allocations: [] })).toBe("PRIORITY");
        expect(linePriority({ manual_priority: "NON_PRIORITY", allocations: [] })).toBe("NON_PRIORITY");
        expect(linePriority({ manual_priority: null, allocations: [] })).toBe("NON_PRIORITY");
    });
});

describe("prioritySummary", () => {
    test("0 lines gives null", () => {
        expect(prioritySummary([])).toBeNull();
    });

    test("every line the same gives that Priority", () => {
        expect(prioritySummary(["PRIORITY", "PRIORITY"])).toBe("PRIORITY");
        expect(prioritySummary(["NON_PRIORITY"])).toBe("NON_PRIORITY");
    });

    test("both values give MIXED", () => {
        expect(prioritySummary(["PRIORITY", "NON_PRIORITY", "PRIORITY"])).toBe("MIXED");
    });
});
