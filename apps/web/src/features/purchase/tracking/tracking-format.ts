import { purchaseTrackingArrival, type PurchaseTrackingArrival } from "@erp/shared/purchase/tracking/tracking-arrival";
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

/** "YYYY-MM-DD" → "dd/MM/yyyy" (ui.md S2 date text). Empty or invalid text shows the dash. */
export const formatDayText = (value: string | null): string => {
    const match = value === null ? null : /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (match === null) return "—";
    // A real calendar day only: "2027-99-99" and "2027-02-31" do not round-trip through a UTC date.
    const day = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) return "—";
    return `${match[3]}/${match[2]}/${match[1]}`;
};

/**
 * Finish or arrival status of the detail data (BR33, BR34): the shared function on the day of an ETA and an ATA (business
 * dates at UTC midnight). Null without either date; the detail response does not change.
 */
export function arrivalOfDates(eta: Date | null | undefined, ata: Date | null | undefined): PurchaseTrackingArrival | null {
    const day = (date: Date | null | undefined) => (date ? date.toISOString().slice(0, 10) : null);
    return purchaseTrackingArrival(day(eta), day(ata));
}

export const UNAVAILABLE = "Tidak tersedia";

export const formatTrackingQuantity = (value: number, unit: string | null): string => `${formatQuantity(value)}${unit ? ` ${unit}` : ""}`;

export const formatOptionalTrackingQuantity = (value: number | null, unit: string | null): string =>
    value === null ? UNAVAILABLE : formatTrackingQuantity(value, unit);
