import { useState } from "react";
import { monthRangeOf, rangeLimitMessageOf } from "./stock-state";

type MonthRangeSearch = { period_month?: string | undefined; period_month_to?: string | undefined };
type MonthRange = { from: string; to: string };

/** The URL patch of a range pick. Both months are undefined for a reset: the URL returns to the default month. */
export type MonthRangePatch = { period_month: string | undefined; period_month_to: string | undefined };

/**
 * The draft and the field error of a month range picker (Ringkasan and Kartu Stok, DS-M02). A pick that makes the range
 * longer than the maximum is refused at its field. The URL keeps the last valid range; the picker shows the pick, so the
 * next click can fix it. A reset returns to the default month. `onApply` receives only a valid range or a reset.
 */
export function useMonthRangeDraft(search: MonthRangeSearch, onApply: (patch: MonthRangePatch) => void) {
    const [draft, setDraft] = useState<MonthRange>();
    const [error, setError] = useState<string>();
    const applied = monthRangeOf(search);
    const range = draft ?? { from: applied.period_month, to: applied.period_month_to };

    const pick = (value: { from?: string; to?: string }) => {
        const { from, to } = value;
        if (!from || !to) {
            setDraft(undefined);
            setError(undefined);
            onApply({ period_month: undefined, period_month_to: undefined });
            return;
        }
        const message = rangeLimitMessageOf(from, to);
        setError(message);
        setDraft(message ? { from, to } : undefined);
        if (!message) onApply({ period_month: from, period_month_to: to });
    };

    return { range, error, pick };
}
