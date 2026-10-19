import { describe, it, expect } from "vitest";
import * as useModule from "../../../features/qc/incoming/use.incoming.js";

describe("incoming hooks", () => {
  it("exports useIncomingList hook", () => {
    expect(typeof useModule.useIncomingList).toBe("function");
  });

  it("exports useIncomingDetail hook", () => {
    expect(typeof useModule.useIncomingDetail).toBe("function");
  });

  it("exports useIncomingCreate hook", () => {
    expect(typeof useModule.useIncomingCreate).toBe("function");
  });

  it("exports useIncomingEdit hook", () => {
    expect(typeof useModule.useIncomingEdit).toBe("function");
  });

  it("exports useIncomingReceive hook", () => {
    expect(typeof useModule.useIncomingReceive).toBe("function");
  });

  it("exports useIncomingCount hook", () => {
    expect(typeof useModule.useIncomingCount).toBe("function");
  });

  it("exports useIncomingDecide hook", () => {
    expect(typeof useModule.useIncomingDecide).toBe("function");
  });

  it("exports useIncomingCorrect hook", () => {
    expect(typeof useModule.useIncomingCorrect).toBe("function");
  });

  it("exports useIncomingCancel hook", () => {
    expect(typeof useModule.useIncomingCancel).toBe("function");
  });
});
