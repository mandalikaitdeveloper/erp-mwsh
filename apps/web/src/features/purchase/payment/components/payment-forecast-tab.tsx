import { useMemo } from "react";
import { ChevronRight, CircleAlert, RefreshCw } from "lucide-react";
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
    if (value.lines.length === 0) return <span className="text-xs">Rp0</span>;
    return (
        <div className="ml-auto flex max-w-56 flex-col gap-1">
            {value.lines.map((line) => <span key={line.currency} data-currency={line.currency} className="flex justify-between gap-2 text-xs before:font-normal before:text-muted-foreground before:content-[attr(data-currency)]">{formatCurrencyAmount(line.amount, line.currency)}</span>)}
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
        <TableRow className={`max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:items-center max-sm:px-3 max-sm:py-2 ${emphasis ? "bg-muted/50 font-bold" : ""}`}>
            <TableCell>
                {onSelect === undefined ? <strong>{label}</strong> : (
                    <Button variant="link" className="h-11 whitespace-normal p-0 text-left text-[13px] font-semibold lg:h-9" onClick={onSelect}>
                        {label}<ChevronRight aria-hidden="true" />
                    </Button>
                )}
            </TableCell>
            <TableCell className="text-right tabular-nums max-sm:after:content-['_termin']">{value.term_count}</TableCell>
            <TableCell className="text-right tabular-nums max-sm:col-span-2 max-sm:border-t max-sm:[&>div]:max-w-none">
                <AmountLines value={value} />
            </TableCell>
            <TableCell className="text-right font-semibold tabular-nums max-sm:col-span-2 max-sm:flex max-sm:justify-between max-sm:gap-2 max-sm:before:font-normal max-sm:before:text-muted-foreground max-sm:before:content-['Ekuivalen_IDR']">
                <span>{formatIdr(value.amount_idr)}</span>
            </TableCell>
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
        <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 bg-card px-3 py-2">
                <h2 className="mr-auto text-sm font-bold max-sm:w-full">Forecast Pembayaran</h2>
                <span className="text-xs font-medium text-muted-foreground">Bulan</span>
                <Select value={month} onValueChange={onMonthChange}>
                    <SelectTrigger aria-label="Bulan" className="min-h-11 grow bg-card text-xs sm:w-48 sm:grow-0 lg:min-h-9"><SelectValue>{paymentMonthLabel(month)}</SelectValue></SelectTrigger>
                    <SelectContent>
                        {options.map((value) => <SelectItem key={value} value={value}>{paymentMonthLabel(value)}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>

            {forecast.isError && data === undefined ? (
                <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                    <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col items-start gap-2">
                        <p className="text-xs font-bold">Forecast pembayaran gagal dimuat.</p>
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
                    <div className="overflow-hidden rounded border bg-card">
                        <Table className="max-sm:block [&_td]:py-2 [&_td]:text-xs max-sm:[&_td]:whitespace-normal max-sm:[&_td]:px-0 max-sm:[&_td]:py-1 max-sm:[&_td]:[overflow-wrap:anywhere] [&_th]:whitespace-normal">
                            <TableHeader className="max-sm:sr-only">
                                <TableRow>
                                    <TableHead>Periode</TableHead>
                                    <TableHead className="text-right">Jumlah Termin</TableHead>
                                    <TableHead className="text-right">Nominal per Mata Uang</TableHead>
                                    <TableHead className="text-right">Ekuivalen IDR</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className="max-sm:block">
                                {data.overdue !== null && <ForecastRow label="Lewat Jatuh Tempo" value={data.overdue} onSelect={onSelectOverdue} />}
                                {data.periods.map((period) => (
                                    <ForecastRow key={period.from} label={`${period.start_day}–${period.end_day}`} value={period} onSelect={() => onSelectPeriod(period.from, period.to)} />
                                ))}
                                <ForecastRow label="Total" value={data.total} emphasis />
                            </TableBody>
                        </Table>
                    </div>
                    {data.total.term_count === 0 && <p className="text-xs text-muted-foreground">Tidak ada termin belum lunas di bulan ini.</p>}
                </>
            )}
        </div>
    );
}
