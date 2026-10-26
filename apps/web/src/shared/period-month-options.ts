import { addPeriodMonths, currentPeriodMonth } from "@erp/shared/lib/period-month";

export const MONTH_NAMES = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
] as const;

export function formatPeriodMonthLabel(periodMonth: string): string {
    const [y, m] = periodMonth.split("-").map(Number);
    if (!y || !m || m < 1 || m > 12) return periodMonth;
    return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function last7MonthOptions(now?: Date): { value: string; label: string }[] {
    const current = currentPeriodMonth(now);
    return Array.from({ length: 7 }, (_, i) => {
        const value = addPeriodMonths(current, -i);
        return {
            value,
            label: formatPeriodMonthLabel(value),
        };
    });
}
