const DAY_MS = 86_400_000;

/** Local calendar day (y,m,d) normalized to a UTC day number — DST-safe for day diffs. */
const toDayNumber = (date: Date): number => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

/** Whole calendar days from `today` to `date`; negative when `date` is in the past. */
export const getOpenLineEtaDays = (date: Date, today: Date): number =>
    Math.round((toDayNumber(date) - toDayNumber(today)) / DAY_MS);

/** "Hari ini" | "Besok" | "N hari lagi" | "Terlambat N hari" | "—" */
export function formatOpenLineEta(date: Date | null, today: Date = new Date()): string {
    if (date === null) return "—";
    const days = getOpenLineEtaDays(date, today);
    if (days < 0) return `Terlambat ${Math.abs(days)} hari`;
    if (days === 0) return "Hari ini";
    if (days === 1) return "Besok";
    return `${days} hari lagi`;
}

/** True only when a date exists and has already passed. */
export function isOpenLineEtaOverdue(date: Date | null, today: Date = new Date()): boolean {
    return date !== null && getOpenLineEtaDays(date, today) < 0;
}
