import { describe, expect, test } from "bun:test";
import {
  RequestPurchaseOrderApproveSchema,
  RequestPurchaseOrderCorrectionSchema,
  ResponsePurchaseApprovalSchema,
} from "./approval.schema.js";

describe("Purchase approval shared contract", () => {
  test("requires a correction reason", () => {
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({ expected_version: 2, reason: "" }).success).toBe(false);
    expect(RequestPurchaseOrderCorrectionSchema.safeParse({
      expected_version: 2,
      reason: "Perbaiki kuantitas item",
      corrections: [{ scope: "PO_ITEM", target_id: "item-1", field: "ordered_qty", reason: "Sesuaikan forecast" }],
    }).success).toBe(true);
  });

  test("uses optimistic locking for approval", () => {
    expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 2 }).success).toBe(true);
    expect(RequestPurchaseOrderApproveSchema.safeParse({ expected_version: 0 }).success).toBe(false);
  });

  test("parses an immutable approval attempt with correction history", () => {
    const result = ResponsePurchaseApprovalSchema.safeParse({
      id: "approval-1",
      submission_no: 1,
      po_version: 2,
      submitted_by: "staff@example.com",
      submitted_at: "2026-09-22T00:00:00.000Z",
      decision: "CORRECTION_REQUESTED",
      decided_by: "kepala@example.com",
      decided_at: "2026-09-22T01:00:00.000Z",
      reason: "Lengkapi payment term",
      created_at: "2026-09-22T00:00:00.000Z",
      corrections: [{
        id: "correction-1",
        scope: "PAYMENT_TERM",
        target_id: null,
        field: "due_date",
        previous_value: null,
        suggested_value: "2026-10-01",
        reason: "Tanggal jatuh tempo belum ada",
        status: "OPEN",
        addressed_at: null,
        created_at: "2026-09-22T01:00:00.000Z",
      }],
    });

    expect(result.success).toBe(true);
  });
});
