import { describe, expect, test } from "vitest";
import { ApiClientError } from "@/lib/api";
import {
    QC_ITEM_FLOW_PENDING_MESSAGE,
    isQcItemFlowPendingError,
    isTerminalTrackingError,
} from "@/features/purchase/tracking/tracking-errors";
import {
    TRACKING_SHIPMENT_CREATE_POST_REPLAY_CODES,
    TRACKING_SHIPMENT_UPDATE_POST_REPLAY_CODES,
} from "@/features/purchase/tracking/use.tracking";

const conflict = (code: string) => new ApiClientError(409, "Server message", { success: false, code, message: "Server message" });

// BR22, AC23: a shipment save with a document or a destination on an item PO is refused with 409 QC_ITEM_FLOW_PENDING.
describe("isQcItemFlowPendingError (BR22)", () => {
    test("is true for the 409 with the code QC_ITEM_FLOW_PENDING", () => {
        expect(isQcItemFlowPendingError(conflict("QC_ITEM_FLOW_PENDING"))).toBe(true);
    });

    test("is false for another 409 code, another status, a body without a code, and a plain error", () => {
        expect(isQcItemFlowPendingError(conflict("STALE_VERSION"))).toBe(false);
        expect(isQcItemFlowPendingError(new ApiClientError(422, "x", { code: "QC_ITEM_FLOW_PENDING" }))).toBe(false);
        expect(isQcItemFlowPendingError(new ApiClientError(409, "x"))).toBe(false);
        expect(isQcItemFlowPendingError(new Error("QC_ITEM_FLOW_PENDING"))).toBe(false);
    });

    test("is a definite refusal: it keeps the form, it is not a terminal access error, and a replay never expects it", () => {
        expect(isTerminalTrackingError(conflict("QC_ITEM_FLOW_PENDING"))).toBe(false);
        expect(TRACKING_SHIPMENT_CREATE_POST_REPLAY_CODES).not.toContain("QC_ITEM_FLOW_PENDING");
        expect(TRACKING_SHIPMENT_UPDATE_POST_REPLAY_CODES).not.toContain("QC_ITEM_FLOW_PENDING");
    });

    test("has one Indonesian message that names the cause", () => {
        expect(QC_ITEM_FLOW_PENDING_MESSAGE).toContain("QC");
    });
});
