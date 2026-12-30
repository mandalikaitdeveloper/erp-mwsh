const date = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function poDetailDate(value: Date | string) {
    const day = new Date(value);
    return Number.isNaN(day.getTime()) ? "—" : date.format(day);
}
