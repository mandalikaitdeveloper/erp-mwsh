import { describe, expect, test } from "bun:test";
import { RMWorkOrderChangeType } from "../../enums.ts";
import { ResponseRmWorkOrderHistorySchema } from "./work-order.schema.ts";

describe("WO history Priority change (recommendation-approval data.md → RMWorkOrderChange, P1-R5-F3)", () => {
  const priorityRow = {
    id: "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f",
    work_order_id: 7,
    type: "PRIORITY_UPDATED",
    before: { priority: "NON_PRIORITY" },
    after: { priority: "PRIORITY" },
    reason: null,
    created_by: "ppic@example.com",
    created_at: "2027-01-05T08:00:00.000Z",
  };

  test("the change type list holds PRIORITY_UPDATED last", () => {
    expect([...RMWorkOrderChangeType]).toEqual([
      "CREATED", "QUANTITY_UPDATED", "APPROVED", "RESET", "CORRECTION_UPDATED", "CORRECTION_CLEARED", "PO_ALLOCATED", "PRIORITY_UPDATED",
    ]);
  });

  test("parses a PRIORITY_UPDATED row and keeps before.priority and after.priority", () => {
    const parsed = ResponseRmWorkOrderHistorySchema.parse(priorityRow);
    expect(parsed.type).toBe("PRIORITY_UPDATED");
    expect(parsed.before?.priority).toBe("NON_PRIORITY");
    expect(parsed.after.priority).toBe("PRIORITY");
  });

  test("refuses a Priority value outside the enum", () => {
    expect(ResponseRmWorkOrderHistorySchema.safeParse({ ...priorityRow, after: { priority: "HIGH" } }).success).toBe(false);
  });

  test("an old quantity row without priority still parses", () => {
    const parsed = ResponseRmWorkOrderHistorySchema.parse({
      ...priorityRow, type: "QUANTITY_UPDATED", before: { quantity: 1, version: 1 }, after: { quantity: 2, version: 2 },
    });
    expect(parsed.after).not.toHaveProperty("priority");
  });
});
