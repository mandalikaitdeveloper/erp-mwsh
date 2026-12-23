import type { QCTimelineSjChangeDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatCalendarDate, formatQuantityWithUnit, formatWib } from "@/lib/utils";

// Pure formatters of the QC feature. Schemas, prints, and components import them; this file imports no component (FA04).

export const qty = formatQuantityWithUnit;

// Business dates (YYYY-MM-DD) show as calendar dates; they carry no time zone.
export const formatBusinessDate = (value: string | null | undefined): string => {
  if (!value) return "—";
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day)));
};

const businessDate = (value: string): Date | null => {
  const [year, month, day] = value.split("-").map(Number);
  return year && month && day ? new Date(Date.UTC(year, month - 1, day)) : null;
};

/** "Rabu" and "16 Desember 2026": the day and the date of a form sentence ("Pada hari …, tanggal …"). */
export const formatBusinessDayAndDate = (value: string): { day: string; date: string } => {
  const date = businessDate(value);
  if (!date) return { day: "……………", date: value };
  return {
    day: new Intl.DateTimeFormat("id-ID", { weekday: "long", timeZone: "UTC" }).format(date),
    date: new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date),
  };
};

// An empty SJ number or SJ date shows "-" until the receive fills it (BR2, AC5).
export const formatSjNumber = (value: string | null | undefined): string => value || "-";
export const formatSjDate = (value: string | null | undefined): string => (value ? formatBusinessDate(value) : "-");

/** The mark of an SJ number that a receipt got through "Tidak ada nomor SJ" (final-decision BR67). */
export const INTERNAL_SJ_MARK = "Nomor internal";

/** "SJ-2612-IMP-005 (Nomor internal)" for an internal SJ number, the plain number otherwise (BR67, AC95): text and prints. */
export const formatSjNumberWithMark = (value: string | null | undefined, internal: boolean | undefined): string =>
  (value && internal === true ? `${value} (${INTERNAL_SJ_MARK})` : formatSjNumber(value));

/**
 * "SJ SJ-01" or "Tanpa nomor SJ": the number is optional, also with a Surat Jalan file (final-decision BR24). An internal
 * number adds its mark (BR67).
 */
export const sjLabel = (value: string | null, internal = false): string => (value ? `SJ ${formatSjNumberWithMark(value, internal)}` : "Tanpa nomor SJ");

/**
 * The Riwayat row of a replacement: "Nomor SJ SJ-2612-IMP-005 (22/12/2026) → SJ/XII/778 (21/12/2026)" (final-decision BR71,
 * ui.md:69). The event has numeric dates; the dates are business dates (YYYY-MM-DD), so they show without a time zone shift.
 */
export const formatSjChange = ({ from, from_date, to, to_date }: QCTimelineSjChangeDTO): string =>
  `Nomor SJ ${from} (${formatCalendarDate(new Date(from_date))}) → ${to} (${formatCalendarDate(new Date(to_date))})`;

// Audit times are server UTC; the UI shows Asia/Jakarta (contract §2).
export const formatAuditTime = (value: Date | null | undefined): string => (value ? formatWib(value) : "—");
