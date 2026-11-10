import { z } from "zod";

// Browser-local display preference for the Sales History columns of Forecast FG, Others, Forecast RM,
// and Recommendation. It never changes a calculation or forecast data: Forecast Settings stays the
// calculation source. Reports and exports send it as `sales_history_view`, so they show the same months.
export const SALES_HISTORY_VIEW_KEY = "forecast.sales-history.view.v1";
export const SALES_HISTORY_VIEW_OPTIONS = [3, 6, 12] as const;
export type SalesHistoryView = typeof SALES_HISTORY_VIEW_OPTIONS[number];
export const DEFAULT_SALES_HISTORY_VIEW: SalesHistoryView = 3;

const ViewSchema = z.union([z.literal(3), z.literal(6), z.literal(12)]);

const browserStorage = (): Storage | undefined => {
    try {
        return typeof window === "undefined" ? undefined : window.localStorage;
    } catch {
        return undefined;
    }
};

export function readSalesHistoryView(storage: Pick<Storage, "getItem"> | undefined = browserStorage()): SalesHistoryView {
    try {
        const raw = storage?.getItem(SALES_HISTORY_VIEW_KEY);
        if (!raw) return DEFAULT_SALES_HISTORY_VIEW;
        const parsed = ViewSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : DEFAULT_SALES_HISTORY_VIEW;
    } catch {
        return DEFAULT_SALES_HISTORY_VIEW;
    }
}

export function writeSalesHistoryView(view: SalesHistoryView, storage: Pick<Storage, "setItem"> | undefined = browserStorage()): void {
    try {
        storage?.setItem(SALES_HISTORY_VIEW_KEY, JSON.stringify(ViewSchema.parse(view)));
    } catch {
        // Storage may be blocked; the selection keeps working in memory for this page.
    }
}

/** MoM = (this month − previous month) ÷ previous month × 100, one decimal. No previous sales → null. */
export function momPercentage(current: number, previous: number | undefined): number | null {
    if (previous === undefined || previous <= 0) return null;
    return Math.round(((current - previous) / previous) * 1000) / 10;
}

export type SalesHistoryEntry = { month: number; year: number; actual_sales: number };
export type SalesHistoryCell = SalesHistoryEntry & { mom: number | null };

/** The last `view` months, each with its MoM against the month before it in the full history. */
export function visibleSalesHistory(history: readonly SalesHistoryEntry[], view: number): SalesHistoryCell[] {
    const start = Math.max(0, history.length - view);
    return history.slice(start).map((entry, index) => ({
        ...entry,
        mom: momPercentage(entry.actual_sales, history[start + index - 1]?.actual_sales),
    }));
}

const momFormatter = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "▲ +12,5%", "▼ −5,0%", "0,0%", or "—" when the previous month has no sales. */
export function formatMom(mom: number | null): string {
    if (mom === null) return "—";
    if (mom === 0) return `${momFormatter.format(0)}%`;
    return mom > 0 ? `▲ +${momFormatter.format(mom)}%` : `▼ −${momFormatter.format(Math.abs(mom))}%`;
}

/** Which months the calculation reads, by forecast method. Shown beside the display filter. */
export function salesHistoryCalculationLabel(input: {
    method: "MODEL" | "PERCENTAGE" | "OTHERS" | undefined;
    salesHistoryMonths: number | undefined;
    safetyWindowMonths: number | undefined;
    view: number;
}): string {
    const months = input.method === "MODEL" ? 14 : input.method === "OTHERS" ? input.safetyWindowMonths : input.salesHistoryMonths;
    if (months === undefined) return `Tampil ${input.view} bln`;
    const calculation = input.method === "MODEL"
        ? `Perhitungan Model memakai histori ${months} bln`
        : input.method === "OTHERS"
            ? `Safety Stock Others memakai rata-rata ${months} bln (Window Safety Stock)`
            : `Perhitungan memakai rata-rata ${months} bln (Pengaturan Forecast)`;
    return input.view === months ? calculation : `${calculation} · tampil ${input.view} bln`;
}
