import { describe, expect, test } from "vitest";
import { ApiClientError } from "@/lib/api";
import {
    WAREHOUSE_MAIN_NOT_SET_MESSAGE,
    isPenyerahanStateInvalidError,
    isWarehouseMainNotSetError,
} from "@/features/qc/penyerahan/penyerahan-errors";

const failure = (status: number, code: string) => new ApiClientError(status, "Server message", { success: false, code, message: "Server message" });

// AC45, BR34: the submit answers 409 WAREHOUSE_MAIN_NOT_SET when the main holder of the destination type is missing.
describe("isWarehouseMainNotSetError", () => {
    test("is true only for the 409 with the code WAREHOUSE_MAIN_NOT_SET", () => {
        expect(isWarehouseMainNotSetError(failure(409, "WAREHOUSE_MAIN_NOT_SET"))).toBe(true);
        expect(isWarehouseMainNotSetError(failure(409, "STALE_VERSION"))).toBe(false);
        expect(isWarehouseMainNotSetError(failure(422, "WAREHOUSE_MAIN_NOT_SET"))).toBe(false);
        expect(isWarehouseMainNotSetError(new ApiClientError(409, "x"))).toBe(false);
        expect(isWarehouseMainNotSetError(new Error("WAREHOUSE_MAIN_NOT_SET"))).toBe(false);
    });

    test("has the Indonesian message of the contract", () => {
        expect(WAREHOUSE_MAIN_NOT_SET_MESSAGE).toBe("Gudang utama belum diatur");
    });
});

// D12: a submit of a document that is not DRAFT, a reverse of one that is not POSTED, and a print of a DRAFT.
describe("isPenyerahanStateInvalidError", () => {
    test("is true only for the 409 with the code QC_PENYERAHAN_STATE_INVALID", () => {
        expect(isPenyerahanStateInvalidError(failure(409, "QC_PENYERAHAN_STATE_INVALID"))).toBe(true);
        expect(isPenyerahanStateInvalidError(failure(409, "STALE_VERSION"))).toBe(false);
        expect(isPenyerahanStateInvalidError(failure(400, "QC_PENYERAHAN_STATE_INVALID"))).toBe(false);
        expect(isPenyerahanStateInvalidError(new Error("QC_PENYERAHAN_STATE_INVALID"))).toBe(false);
    });
});
