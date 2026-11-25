import { resolvePurchaseOrderDateRule, type PurchaseOrderDateRule } from "@erp/shared/purchase/po/po-date-rule";

// Picker range and helper text of the PO date field (BR2, BR3). The rule itself is the shared function.
export type PoDateRuleHint = { min?: string; max: string; helper: string };

// A work order row with its month, as the PO detail lists it.
export type WoMonthRef = { work_order_id: number; month: number; year: number };

const pad = (value: number): string => String(value).padStart(2, "0");

const lastDay = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

const monthLabel = (year: number, month: number): string =>
    new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));

/**
 * `woMonths` are the `YYYY-MM` months of the WO allocations in the form; `currentPeriod` is the business month.
 * One WO month locks the range to that month (WO_MONTH). Any other case allows past months up to the current month.
 */
export function poDateRuleHint(woMonths: readonly string[], currentPeriod: string): PoDateRuleHint {
    return hintForRule(resolvePurchaseOrderDateRule(woMonths, currentPeriod));
}

/** The range and helper text of a rule the server already resolved (the PO detail `po_date_rule`). */
export function hintForRule(rule: PurchaseOrderDateRule): PoDateRuleHint {
    const max = `${rule.year}-${pad(rule.month)}-${pad(lastDay(rule.year, rule.month))}`;
    if (rule.kind === "WO_MONTH") {
        return {
            min: `${rule.year}-${pad(rule.month)}-01`,
            max,
            helper: `Mengikuti bulan WO: ${monthLabel(rule.year, rule.month)}`,
        };
    }
    return { max, helper: `Boleh bulan lalu s.d. ${monthLabel(rule.year, rule.month)}` };
}

/** True when a calendar day lies outside the range. Reads the local calendar day the picker shows. */
export function isOutsidePoDateRange(hint: PoDateRuleHint, day: Date): boolean {
    const iso = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    return (hint.min !== undefined && iso < hint.min) || iso > hint.max;
}

/** The `YYYY-MM` month of each allocated work order that the PO detail lists. Unknown work orders give no month. */
export function woMonthsFor(workOrderIds: readonly number[], known: readonly WoMonthRef[]): string[] {
    return workOrderIds.flatMap((workOrderId) => {
        const row = known.find((ref) => ref.work_order_id === workOrderId);
        return row ? [`${row.year}-${pad(row.month)}`] : [];
    });
}
