import type { PURCHASE_TRACKING_TIMELINE_STATUS } from "./tracking.schema.js";

// Timeline status of a PO item in production (termin-tracking BR21; flow.md → Slice S3 — Timeline status).
// Pure: every date is a YYYY-MM-DD calendar string and the caller passes today (Asia/Jakarta). No clock read here.
export type PurchaseTrackingTimelineStatus = (typeof PURCHASE_TRACKING_TIMELINE_STATUS)[number];

export type PurchaseTrackingTimelineInput = {
  /** Production start (`planned_start_date`). */
  start: string | null | undefined;
  /** Production ETA (`planned_finish_date`). */
  eta: string | null | undefined;
  /** Production ATA (`actual_finish_date`). */
  ata: string | null | undefined;
  /** Today in Asia/Jakarta. */
  today: string;
};

export type PurchaseTrackingTimeline = {
  status: PurchaseTrackingTimelineStatus | null;
  /** ETA − today in whole days; null with an ATA or without an ETA. Negative when late. */
  days_left: number | null;
};

// BR21 threshold: ETA − today at or below this many days is `NEAR_FINISH`.
export const PURCHASE_TRACKING_NEAR_FINISH_DAYS = 7;

const MS_PER_DAY = 86_400_000;

function dayNumber(value: string): number {
  const [year, month, day] = value.split("-").map(Number);
  return Math.round(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) / MS_PER_DAY);
}

export function purchaseTrackingTimeline(input: PurchaseTrackingTimelineInput): PurchaseTrackingTimeline {
  if (input.ata) return { status: "FINISHED", days_left: null };
  if (!input.eta) return { status: null, days_left: null };

  const today = dayNumber(input.today);
  const eta = dayNumber(input.eta);
  const start = input.start ? dayNumber(input.start) : null;
  const daysLeft = eta - today;

  if (today > eta) return { status: "OVERDUE", days_left: daysLeft };
  if (start !== null && today < start) return { status: "NOT_STARTED", days_left: daysLeft };
  if (daysLeft <= PURCHASE_TRACKING_NEAR_FINISH_DAYS) return { status: "NEAR_FINISH", days_left: daysLeft };
  // today ≥ start + (eta − start) / 2, kept in integers: 2 × (today − start) ≥ eta − start.
  if (start !== null && 2 * (today - start) >= eta - start) return { status: "FOLLOW_UP", days_left: daysLeft };
  return { status: "IN_PRODUCTION", days_left: daysLeft };
}
