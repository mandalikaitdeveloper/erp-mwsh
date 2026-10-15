// Period values are already validated as YYYY-MM by the shared schema.
export function resolvePeriodMonth(value?: string, now: Date = new Date()): Date {
    if (value) {
        const [year, month] = value.split("-").map(Number);
        return new Date(Date.UTC(year!, month! - 1, 1));
    }
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export function formatPeriodMonth(date: Date): string {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ILIKE pattern that matches the search text literally (backslash is the default escape).
export function likePattern(search: string): string {
    return `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}
