import { useMemo } from "react";
import { CircleAlert, RefreshCw } from "lucide-react";
import type { PurchasePaymentAmountDTO, PurchasePaymentTermAmountDTO, QueryPurchasePaymentForecastDTO } from "@erp/shared/purchase/payment/payment.schema";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils/currency";
import { currentPaymentMonth } from "../payment-search";
import { usePaymentForecast } from "../use.payment";

const MONTH_NAMES = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"] as const;
/** The picker offers the current month and the next 11 months (D3: never an earlier month). */
const MONTHS_OFFERED = 12;

/** `Januari 2027` from `2027-01`. */
export function paymentMonthLabel(month: string): string {
    const [year, number] = month.split("-");
    return `${MONTH_NAMES[Number(number) - 1] ?? number} ${year}`;
}

function monthOptions(current: string, selected: string): string[] {
    const [year, number] = current.split("-").map(Number) as [number, number];
    const offered = Array.from({ length: MONTHS_OFFERED }, (_, index) => {
        const total = year * 12 + (number - 1) + index;
        return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
    });
    return offered.includes(selected) ? offered : [...offered, selected].sort();
}

/** One line per currency, never added (BR6); no value shows Rp0. */
function AmountLines({ value }: { value: PurchasePaymentAmountDTO }) {
    if (value.lines.length === 0) return <span className="text-sm">Rp0</span>;
    return (
        <div className="flex flex-col">
            {value.lines.map((line) => <span key={line.currency} className="text-sm">{formatCurrencyAmount(line.amount, line.currency)}</span>)}
        </div>
    );
}

function ForecastRow({ label, value, onSelect, emphasis = false }: {
    label: string;
    value: PurchasePaymentTermAmountDTO;
    /** A row with a target opens the tab `Termin` (ui.md); the total row has none. */
    onSelect?: () => void;
    emphasis?: boolean;
}) {
    return (
        <TableRow className={emphasis ? "bg-muted/50 font-bold" : undefined}>
            <TableCell>
                {onSelect === undefined ? <span className="text-sm font-bold">{label}</span> : <Button variant="link" className="h-auto p-0 text-sm font-bold" onClick={onSelect}>{label}</Button>}
            </TableCell>
            <TableCell className="text-right tabular-nums">{value.term_count}</TableCell>
            <TableCell className="text-right tabular-nums"><AmountLines value={value} /></TableCell>
            <TableCell className="text-right tabular-nums"><span className="text-sm">{formatIdr(value.amount_idr)}</span></TableCell>
        </TableRow>
    );
}

export type PaymentForecastTabProps = {
    query: QueryPurchasePaymentForecastDTO;
    onMonthChange: (month: string) => void;
    /** Click on `Lewat Jatuh Tempo`: the tab `Termin` with `status=OVERDUE`. */
    onSelectOverdue: () => void;
    /** Click on a period: the tab `Termin` with `due_from` and `due_to`, status cleared. */
    onSelectPeriod: (from: string, to: string) => void;
    now?: Date;
};

/**
 * Tab `Forecast` (BR7, BR8): one month in four periods, a row `Lewat Jatuh Tempo` above them in the current month, and a
 * total. A report table with at most six rows, so no infinite list. The set toggle and the cards are hidden on this tab.
 */
export function PaymentForecastTab({ query, onMonthChange, onSelectOverdue, onSelectPeriod, now }: PaymentForecastTabProps) {
    const forecast = usePaymentForecast(query);
    const current = currentPaymentMonth(now);
    const month = query.month ?? current;
    const options = useMemo(() => monthOptions(current, month), [current, month]);
    const data = forecast.data;

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Bulan</span>
                <Select value={month} onValueChange={onMonthChange}>
                    <SelectTrigger aria-label="Bulan" className="h-9 w-full bg-card text-xs sm:w-48"><SelectValue>{paymentMonthLabel(month)}</SelectValue></SelectTrigger>
                    <SelectContent>
                        {options.map((value) => <SelectItem key={value} value={value}>{paymentMonthLabel(value)}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>

            {forecast.isError && data === undefined ? (
                <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                    <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col items-start gap-2">
                        <p className="text-sm font-bold">Forecast pembayaran gagal dimuat.</p>
                        <Button variant="outline" size="sm" disabled={forecast.isFetching} onClick={() => { void forecast.refetch(); }}>
                            <RefreshCw className={`size-4 ${forecast.isFetching ? "animate-spin" : ""}`} aria-hidden="true" />Muat Ulang
                        </Button>
                    </div>
                </div>
            ) : data === undefined ? (
                <div role="status" aria-label="Memuat forecast pembayaran" className="flex flex-col gap-2">
                    {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)}
                </div>
            ) : (
                <>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Periode</TableHead>
                                <TableHead className="text-right">Jumlah Termin</TableHead>
                                <TableHead className="text-right">Nominal per Mata Uang</TableHead>
                                <TableHead className="text-right">Ekuivalen IDR</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {data.overdue !== null && <ForecastRow label="Lewat Jatuh Tempo" value={data.overdue} onSelect={onSelectOverdue} />}
                            {data.periods.map((period) => (
                                <ForecastRow key={period.from} label={`${period.start_day}–${period.end_day}`} value={period} onSelect={() => onSelectPeriod(period.from, period.to)} />
                            ))}
                            <ForecastRow label="Total" value={data.total} emphasis />
                        </TableBody>
                    </Table>
                    {data.total.term_count === 0 && <p className="text-sm text-muted-foreground">Tidak ada termin belum lunas di bulan ini.</p>}
                </>
            )}
        </div>
    );
}
