import type { PurchaseOrderDateRule } from "@erp/shared/purchase/po/po-date-rule";

// Picker range and helper text of the `Ubah PO` date field (po-date-lock BR4, BR5): any day up to the rule month.
// No WO month locks the range; the server owns the rule.
export type PoDateRuleHint = { max: string; helper: string };

const pad = (value: number): string => String(value).padStart(2, "0");

const lastDay = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

const monthLabel = (year: number, month: number): string =>
    new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));

/** The range and helper text of a rule the server already resolved (the PO detail `po_date_rule`). */
export function hintForRule({ month, year }: PurchaseOrderDateRule): PoDateRuleHint {
    return { max: `${year}-${pad(month)}-${pad(lastDay(year, month))}`, helper: `Boleh bulan lalu s.d. ${monthLabel(year, month)}` };
}

/** True when a calendar day lies after the range. Reads the local calendar day the picker shows. */
export function isOutsidePoDateRange(hint: PoDateRuleHint, day: Date): boolean {
    return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}` > hint.max;
}
