import { ITEM_STATUS } from "@erp/shared/enums";
import { ITEM_STATUS_LABEL, type ItemStatus } from "@/features/item/components/item-labels";
import { SAFETY_STOCK_SERVICE_LEVELS, SAFETY_STOCK_Z_BY_LEVEL } from "@erp/shared/outlet/safety-stock/safety-stock.schema";

const numberFormat = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const zFormat = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const dateFormat = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", timeZone: "UTC" });

export const formatNumber = (value: number | null): string => (value === null ? "—" : numberFormat.format(value));
export const formatPercent = (value: number | null): string => (value === null ? "—" : `${numberFormat.format(value)}%`);
export const formatWeekDate = (date: string): string => dateFormat.format(new Date(`${date}T00:00:00Z`));
export const formatZ = (level: number): string => zFormat.format(SAFETY_STOCK_Z_BY_LEVEL[level] ?? 0);
export const serviceLevelOptions = SAFETY_STOCK_SERVICE_LEVELS.map((level) => ({ value: String(level), label: `${level}% (Z ${formatZ(level)})` }));

export const STATUS_LABEL: Record<ItemStatus, string> = ITEM_STATUS_LABEL;
export const STATUS_OPTIONS: ItemStatus[] = [...ITEM_STATUS];

// Pill colors follow the item list colors (ui.md): ACTIVE success, NEW_LAUNCHING primary, DISCONTINUE destructive.
export const STATUS_TONE: Record<ItemStatus, string> = {
    ACTIVE: "border-success/25 bg-success/10 text-success",
    NEW_LAUNCHING: "border-primary/25 bg-primary/10 text-primary",
    DISCONTINUE: "border-destructive/25 bg-destructive/10 text-destructive",
};

// Discontinued items get a tinted row with a visible label, not colour alone.
export const isMutedStatus = (status: ItemStatus): boolean => status === "DISCONTINUE";
