import { z } from "zod";

/**
 * PO number formats per PO category, shared by the API and the web app (BR3, BR4, BR5, BR12, BR13).
 * The grammar is the one of `docs/modules/purchase/po-number-format/data.md` → Number grammar. The SQL
 * functions `purchase_po_number_series_key` and `purchase_po_number_series_value` (migration
 * `20261202041237_po_number_format`) read the same grammar; one example table tests both (AC54).
 * A PO date is a calendar day: a `Date` is read by its UTC parts, the way a `DATE` column is stored;
 * a string is read as `YYYY-MM-DD`.
 */

export const PurchaseOrderNumberFormatSchema = z.enum(["GENERAL", "FRAGRANCE"]);
export type PurchaseOrderNumberFormatDTO = z.infer<typeof PurchaseOrderNumberFormatSchema>;

/**
 * The number series of a PO (`number_series` of the detail): its number prefix and the format of that
 * prefix. `POI` and `POL` are `GENERAL`; the fragrance prefix of the deployment is `FRAGRANCE` (BR2).
 */
export const PurchaseOrderNumberSeriesSchema = z.object({
  prefix: z.string().regex(/^[A-Z]{3}$/),
  format: PurchaseOrderNumberFormatSchema,
}).strict();
export type PurchaseOrderNumberSeriesDTO = z.infer<typeof PurchaseOrderNumberSeriesSchema>;

export const PURCHASE_ORDER_NUMBER_SEQUENCE_MESSAGE = "Urutan nomor PO: 3 digit, 001–999";

/** A manual sequence value: text of exactly 3 digits, `001` to `999` (BR13). */
export const PurchaseOrderNumberSequenceSchema = z
  .string({ error: PURCHASE_ORDER_NUMBER_SEQUENCE_MESSAGE })
  .regex(/^(?!000$)\d{3}$/, PURCHASE_ORDER_NUMBER_SEQUENCE_MESSAGE);
export type PurchaseOrderNumberSequenceDTO = z.infer<typeof PurchaseOrderNumberSequenceSchema>;

/**
 * The number choice of the change action (`po_number_change`), told apart by `mode`. `AUTOMATIC` asks
 * for the next automatic number of the stored PO date (BR12). `MANUAL` gives only the sequence value;
 * the server builds the number from the PO prefix and the new PO date (BR13, S10). Both are strict, so
 * an extra field such as `prefix` or `po_number` is refused (AC30).
 */
export const RequestPurchaseOrderNumberChangeSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("AUTOMATIC") }).strict(),
  z.object({ mode: z.literal("MANUAL"), sequence: PurchaseOrderNumberSequenceSchema }).strict(),
]);
export type RequestPurchaseOrderNumberChangeDTO = z.infer<typeof RequestPurchaseOrderNumberChangeSchema>;

/** A stored number read by the grammar. `date` is `YYYY-MM-DD`; `suffix` is the legacy letter or null. */
export type ParsedPurchaseOrderNumber = {
  prefix: string;
  format: PurchaseOrderNumberFormatDTO;
  date: string;
  seriesKey: string;
  sequenceValue: number;
  suffix: string | null;
};

type DayParts = { year: number; month: number; day: number };

const GENERAL_NUMBER = /^([A-Z]{3})(\d{4})(\d{2})(\d{2})(\d{3})(?:-([A-Z]))?$/;
const FRAGRANCE_NUMBER = /^([A-Z]{3})(\d{2})(\d{2})(\d{4})-(\d{3})$/;

const pad = (value: number, width: number): string => String(value).padStart(width, "0");

const isLeapYear = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** The same arithmetic as the SQL function: year 0001-9999, month 1-12, the days of that month. */
const isCalendarDay = ({ year, month, day }: DayParts): boolean => {
  if (year < 1 || month < 1 || month > 12) return false;
  const lastDay = month === 2 ? (isLeapYear(year) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;
  return day >= 1 && day <= lastDay;
};

const dayPartsOf = (poDate: Date | string): DayParts => {
  if (typeof poDate !== "string") {
    return { year: poDate.getUTCFullYear(), month: poDate.getUTCMonth() + 1, day: poDate.getUTCDate() };
  }
  const [year, month, day] = poDate.slice(0, 10).split("-").map(Number);
  return { year: year ?? Number.NaN, month: month ?? Number.NaN, day: day ?? Number.NaN };
};

const isoDate = ({ year, month, day }: DayParts): string => `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;

/** The fixed part of a number of `series` on `poDate`: `POL20261126` or `FOM26112026-` (`ui.md`). */
export const purchaseOrderNumberPreview = (series: PurchaseOrderNumberSeriesDTO, poDate: Date | string): string => {
  const { year, month, day } = dayPartsOf(poDate);
  return series.format === "GENERAL"
    ? `${series.prefix}${pad(year, 4)}${pad(month, 2)}${pad(day, 2)}`
    : `${series.prefix}${pad(day, 2)}${pad(month, 2)}${pad(year, 4)}-`;
};

/** The number of `series` on `poDate` with `sequenceValue` 1-999: `POL20261126001` or `FOM26112026-028`. */
export const buildPurchaseOrderNumber = (
  series: PurchaseOrderNumberSeriesDTO,
  poDate: Date | string,
  sequenceValue: number,
): string => {
  if (!Number.isInteger(sequenceValue) || sequenceValue < 1 || sequenceValue > 999) {
    throw new RangeError(`PO number sequence value must be an integer from 1 to 999, got ${sequenceValue}`);
  }
  return `${purchaseOrderNumberPreview(series, poDate)}${pad(sequenceValue, 3)}`;
};

/**
 * Reads a stored number by the grammar. Returns null for any other text, the value `000`, and a date
 * that does not exist (data.md → Number grammar). A suffix number holds its base value (BR5).
 */
export const parsePurchaseOrderNumber = (value: string): ParsedPurchaseOrderNumber | null => {
  const general = GENERAL_NUMBER.exec(value);
  if (general) {
    const [, prefix = "", year = "", month = "", day = "", sequence = "", suffix] = general;
    const parts = { year: Number(year), month: Number(month), day: Number(day) };
    const sequenceValue = Number(sequence);
    if (sequenceValue < 1 || !isCalendarDay(parts)) return null;
    return {
      prefix,
      format: "GENERAL",
      date: isoDate(parts),
      seriesKey: `${prefix}:${year}${month}${day}`,
      sequenceValue,
      suffix: suffix ?? null,
    };
  }
  const fragrance = FRAGRANCE_NUMBER.exec(value);
  if (fragrance) {
    const [, prefix = "", day = "", month = "", year = "", sequence = ""] = fragrance;
    const parts = { year: Number(year), month: Number(month), day: Number(day) };
    const sequenceValue = Number(sequence);
    if (sequenceValue < 1 || !isCalendarDay(parts)) return null;
    return { prefix, format: "FRAGRANCE", date: isoDate(parts), seriesKey: `${prefix}:${year}`, sequenceValue, suffix: null };
  }
  return null;
};

/**
 * A conforming number is in the format of the number prefix of its PO, has no suffix, and its date
 * part equals the PO date (README → Terms, BR12, ASSUMPTION A5). No number does not conform.
 */
export const isConformingPurchaseOrderNumber = (
  poNumber: string | null,
  series: PurchaseOrderNumberSeriesDTO,
  poDate: Date | string,
): boolean => {
  const parsed = poNumber === null ? null : parsePurchaseOrderNumber(poNumber);
  return parsed !== null
    && parsed.prefix === series.prefix
    && parsed.format === series.format
    && parsed.suffix === null
    && parsed.date === isoDate(dayPartsOf(poDate));
};
