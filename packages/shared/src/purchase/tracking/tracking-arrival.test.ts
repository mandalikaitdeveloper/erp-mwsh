import { describe, expect, test } from "bun:test";
import { purchaseTrackingArrival } from "./tracking-arrival.js";

describe("purchaseTrackingArrival (BR33, BR34)", () => {
  test("AC46: production ETA 2027-04-04 against the ATA", () => {
    expect(purchaseTrackingArrival("2027-04-04", "2027-04-07")).toEqual({ days: 3, status: "LATE" });
    expect(purchaseTrackingArrival("2027-04-04", "2027-04-01")).toEqual({ days: -3, status: "EARLY" });
    expect(purchaseTrackingArrival("2027-04-04", "2027-04-04")).toEqual({ days: 0, status: "ON_TIME" });
  });

  test("AC47: shipment ETA 2027-04-05 against the arrival date", () => {
    expect(purchaseTrackingArrival("2027-04-05", "2027-04-03")).toEqual({ days: -2, status: "EARLY" });
    expect(purchaseTrackingArrival("2027-04-05", "2027-04-08")).toEqual({ days: 3, status: "LATE" });
    expect(purchaseTrackingArrival("2027-04-05", "2027-04-05")).toEqual({ days: 0, status: "ON_TIME" });
  });

  test("AC48: a legacy ETA without transit days still counts", () => {
    expect(purchaseTrackingArrival("2027-01-11", "2027-01-10")).toEqual({ days: -1, status: "EARLY" });
  });

  test("returns null without the ETA or the ATA", () => {
    expect(purchaseTrackingArrival(null, "2027-04-07")).toBeNull();
    expect(purchaseTrackingArrival(undefined, "2027-04-07")).toBeNull();
    expect(purchaseTrackingArrival("2027-04-04", null)).toBeNull();
    expect(purchaseTrackingArrival("2027-04-04", undefined)).toBeNull();
    expect(purchaseTrackingArrival(null, null)).toBeNull();
    expect(purchaseTrackingArrival("", "")).toBeNull();
  });

  test("counts calendar days across month, leap day, and year boundaries", () => {
    expect(purchaseTrackingArrival("2027-01-30", "2027-02-02")).toEqual({ days: 3, status: "LATE" });
    expect(purchaseTrackingArrival("2028-03-01", "2028-02-28")).toEqual({ days: -2, status: "EARLY" });
    expect(purchaseTrackingArrival("2026-12-30", "2027-01-02")).toEqual({ days: 3, status: "LATE" });
  });
});
