import { formatQuantity } from "@/lib/utils";

// Business dates are calendar days stored at UTC midnight: read them in UTC so they never shift a day.
export const formatTrackingDate = (date: Date | null): string =>
    date === null ? "—" : date.toLocaleDateString("id-ID", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" });

export const UNAVAILABLE = "Tidak tersedia";

export const formatTrackingQuantity = (value: number, unit: string | null): string => `${formatQuantity(value)}${unit ? ` ${unit}` : ""}`;

export const formatOptionalTrackingQuantity = (value: number | null, unit: string | null): string =>
    value === null ? UNAVAILABLE : formatTrackingQuantity(value, unit);
