import { describe, it, expect } from "vitest";
import { issueService } from "../../../features/qc/issue/issue.service.js";

describe("issue.service", () => {
  it("exports list method", () => {
    expect(typeof issueService.list).toBe("function");
  });

  it("exports detail method", () => {
    expect(typeof issueService.detail).toBe("function");
  });

  it("exports create method", () => {
    expect(typeof issueService.create).toBe("function");
  });

  it("exports return method", () => {
    expect(typeof issueService.return).toBe("function");
  });

  it("exports settle method", () => {
    expect(typeof issueService.settle).toBe("function");
  });

  it("exports reverse method", () => {
    expect(typeof issueService.reverse).toBe("function");
  });

  it("exports reverseReturn method", () => {
    expect(typeof issueService.reverseReturn).toBe("function");
  });

  it("exports reverseSettle method", () => {
    expect(typeof issueService.reverseSettle).toBe("function");
  });
});
