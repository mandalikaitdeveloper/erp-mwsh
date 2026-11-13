import { Badge } from "@/components/ui/badge";
import { formatPeriodMonthLabel } from "@/shared/period-month-options";

type LastBalance = { period_month: string; physical_qty: number } | null | undefined;

const formatQty = (value: number): string => value.toLocaleString("id-ID", { maximumFractionDigits: 2 });

/**
 * TOTAL cell of the RM and FG stock lists. A month without a stock row reads 0; the API then
 * sends the latest earlier balance, shown as "Belum SO bulan ini" (rm-stock BR8).
 */
export function StockTotalCell({ total, lastBalance }: { total: number; lastBalance: LastBalance }) {
    return (
        <div className="flex flex-col items-start gap-1">
            <span className={`font-mono font-bold text-sm ${total < 0 ? "text-destructive" : "text-foreground"}`}>{total}</span>
            {lastBalance && (
                <>
                    <Badge variant="outline" className="border-warning/40 bg-warning/10 text-[9px] text-warning">Belum SO bulan ini</Badge>
                    <span className="text-[10px] text-muted-foreground">
                        {`Saldo terakhir ${formatPeriodMonthLabel(lastBalance.period_month)}: ${formatQty(lastBalance.physical_qty)}`}
                    </span>
                </>
            )}
        </div>
    );
}
