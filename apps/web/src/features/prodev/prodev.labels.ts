import type { ProdevProjectionStatusDTO } from "@erp/shared";

export const PRODEV_STATUS_LABELS: Record<ProdevProjectionStatusDTO, { label: string; className: string }> = {
    OPEN: { label: "Open", className: "border-info/25 bg-info/10 text-info" },
    FINISHED: { label: "Selesai", className: "border-success/25 bg-success/10 text-success" },
};

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"] as const;

/** "Feb 2027" for month 2 of 2027. */
export const formatLaunchPeriod = (month: number, year: number): string => `${MONTH_SHORT[month - 1] ?? month} ${year}`;

/** "Feb 2027 – Apr 2027" for launch month 2 of 2027 and horizon 3. One month gives "Feb 2027". */
export const formatPlanRange = (month: number, year: number, horizon: number): string => {
    const last = new Date(year, month - 1 + horizon - 1, 1);
    const from = formatLaunchPeriod(month, year);
    return horizon <= 1 ? from : `${from} – ${formatLaunchPeriod(last.getMonth() + 1, last.getFullYear())}`;
};
