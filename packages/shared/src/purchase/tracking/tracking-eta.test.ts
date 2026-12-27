import { describe, expect, test } from "bun:test";
import { isPoEtaRevisable } from "./tracking-eta.js";

// PU4 BR22: the PO ETA is revisable on ORDERED or PARTIALLY_RECEIVED while "Belum dikirim" is above 0.
describe("isPoEtaRevisable", () => {
  test("ORDERED and PARTIALLY_RECEIVED with unshipped quantity above 0 are revisable", () => {
    expect(isPoEtaRevisable("ORDERED", 10)).toBe(true);
    expect(isPoEtaRevisable("PARTIALLY_RECEIVED", 0.01)).toBe(true);
  });

  test("unshipped quantity 0 is not revisable", () => {
    expect(isPoEtaRevisable("ORDERED", 0)).toBe(false);
    expect(isPoEtaRevisable("PARTIALLY_RECEIVED", 0)).toBe(false);
  });

  test("RECEIVED and CANCELLED are never revisable", () => {
    expect(isPoEtaRevisable("RECEIVED", 5)).toBe(false);
    expect(isPoEtaRevisable("RECEIVED", 0)).toBe(false);
    expect(isPoEtaRevisable("CANCELLED", 5)).toBe(false);
    expect(isPoEtaRevisable("CANCELLED", 0)).toBe(false);
  });

  test("a negative quantity is not revisable", () => {
    expect(isPoEtaRevisable("ORDERED", -1)).toBe(false);
  });
});
