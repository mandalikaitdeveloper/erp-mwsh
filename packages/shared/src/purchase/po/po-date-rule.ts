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
 * The PO date of a new Draft PO (po-date-lock BR1): the Asia/Jakarta calendar day of the insert time `now`,
 * as a `Date` at UTC midnight (the form of a `DATE` column).
 */
export const businessDayOf = (now: Date): Date => businessToday(now);

/**
 * The PO date rule of every PO (po-date-lock BR4, BR5): any month up to the current business month.
 * The WO month no longer limits the date.
 */
export const purchaseOrderDateRuleOf = (currentPeriod: string): PurchaseOrderDateRule => ({
  kind: "UP_TO_MONTH",
  ...splitPeriod(currentPeriod),
});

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
 * A stored PO number: any text of 1-20 characters. It validates no format, because it reads history:
 * the 4-digit `PO-YYYYMM-NNNN` numbers, the 6-digit `PO-YYYYMM-NNNNNN` numbers, and the legacy formats
 * the data holds (for example `POI…`, `POL…`, `PRO…`, `FOM…`) (BR5). The audit response uses this
 * schema. The amend sends a number choice, not a number: `RequestPurchaseOrderNumberChangeSchema`
 * (`po-number-series.ts`), and the server builds the number (S10).
 */
export const PurchaseOrderNumberSchema = z.string().min(1).max(20);
