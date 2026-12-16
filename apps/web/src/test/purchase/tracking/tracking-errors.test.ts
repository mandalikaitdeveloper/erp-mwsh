import { describe, expect, test } from "vitest";
import { ApiClientError } from "@/lib/api";
import * as trackingErrors from "@/features/purchase/tracking/tracking-errors";
import {
    WAREHOUSE_MAIN_NOT_SET_MESSAGE,
    isQcDestinationNotAllowedError,
    isTerminalTrackingError,
    isWarehouseMainNotSetError,
} from "@/features/purchase/tracking/tracking-errors";
import {
    TRACKING_SHIPMENT_CREATE_POST_REPLAY_CODES,
    TRACKING_SHIPMENT_UPDATE_POST_REPLAY_CODES,
} from "@/features/purchase/tracking/use.tracking";

const conflict = (code: string) => new ApiClientError(409, "Server message", { success: false, code, message: "Server message" });

// BR22 is gone (S4-2): a shipment save of an item PO is no longer refused with QC_ITEM_FLOW_PENDING.
describe("the BR22 helpers are removed", () => {
    test("tracking-errors exports no QC_ITEM_FLOW_PENDING helper or message", () => {
        expect(trackingErrors).not.toHaveProperty("isQcItemFlowPendingError");
        expect(trackingErrors).not.toHaveProperty("QC_ITEM_FLOW_PENDING_MESSAGE");
    });

    test("a replay never expects the removed code", () => {
        expect(TRACKING_SHIPMENT_CREATE_POST_REPLAY_CODES).not.toContain("QC_ITEM_FLOW_PENDING");
        expect(TRACKING_SHIPMENT_UPDATE_POST_REPLAY_CODES).not.toContain("QC_ITEM_FLOW_PENDING");
    });
});

// AC45, BR13, BR34: a shipment save names the main holder of the destination type; without one the save answers 409.
describe("isWarehouseMainNotSetError (AC45)", () => {
    test("is true only for the 409 with the code WAREHOUSE_MAIN_NOT_SET", () => {
        expect(isWarehouseMainNotSetError(conflict("WAREHOUSE_MAIN_NOT_SET"))).toBe(true);
        expect(isWarehouseMainNotSetError(conflict("STALE_VERSION"))).toBe(false);
        expect(isWarehouseMainNotSetError(new ApiClientError(422, "x", { code: "WAREHOUSE_MAIN_NOT_SET" }))).toBe(false);
        expect(isWarehouseMainNotSetError(new ApiClientError(409, "x"))).toBe(false);
        expect(isWarehouseMainNotSetError(new Error("WAREHOUSE_MAIN_NOT_SET"))).toBe(false);
    });

    test("is a definite refusal and not a terminal access error", () => {
        expect(isTerminalTrackingError(conflict("WAREHOUSE_MAIN_NOT_SET"))).toBe(false);
    });

    test("has the Indonesian message of the contract", () => {
        expect(WAREHOUSE_MAIN_NOT_SET_MESSAGE).toBe("Gudang utama belum diatur");
    });
});

// AC12, BR13: a destination that is not the main holder of an allowed type answers 422.
describe("isQcDestinationNotAllowedError (AC12)", () => {
    test("is true only for the 422 with the code QC_DESTINATION_NOT_ALLOWED", () => {
        expect(isQcDestinationNotAllowedError(new ApiClientError(422, "x", { success: false, code: "QC_DESTINATION_NOT_ALLOWED" }))).toBe(true);
        expect(isQcDestinationNotAllowedError(new ApiClientError(422, "x", { code: "VALIDATION_ERROR" }))).toBe(false);
        expect(isQcDestinationNotAllowedError(conflict("QC_DESTINATION_NOT_ALLOWED"))).toBe(false);
        expect(isQcDestinationNotAllowedError(new ApiClientError(422, "x"))).toBe(false);
        expect(isQcDestinationNotAllowedError(new Error("QC_DESTINATION_NOT_ALLOWED"))).toBe(false);
    });
});
