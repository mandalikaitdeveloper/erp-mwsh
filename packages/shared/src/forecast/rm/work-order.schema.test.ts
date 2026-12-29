import { describe, expect, test } from "bun:test";
import { RMWorkOrderChangeType } from "../../enums.ts";
import {
  RequestRmWorkOrderCorrectionSchema, RequestRmWorkOrderSaveSchema, ResponseRmWorkOrderHistorySchema,
} from "./work-order.schema.ts";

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

  test("the change type list holds PO_RETURNED last (PU3)", () => {
    expect([...RMWorkOrderChangeType]).toEqual([
      "CREATED", "QUANTITY_UPDATED", "APPROVED", "RESET", "CORRECTION_UPDATED", "CORRECTION_CLEARED", "PO_ALLOCATED", "PRIORITY_UPDATED", "PO_RETURNED",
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

describe("WO quantity upper bound (B2-R1-F2, BR28): the bound of the PO line quantity", () => {
  const ITEM = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";
  const save = (quantity: number) => RequestRmWorkOrderSaveSchema.safeParse({
    item_id: ITEM, month: 3, year: 2027, work_order_quantity: quantity, expected_work_order_id: null, expected_version: 0,
  });
  const correction = (quantity: number | null) => RequestRmWorkOrderCorrectionSchema.safeParse({ month: 3, year: 2027, quantity, expected_version: 0 });

  test("the save accepts 1,000,000,000 and refuses a quantity above it", () => {
    expect(save(1_000_000_000).success).toBe(true);
    expect(save(1_000_000_000.01).success).toBe(false);
    expect(save(1_000_000_001).success).toBe(false);
  });

  test("the correction accepts 1,000,000,000 and refuses a quantity above it", () => {
    expect(correction(1_000_000_000).success).toBe(true);
    expect(correction(null).success).toBe(true);
    expect(correction(1_000_000_001).success).toBe(false);
  });
});
