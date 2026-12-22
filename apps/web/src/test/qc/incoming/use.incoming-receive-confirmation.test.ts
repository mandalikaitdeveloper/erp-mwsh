import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { receiveConfirmationOf } from "@/features/qc/incoming/use.incoming";

// receive-quantity-difference AC4, AC19 (plan N6): the hook reads the 422 details with the shared schema; the dialog only asks.
describe("receiveConfirmationOf", () => {
  const items = [{ po_item_slug: "po-item-a", reference_qty: 90, received_qty: 110 }];
  const refusal = (code: string, details: unknown) => new ApiClientError(422, "x", { code, details });

  it("returns the items of QC_RECEIVE_CONFIRMATION_REQUIRED", () => {
    expect(receiveConfirmationOf(refusal("QC_RECEIVE_CONFIRMATION_REQUIRED", { items }))).toEqual(items);
  });

  it("returns null for another code, another shape, or another error", () => {
    expect(receiveConfirmationOf(refusal("QC_QUANTITY_MISMATCH", { items }))).toBeNull();
    expect(receiveConfirmationOf(refusal("QC_RECEIVE_CONFIRMATION_REQUIRED", [{ path: ["items", 0], message: "x" }]))).toBeNull();
    expect(receiveConfirmationOf(refusal("QC_RECEIVE_CONFIRMATION_REQUIRED", { items: [] }))).toBeNull();
    expect(receiveConfirmationOf(new Error("network"))).toBeNull();
  });
});
