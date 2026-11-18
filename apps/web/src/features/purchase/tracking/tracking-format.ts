// Business dates are calendar days stored at UTC midnight: read them in UTC so they never shift a day.
export const formatTrackingDate = (date: Date | null): string =>
    date === null ? "—" : date.toLocaleDateString("id-ID", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" });

export const UNAVAILABLE = "Tidak tersedia";
