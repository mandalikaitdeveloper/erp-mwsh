import { describe, it, expect } from "vitest";
import * as useModule from "../../../features/qc/issue/use.issue.js";

describe("issue hooks", () => {
  it("exports useIssueList hook", () => {
    expect(typeof useModule.useIssueList).toBe("function");
  });

  it("exports useIssueDetail hook", () => {
    expect(typeof useModule.useIssueDetail).toBe("function");
  });

  it("exports useIssueCreate hook", () => {
    expect(typeof useModule.useIssueCreate).toBe("function");
  });

  it("exports useIssueReturn hook", () => {
    expect(typeof useModule.useIssueReturn).toBe("function");
  });

  it("exports useIssueSettle hook", () => {
    expect(typeof useModule.useIssueSettle).toBe("function");
  });

  it("exports useIssueReverse hook", () => {
    expect(typeof useModule.useIssueReverse).toBe("function");
  });
});
