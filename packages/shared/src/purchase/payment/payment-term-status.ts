import { z } from "zod";

/**
 * Purchase Payment term status and flags (payment BR3, BR4, BR7, BR9, BR20), shared by the API and the web tests.
 * Dates are calendar days (`YYYY-MM-DD`). "Today" is the Asia/Jakarta day, chosen by the caller (`jakartaDay`).
 * The status is derived on each read and never stored (BR3); it is not a Prisma enum.
 */

export const PurchasePaymentTermStatus = ["NOT_SCHEDULED", "SCHEDULED", "UPCOMING", "DUE_TODAY", "OVERDUE", "PAID"] as const;
export const PurchasePaymentTermStatusEnumSchema = z.enum(PurchasePaymentTermStatus);
export type PurchasePaymentTermStatusDTO = z.infer<typeof PurchasePaymentTermStatusEnumSchema>;

/** BR4: a term is Upcoming when its due date is this many days or fewer away. */
export const PURCHASE_PAYMENT_UPCOMING_DAYS = 7;

const MS_PER_DAY = 86_400_000;

/** Whole days from `from` to `to` (both `YYYY-MM-DD`); positive when `to` is later. */
export const paymentDaysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY);

const toCents = (value: number): number => Math.round(value * 100);

export interface PaymentTermAmounts {
  due_date: string | null;
  amount: number;
  paid_amount: number;
}

/** BR3: remaining 0 → PAID; else by the due date against today. A term without a due date is NOT_SCHEDULED (BR1). */
export function derivePaymentTermStatus(term: PaymentTermAmounts, today: string): PurchasePaymentTermStatusDTO {
  if (term.due_date === null) return "NOT_SCHEDULED";
  if (toCents(term.amount) - toCents(term.paid_amount) <= 0) return "PAID";
  const daysToDue = paymentDaysBetween(today, term.due_date);
  if (daysToDue < 0) return "OVERDUE";
  if (daysToDue === 0) return "DUE_TODAY";
  if (daysToDue <= PURCHASE_PAYMENT_UPCOMING_DAYS) return "UPCOMING";
  return "SCHEDULED";
}

export interface PaymentTermFlagsInput {
  amount: number;
  paid_amount: number;
  status: PurchasePaymentTermStatusDTO;
  /** At least one active SUPPLIER_INVOICE document, with or without invoice fields (A4). */
  has_invoice: boolean;
}

export interface PaymentTermFlags {
  partially_paid: boolean;
  missing_invoice: boolean;
}

/** BR20: Partially Paid is 0 < paid < amount. BR9: Missing Invoice needs no invoice and a due status or a paid amount. */
export function paymentTermFlags(input: PaymentTermFlagsInput): PaymentTermFlags {
  if (input.status === "NOT_SCHEDULED") return { partially_paid: false, missing_invoice: false };
  const paid = toCents(input.paid_amount);
  const partiallyPaid = paid > 0 && paid < toCents(input.amount);
  const dueStatus = input.status === "UPCOMING" || input.status === "DUE_TODAY" || input.status === "OVERDUE";
  return { partially_paid: partiallyPaid, missing_invoice: !input.has_invoice && (dueStatus || paid > 0) };
}

export interface PaymentForecastPeriod {
  start_day: number;
  end_day: number;
  from: string;
  to: string;
}

/** BR7: days 1–7, 8–14, 15–21, and 22 to the month end. `month` is `YYYY-MM`. */
export function forecastPeriods(month: string): PaymentForecastPeriod[] {
  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const day = (value: number): string => `${month}-${String(value).padStart(2, "0")}`;
  return ([[1, 7], [8, 14], [15, 21], [22, lastDay]] as const).map(([start, end]) => ({
    start_day: start,
    end_day: end,
    from: day(start),
    to: day(end),
  }));
}
