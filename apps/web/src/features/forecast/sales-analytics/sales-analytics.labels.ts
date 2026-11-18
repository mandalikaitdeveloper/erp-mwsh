import type {
    ResponseSalesAnalyticsMonthDTO,
    SALES_ANALYTICS_TABS,
} from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";

export type SalesAnalyticsTab = (typeof SALES_ANALYTICS_TABS)[number];
export type SalesAnalyticsTrend = ResponseSalesAnalyticsMonthDTO["trend"];

export const SALES_ANALYTICS_TAB_LABELS: Record<SalesAnalyticsTab, string> = {
    all: "Semua FG",
    hampers: "Hampers",
};

/** The totals card title and the table footer label follow the tab. The CSV total row of the same tab uses the footer label. */
export const SALES_ANALYTICS_TOTAL_LABELS: Record<SalesAnalyticsTab, { totalTitle: string; footerLabel: string }> = {
    all: { totalTitle: "TOTAL ALL MoM FG", footerLabel: "TOTAL ALL FG" },
    hampers: { totalTitle: "TOTAL ALL MoM Hampers", footerLabel: "TOTAL ALL HAMPERS" },
};

/** The text colors are tokens. The trend also has an arrow and a word, so color is never the only signal (DS-A05). */
export const SALES_ANALYTICS_TREND_LABELS: Record<SalesAnalyticsTrend, { label: string; className: string }> = {
    UP: { label: "Naik", className: "text-success" },
    DOWN: { label: "Turun", className: "text-destructive" },
    STABLE: { label: "Stabil", className: "text-muted-foreground" },
};

export const SALES_ANALYTICS_MONTH_NAMES = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
] as const;

export const SALES_ANALYTICS_MONTH_SHORT_NAMES = [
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

export const SALES_ANALYTICS_COPY = {
    title: "Sales Analytics",
    description: "Qty pengeluaran FG per bulan dan pertumbuhan month-over-month.",
    momBaseZero: "MoM — (basis 0)",
    loadFailed: "Data Sales Analytics gagal dimuat. Silakan muat ulang.",
    retry: "Muat ulang",
    noPeriod: "Tidak ada periode untuk ditampilkan.",
    emptyNoFg: { title: "Belum ada FG di kategori ini", description: "FG muncul di sini setelah tercatat di Master FG." },
    emptyNoMatch: { title: "Tidak ada FG yang cocok", description: "Ubah pencarian atau filter periode dan channel.", action: "Reset filter" },
} as const;
