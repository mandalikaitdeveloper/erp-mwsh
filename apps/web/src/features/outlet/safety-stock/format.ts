import type { FGStatusEnumDTO } from "@erp/shared/enums";
import { SAFETY_STOCK_SERVICE_LEVELS, SAFETY_STOCK_Z_BY_LEVEL } from "@erp/shared/outlet/safety-stock/safety-stock.schema";

const numberFormat = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const zFormat = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const dateFormat = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", timeZone: "UTC" });

export const formatNumber = (value: number | null): string => (value === null ? "—" : numberFormat.format(value));
export const formatPercent = (value: number | null): string => (value === null ? "—" : `${numberFormat.format(value)}%`);
export const formatWeekDate = (date: string): string => dateFormat.format(new Date(`${date}T00:00:00Z`));
export const formatZ = (level: number): string => zFormat.format(SAFETY_STOCK_Z_BY_LEVEL[level] ?? 0);
export const serviceLevelOptions = SAFETY_STOCK_SERVICE_LEVELS.map((level) => ({ value: String(level), label: `${level}% (Z ${formatZ(level)})` }));

export const STATUS_LABEL: Record<FGStatusEnumDTO, string> = {
    ACTIVE: "Aktif",
    FAVOURITE: "Favourite",
    NEW_LAUNCHING: "New Launching",
    DISCONTINUE: "Discontinue",
    PENDING: "Pending",
};
export const STATUS_OPTIONS: FGStatusEnumDTO[] = ["ACTIVE", "FAVOURITE", "NEW_LAUNCHING", "DISCONTINUE", "PENDING"];

// Discontinued and pending items get a tinted row with a visible label, not colour alone.
export const isMutedStatus = (status: FGStatusEnumDTO): boolean => status === "DISCONTINUE" || status === "PENDING";
