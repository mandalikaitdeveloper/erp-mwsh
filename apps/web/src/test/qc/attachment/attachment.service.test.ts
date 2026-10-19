import { describe, it, expect } from "vitest";
import { attachmentService } from "../../../features/qc/attachment/attachment.service.js";

describe("attachment.service", () => {
  it("exports upload method", () => {
    expect(typeof attachmentService.upload).toBe("function");
  });

  it("exports download method", () => {
    expect(typeof attachmentService.download).toBe("function");
  });

  it("exports delete method", () => {
    expect(typeof attachmentService.delete).toBe("function");
  });
});
