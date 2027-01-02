import { BUSINESS_TIME_ZONE } from "@erp/shared/lib/period-month";

const date = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function poDetailDate(value: Date | string) {
    const day = new Date(value);
    return Number.isNaN(day.getTime()) ? "—" : date.format(day);
}

const createdDay = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: BUSINESS_TIME_ZONE });
const createdTime = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: BUSINESS_TIME_ZONE });

/** `Tanggal Dibuat` (po-date-lock BR6): the Asia/Jakarta date and time of an instant, e.g. "5 Jan 2027, 10.15". */
export function poCreatedAt(value: Date | string) {
    const instant = new Date(value);
    return Number.isNaN(instant.getTime()) ? "—" : `${createdDay.format(instant)}, ${createdTime.format(instant)}`;
}
