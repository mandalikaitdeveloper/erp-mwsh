import type { PURCHASE_TRACKING_ARRIVAL_STATUS } from "./tracking.schema.js";

// Finish and arrival status (termin-tracking BR33, BR34; flow.md → Slice S3 amendment).
// Pure: both dates are YYYY-MM-DD calendar strings, so there is no timezone drift.
export type PurchaseTrackingArrivalStatus = (typeof PURCHASE_TRACKING_ARRIVAL_STATUS)[number];

export type PurchaseTrackingArrival = {
  /** ATA − ETA in whole calendar days. Positive when late, negative when early. */
  days: number;
  status: PurchaseTrackingArrivalStatus;
};

const MS_PER_DAY = 86_400_000;

function dayNumber(value: string): number {
  const [year, month, day] = value.split("-").map(Number);
  return Math.round(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) / MS_PER_DAY);
}

export function purchaseTrackingArrival(
  eta: string | null | undefined,
  ata: string | null | undefined,
): PurchaseTrackingArrival | null {
  if (!eta || !ata) return null;
  const days = dayNumber(ata) - dayNumber(eta);
  if (days === 0) return { days, status: "ON_TIME" };
  return { days, status: days > 0 ? "LATE" : "EARLY" };
}
