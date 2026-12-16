import type { GenderEnumDTO, ProdevProjectionStatusDTO } from "@erp/shared";
import type { ResponseProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";

/** Gender of the new FG, step 1 (BR23). */
export const PRODEV_GENDER_LABELS: Record<GenderEnumDTO, string> = {
    WOMEN: "Wanita",
    MEN: "Pria",
    UNISEX: "Unisex",
};

/** Badges of a member whose FG Prodev created, and of an adopted group (BR25, BR26). */
export const PRODEV_CREATED_FG_BADGE = { label: "Dibuat Prodev", className: "border-info/25 bg-info/10 text-info" } as const;
export const PRODEV_ADOPTED_GROUP_BADGE = { label: "Grup lama", className: "border-warning/25 bg-warning/10 text-warning" } as const;

export const PRODEV_STATUS_LABELS: Record<ProdevProjectionStatusDTO, { label: string; className: string }> = {
    OPEN: { label: "Open", className: "border-info/25 bg-info/10 text-info" },
    FINISHED: { label: "Selesai", className: "border-success/25 bg-success/10 text-success" },
};

type ProdevWorkOrderStatus = ResponseProdevRecommendationDTO["work_orders"][number]["status"];

export const PRODEV_WORK_ORDER_STATUS_LABELS: Record<ProdevWorkOrderStatus, { label: string; className: string }> = {
    DRAFT: { label: "Draft", className: "border-warning/25 bg-warning/10 text-warning" },
    APPROVED: { label: "Approved", className: "border-success/25 bg-success/10 text-success" },
};

const MONTH_SHORT =["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"] as const;

/** "Feb 2027" for month 2 of 2027. */
export const formatLaunchPeriod = (month: number, year: number): string => `${MONTH_SHORT[month - 1] ?? month} ${year}`;

/** "Feb 2027 – Apr 2027" for launch month 2 of 2027 and horizon 3. One month gives "Feb 2027". */
export const formatPlanRange = (month: number, year: number, horizon: number): string => {
    const last = new Date(year, month - 1 + horizon - 1, 1);
    const from = formatLaunchPeriod(month, year);
    return horizon <= 1 ? from : `${from} – ${formatLaunchPeriod(last.getMonth() + 1, last.getFullYear())}`;
};

export const PRODEV_DETAIL_TABS = [
    { value: "ringkasan", label: "Ringkasan" },
    { value: "penjualan", label: "Penjualan" },
    { value: "bom", label: "BOM" },
    { value: "forecast", label: "Forecast FG" },
    { value: "rekomendasi", label: "Rekomendasi Material" },
] as const;

export type ProdevDetailTab = (typeof PRODEV_DETAIL_TABS)[number]["value"];

/** The `tab` search param of the detail route. An unknown value gives the first tab. */
export const parseDetailTab = (value: unknown): ProdevDetailTab =>
    PRODEV_DETAIL_TABS.find((tab) => tab.value === value)?.value ?? "ringkasan";
