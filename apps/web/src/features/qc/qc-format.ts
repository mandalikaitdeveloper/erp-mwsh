import { formatQuantity, formatWib } from "@/lib/utils";

// Pure formatters of the QC feature. Schemas, prints, and components import them; this file imports no component (FA04).

export const qty = (value: number | null | undefined, uom?: string | null): string =>
  `${formatQuantity(value)}${uom ? ` ${uom}` : ""}`;

// Business dates (YYYY-MM-DD) show as calendar dates; they carry no time zone.
export const formatBusinessDate = (value: string | null | undefined): string => {
  if (!value) return "—";
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day)));
};

// An empty SJ number or SJ date shows "-" until the receive fills it (BR2, AC5).
export const formatSjNumber = (value: string | null | undefined): string => value || "-";
export const formatSjDate = (value: string | null | undefined): string => (value ? formatBusinessDate(value) : "-");

/** "SJ SJ-01" or "Tanpa nomor SJ": the number is optional, also with a Surat Jalan file (final-decision BR24). */
export const sjLabel = (value: string | null): string => (value ? `SJ ${value}` : "Tanpa nomor SJ");

// Audit times are server UTC; the UI shows Asia/Jakarta (contract §2).
export const formatAuditTime = (value: Date | null | undefined): string => (value ? formatWib(value) : "—");
