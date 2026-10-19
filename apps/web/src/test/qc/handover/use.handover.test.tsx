import { describe, it, expect } from "vitest";
import * as useModule from "../../../features/qc/handover/use.handover.js";

describe("handover hooks", () => {
  it("exports useHandoverList hook", () => {
    expect(typeof useModule.useHandoverList).toBe("function");
  });

  it("exports useHandoverDetail hook", () => {
    expect(typeof useModule.useHandoverDetail).toBe("function");
  });

  it("exports useHandoverPrintData hook", () => {
    expect(typeof useModule.useHandoverPrintData).toBe("function");
  });

  it("exports useHandoverCreate hook", () => {
    expect(typeof useModule.useHandoverCreate).toBe("function");
  });

  it("exports useHandoverEdit hook", () => {
    expect(typeof useModule.useHandoverEdit).toBe("function");
  });

  it("exports useHandoverSubmit hook", () => {
    expect(typeof useModule.useHandoverSubmit).toBe("function");
  });

  it("exports useHandoverApproveQC hook", () => {
    expect(typeof useModule.useHandoverApproveQC).toBe("function");
  });

  it("exports useHandoverApproveRM hook", () => {
    expect(typeof useModule.useHandoverApproveRM).toBe("function");
  });

  it("exports useHandoverReceive hook", () => {
    expect(typeof useModule.useHandoverReceive).toBe("function");
  });

  it("exports useHandoverCancel hook", () => {
    expect(typeof useModule.useHandoverCancel).toBe("function");
  });

  it("exports useHandoverReverse hook", () => {
    expect(typeof useModule.useHandoverReverse).toBe("function");
  });
});
