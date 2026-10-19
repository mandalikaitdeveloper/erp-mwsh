import { describe, it, expect } from "vitest";
import { incomingService } from "../../../features/qc/incoming/incoming.service.js";

describe("incoming.service", () => {
  it("exports list method", () => {
    expect(typeof incomingService.list).toBe("function");
  });

  it("exports detail method", () => {
    expect(typeof incomingService.detail).toBe("function");
  });

  it("exports create method", () => {
    expect(typeof incomingService.create).toBe("function");
  });

  it("exports edit method", () => {
    expect(typeof incomingService.edit).toBe("function");
  });

  it("exports receive method", () => {
    expect(typeof incomingService.receive).toBe("function");
  });

  it("exports count method", () => {
    expect(typeof incomingService.count).toBe("function");
  });

  it("exports decide method", () => {
    expect(typeof incomingService.decide).toBe("function");
  });

  it("exports correct method", () => {
    expect(typeof incomingService.correct).toBe("function");
  });

  it("exports cancel method", () => {
    expect(typeof incomingService.cancel).toBe("function");
  });
});
