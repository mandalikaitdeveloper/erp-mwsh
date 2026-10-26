import { currentPeriodMonth } from "@erp/shared/lib/period-month";

// Period values are already validated as YYYY-MM by the shared schema.
// The default is the Asia/Jakarta business month (issue #140); the stored value stays the UTC first day.
export function resolvePeriodMonth(value?: string, now: Date = new Date()): Date {
    const [year, month] = (value ?? currentPeriodMonth(now)).split("-").map(Number);
    // setUTCFullYear keeps years 0000-0099 literal; Date.UTC maps them to 1900-1999.
    const date = new Date(0);
    date.setUTCFullYear(year!, month! - 1, 1);
    return date;
}

export function formatPeriodMonth(date: Date): string {
    return `${String(date.getUTCFullYear()).padStart(4, "0")}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ILIKE pattern that matches the search text literally (backslash is the default escape).
export function likePattern(search: string): string {
    return `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}
