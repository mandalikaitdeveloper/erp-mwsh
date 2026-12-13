import { describe, expect, test } from "bun:test";
import { purchaseTrackingTimeline } from "./tracking-timeline.js";

const START = "2027-03-01";
const ETA = "2027-03-31";

const at = (today: string, extra: { ata?: string | null; start?: string | null; eta?: string | null } = {}) =>
  purchaseTrackingTimeline({ start: "start" in extra ? extra.start : START, eta: "eta" in extra ? extra.eta : ETA, ata: extra.ata ?? null, today });

describe("purchaseTrackingTimeline (BR21, AC25)", () => {
  test("AC25: start 2027-03-01, 30 days, no ATA, every date of the example", () => {
    expect(at("2027-03-10")).toEqual({ status: "IN_PRODUCTION", days_left: 21 });
    expect(at("2027-03-16")).toEqual({ status: "FOLLOW_UP", days_left: 15 });
    expect(at("2027-03-24")).toEqual({ status: "NEAR_FINISH", days_left: 7 });
    expect(at("2027-04-01")).toEqual({ status: "OVERDUE", days_left: -1 });
  });

  test("AC25: with ATA 2027-03-29 the status is FINISHED with no days left", () => {
    expect(at("2027-04-01", { ata: "2027-03-29" })).toEqual({ status: "FINISHED", days_left: null });
  });

  test("the half point day before is still IN_PRODUCTION", () => {
    expect(at("2027-03-15").status).toBe("IN_PRODUCTION");
  });

  test("the ETA day is NEAR_FINISH with 0 days left, not OVERDUE", () => {
    expect(at(ETA)).toEqual({ status: "NEAR_FINISH", days_left: 0 });
  });

  test("a day before the start is NOT_STARTED", () => {
    expect(at("2027-02-28")).toEqual({ status: "NOT_STARTED", days_left: 31 });
  });

  test("the start day is not NOT_STARTED", () => {
    expect(at(START).status).toBe("IN_PRODUCTION");
  });

  test("OVERDUE wins over NOT_STARTED when the ETA already passed", () => {
    expect(at("2027-03-05", { start: "2027-03-10", eta: "2027-03-04" })).toEqual({ status: "OVERDUE", days_left: -1 });
  });

  test("the half point uses decimal days: an odd span reaches it on the next whole day", () => {
    // start 03-01, ETA 03-20: span 19, half 9.5. 03-10 is 9 days in; 03-11 is 10 days in.
    expect(at("2027-03-10", { eta: "2027-03-20" })).toEqual({ status: "IN_PRODUCTION", days_left: 10 });
    expect(at("2027-03-11", { eta: "2027-03-20" })).toEqual({ status: "FOLLOW_UP", days_left: 9 });
  });

  test("without ETA and without ATA the status and days left are null", () => {
    expect(at("2027-03-10", { eta: null })).toEqual({ status: null, days_left: null });
    expect(at("2027-03-10", { eta: undefined })).toEqual({ status: null, days_left: null });
  });

  test("an ATA without ETA is FINISHED", () => {
    expect(at("2027-03-10", { eta: null, ata: "2027-03-09" })).toEqual({ status: "FINISHED", days_left: null });
  });

  test("without a start, NOT_STARTED and FOLLOW_UP never apply", () => {
    expect(at("2027-03-16", { start: null })).toEqual({ status: "IN_PRODUCTION", days_left: 15 });
    expect(at("2027-02-01", { start: null })).toEqual({ status: "IN_PRODUCTION", days_left: 58 });
    expect(at("2027-03-25", { start: null }).status).toBe("NEAR_FINISH");
    expect(at("2027-04-01", { start: null }).status).toBe("OVERDUE");
  });

  test("a month and year boundary counts calendar days", () => {
    expect(purchaseTrackingTimeline({ start: "2026-12-20", eta: "2027-01-05", ata: null, today: "2026-12-31" })).toEqual({ status: "NEAR_FINISH", days_left: 5 });
  });
});
