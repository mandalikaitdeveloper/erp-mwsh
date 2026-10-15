// Period values are already validated as YYYY-MM by the shared schema.
export function resolvePeriodMonth(value?: string, now: Date = new Date()): Date {
    if (value) {
        const [year, month] = value.split("-").map(Number);
        // setUTCFullYear keeps years 0000-0099 literal; Date.UTC maps them to 1900-1999.
        const date = new Date(0);
        date.setUTCFullYear(year!, month! - 1, 1);
        return date;
    }
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export function formatPeriodMonth(date: Date): string {
    return `${String(date.getUTCFullYear()).padStart(4, "0")}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ILIKE pattern that matches the search text literally (backslash is the default escape).
export function likePattern(search: string): string {
    return `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}
