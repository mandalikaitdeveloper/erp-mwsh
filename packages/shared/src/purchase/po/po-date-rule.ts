import { z } from "zod";
import { BUSINESS_TIME_ZONE, currentPeriodMonth, periodMonthDiff } from "../../lib/period-month.js";

/**
 * PO date rule and PO number format, shared by the API and the web app (BR2, BR3, BR4, BR10).
 * The business month is the Asia/Jakarta month (`period-month.ts`). A PO date is a calendar day:
 * a `Date` is read by its UTC parts, the way a `DATE` column is stored.
 */

export type PurchaseOrderDateRule =
  | { kind: "WO_MONTH"; month: number; year: number }
  | { kind: "UP_TO_MONTH"; month: number; year: number };

export const PurchaseOrderDateRuleSchema = z.object({
  kind: z.enum(["WO_MONTH", "UP_TO_MONTH"]),
  month: z.number().int().min(1).max(12),
  year: z.number().int(),
}).strict();

const splitPeriod =(period: string): { year: number; month: number } => {
  const [year, month] = period.split("-");
  return { year: Number(year), month: Number(month) };
};

/**
 * `woMonths` are the `YYYY-MM` months of the WO of the PO lines. Exactly one distinct month locks the
 * PO date to it (BR2). Any other case allows every month up to the current business month (BR3).
 */
export const resolvePurchaseOrderDateRule = (
  woMonths: readonly string[],
  currentPeriod: string,
): PurchaseOrderDateRule => {
  const distinct = [...new Set(woMonths)];
  const only = distinct.length === 1 ? distinct[0] : undefined;
  if (only !== undefined) return { kind: "WO_MONTH", ...splitPeriod(only) };
  return { kind: "UP_TO_MONTH", ...splitPeriod(currentPeriod) };
};

const dateParts = (date: Date | string): { year: number; month: number } => {
  if (typeof date === "string") return splitPeriod(date.slice(0, 7));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
};

const toPeriod = ({ year, month }: { year: number; month: number }): string =>
  `${year}-${String(month).padStart(2, "0")}`;

export const isPurchaseOrderDateAllowed = (rule: PurchaseOrderDateRule, date: Date | string): boolean => {
  const diff = periodMonthDiff(toPeriod(rule), toPeriod(dateParts(date)));
  return rule.kind === "WO_MONTH" ? diff === 0 : diff <= 0;
};

const businessDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: BUSINESS_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Asia/Jakarta calendar day of `now`, as a `Date` at UTC midnight. */
const businessToday = (now: Date): Date => {
  const parts = businessDay.formatToParts(now);
  const part = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  return new Date(Date.UTC(part("year"), part("month") - 1, part("day")));
};

/**
 * The PO date of a new draft from Add To PO (BR4). `woMonth` is the `YYYY-MM` of the WO.
 * Current business month: the business today. Earlier month: its last day. Later month: its day 1.
 */
export const addToPoDefaultDate = (woMonth: string, now: Date = new Date()): Date => {
  const { year, month } = splitPeriod(woMonth);
  const diff = periodMonthDiff(woMonth, currentPeriodMonth(now));
  if (diff === 0) return businessToday(now);
  if (diff > 0) return new Date(Date.UTC(year, month, 0));
  return new Date(Date.UTC(year, month - 1, 1));
};

/**
 * A stored PO number: `PO-YYYYMM-NNNN` or `PO-YYYYMM-NNNNNN`, month 01-12, a sequence that is
 * not all zeros, at most 20 characters (BR5). Old 4-digit numbers stay readable, so the audit
 * response uses this schema. A new or a manual number uses `ManualPurchaseOrderNumberSchema`.
 */
export const PurchaseOrderNumberSchema = z
  .string()
  .max(20)
  .regex(
    /^PO-\d{4}(?:0[1-9]|1[0-2])-(?!(?:0{4}|0{6})$)(?:\d{4}|\d{6})$/,
    "Format nomor PO: PO-YYYYMM-NNNN atau PO-YYYYMM-NNNNNN",
  );

/**
 * A manual PO number of the amend number change: exactly six sequence digits, `PO-YYYYMM-NNNNNN`,
 * `NNNNNN` from `000001` to `999999`, month 01-12 (BR6).
 */
export const ManualPurchaseOrderNumberSchema = z
  .string()
  .max(20)
  .regex(/^PO-\d{4}(?:0[1-9]|1[0-2])-(?!0{6}$)\d{6}$/, "Format nomor PO: PO-YYYYMM-NNNNNN");
export type ManualPurchaseOrderNumberDTO = z.infer<typeof ManualPurchaseOrderNumberSchema>;

/** The `YYYYMM` of a valid PO number in either width; the sequence period key of its month. */
export const purchaseOrderNumberYyyymm = (poNumber: string): string => poNumber.slice(3, 9);
