import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { isQcDestinationNotAllowedError } from "@/features/qc/incoming/incoming-errors";

// AC12, BR13: a Terima Fisik destination that is not the main holder of an allowed type answers 422.
describe("isQcDestinationNotAllowedError", () => {
  it("is true only for the 422 with the code QC_DESTINATION_NOT_ALLOWED", () => {
    expect(isQcDestinationNotAllowedError(new ApiClientError(422, "x", { success: false, code: "QC_DESTINATION_NOT_ALLOWED" }))).toBe(true);
    expect(isQcDestinationNotAllowedError(new ApiClientError(422, "x", { code: "VALIDATION_ERROR" }))).toBe(false);
    expect(isQcDestinationNotAllowedError(new ApiClientError(409, "x", { code: "QC_DESTINATION_NOT_ALLOWED" }))).toBe(false);
    expect(isQcDestinationNotAllowedError(new ApiClientError(422, "x"))).toBe(false);
    expect(isQcDestinationNotAllowedError(new Error("QC_DESTINATION_NOT_ALLOWED"))).toBe(false);
  });
});
