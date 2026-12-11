import { formatQuantity } from "@/lib/utils";

// Business dates are calendar days stored at UTC midnight: read them in UTC so they never shift a day.
export const formatTrackingDate = (date: Date | null): string =>
    date === null ? "—" : date.toLocaleDateString("id-ID", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" });

/** "YYYY-MM-DD" as "dd/MM/yyyy" (the date format of the termin-tracking screens). "—" for an empty value. */
export const formatTrackingDay = (day: string): string => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    return match === null ? "—" : `${match[3]}/${match[2]}/${match[1]}`;
};

/** A business date (UTC midnight) as "dd/MM/yyyy". "—" for an empty value. */
export const formatTrackingNumericDate = (date: Date | null | undefined): string => (date ? formatTrackingDay(date.toISOString().slice(0, 10)) : "—");

/** Transit days as "<n> hari"; "—" when empty. */
export const formatTransitDays = (days: number | null | undefined): string => (days == null ? "—" : `${days} hari`);

export const UNAVAILABLE = "Tidak tersedia";

export const formatTrackingQuantity = (value: number, unit: string | null): string => `${formatQuantity(value)}${unit ? ` ${unit}` : ""}`;

export const formatOptionalTrackingQuantity = (value: number | null, unit: string | null): string =>
    value === null ? UNAVAILABLE : formatTrackingQuantity(value, unit);
