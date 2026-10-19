import { describe, it, expect } from "vitest";
import { handoverService } from "../../../features/qc/handover/handover.service.js";

describe("handover.service", () => {
  it("exports list method", () => {
    expect(typeof handoverService.list).toBe("function");
  });

  it("exports detail method", () => {
    expect(typeof handoverService.detail).toBe("function");
  });

  it("exports create method", () => {
    expect(typeof handoverService.create).toBe("function");
  });

  it("exports edit method", () => {
    expect(typeof handoverService.edit).toBe("function");
  });

  it("exports submit method", () => {
    expect(typeof handoverService.submit).toBe("function");
  });

  it("exports approveQC method", () => {
    expect(typeof handoverService.approveQC).toBe("function");
  });

  it("exports approveRM method", () => {
    expect(typeof handoverService.approveRM).toBe("function");
  });

  it("exports receive method", () => {
    expect(typeof handoverService.receive).toBe("function");
  });

  it("exports cancel method", () => {
    expect(typeof handoverService.cancel).toBe("function");
  });

  it("exports reverse method", () => {
    expect(typeof handoverService.reverse).toBe("function");
  });

  it("exports printData method", () => {
    expect(typeof handoverService.printData).toBe("function");
  });
});
