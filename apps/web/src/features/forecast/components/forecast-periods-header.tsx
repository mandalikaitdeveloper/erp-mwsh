import { cn } from "@/lib/utils";
import { formatForecastPeriod } from "./period-label";

type Period = { month: number; year: number };

/** Shown above the forecast months so the Safety Stock addition is clear without a hover. */
export const SAFETY_ADDITION_LEGEND = "Forecast Percentage sudah termasuk Safety Stock Toko + Gudang di bulan penerapan (Top 6 atau Lainnya).";

function GrowthLabel({ value, loading }: { value: number | null | undefined; loading: boolean }) {
    const text = value == null ? (loading ? "…" : "—") : `${value > 0 ? "+" : ""}${value}%`;
    return (
        <span
            title="Growth bulanan dari pengaturan saat ini. Jalankan ulang untuk menerapkannya pada forecast."
            className={cn("whitespace-nowrap text-[9px] font-semibold leading-3 tabular-nums",
                value != null && value > 0 ? "text-success" : value != null && value < 0 ? "text-destructive" : "text-muted-foreground")}
        >
            {text}
        </span>
    );
}

type ForecastPeriodsHeaderProps = {
    periods: Period[];
    growthByPeriod?: ReadonlyMap<string, number | null>;
    loading: boolean;
    safetyWindowMonths?: number;
    showGrowth?: boolean;
    /** False for Forecast Others: an FG Others gets no Safety Stock Toko and no Gudang (BR1). */
    showSafetyLegend?: boolean;
};

export function ForecastPeriodsHeader({ periods, growthByPeriod, loading, safetyWindowMonths, showGrowth = true, showSafetyLegend = true }: ForecastPeriodsHeaderProps) {
    return (
        <div className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between gap-2 leading-3">
                <span className="text-[9px] uppercase">Forecast</span>
                {safetyWindowMonths !== undefined && (
                    <span className="text-[8px] font-medium normal-case text-success">Window Safety Stock: {safetyWindowMonths} bulan</span>
                )}
            </div>
            {showSafetyLegend && <span className="text-[8px] font-medium normal-case leading-3 text-info">{SAFETY_ADDITION_LEGEND}</span>}
            <div className="flex items-start gap-2">
                {periods.map((period) => (
                    <div key={`${period.year}-${period.month}`} className="flex min-w-[64px] flex-1 flex-col items-center normal-case">
                        <span className="whitespace-nowrap text-[9px] font-medium leading-3 text-muted-foreground">
                            {formatForecastPeriod(period.month, period.year)}
                        </span>
                        {showGrowth && <GrowthLabel value={growthByPeriod?.get(`${period.year}-${period.month}`)} loading={loading} />}
                    </div>
                ))}
            </div>
        </div>
    );
}
