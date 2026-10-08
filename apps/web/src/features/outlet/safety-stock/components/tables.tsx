import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { OutletSafetyStockDetailRowDTO, OutletSafetyStockSummaryRowDTO, OutletSafetyStockWeekDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { STATUS_LABEL, formatNumber, formatPercent, formatWeekDate, isMutedStatus } from "../format";

const rowTone = (muted: boolean) => cn(muted && "bg-destructive/10");

export function DetailTable({ rows, weeks }: { rows: OutletSafetyStockDetailRowDTO[]; weeks: OutletSafetyStockWeekDTO[] }) {
    return (
        <div className="overflow-x-auto rounded-xl border">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead className="sticky left-0 z-10 bg-card">Toko</TableHead>
                        <TableHead>Variant / SKU</TableHead>
                        {weeks.map((week) => (
                            <TableHead key={week.start} className="text-right">
                                <span className="block">{formatWeekDate(week.start)} – {formatWeekDate(week.end)}</span>
                                {week.incomplete && <Badge variant="outline" className="mt-1">Minggu tidak lengkap</Badge>}
                            </TableHead>
                        ))}
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead className="text-right">Rata-rata/minggu</TableHead>
                        <TableHead className="text-right">Simpangan baku</TableHead>
                        <TableHead className="text-right">Safety stock</TableHead>
                        <TableHead className="text-right">Buffer (minggu)</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {rows.map((row) => (
                        <TableRow key={`${row.outlet_code}|${row.product_code}`} className={rowTone(isMutedStatus(row.product_status))}>
                            <TableCell className="sticky left-0 z-10 bg-card">
                                <span className="block font-medium">{row.outlet_code}</span>
                                <span className="text-xs text-muted-foreground">{row.outlet_name ?? "Nama tidak tersedia"}</span>
                            </TableCell>
                            <TableCell>
                                <span className="block font-medium">{row.product_code}</span>
                                <span className="text-xs text-muted-foreground">{row.product_name ?? "Nama tidak tersedia"}</span>
                                <div className="mt-1 flex flex-wrap gap-1">
                                    <Badge variant={isMutedStatus(row.product_status) ? "destructive" : "secondary"}>{STATUS_LABEL[row.product_status]}</Badge>
                                    {row.insufficient_history && <Badge variant="outline">Histori kurang</Badge>}
                                </div>
                            </TableCell>
                            {row.weeks.map((value, index) => <TableCell key={weeks[index]?.start ?? index} className="text-right tabular-nums">{formatNumber(value)}</TableCell>)}
                            <TableCell className="text-right tabular-nums">{formatNumber(row.total_sales)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatNumber(row.weekly_average)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatNumber(row.standard_deviation)}</TableCell>
                            <TableCell className="text-right font-semibold tabular-nums">{formatNumber(row.safety_stock)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatNumber(row.buffer_weeks)}</TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    );
}

export function SummaryTable({ rows }: { rows: OutletSafetyStockSummaryRowDTO[] }) {
    return (
        <div className="overflow-x-auto rounded-xl border">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Variant / SKU</TableHead>
                        <TableHead className="text-right">Jumlah outlet</TableHead>
                        <TableHead className="text-right">Total penjualan</TableHead>
                        <TableHead className="text-right">Safety stock (total)</TableHead>
                        <TableHead className="text-right">Penjualan ÷ SS</TableHead>
                        <TableHead className="text-right">Buffer</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {rows.map((row) => (
                        <TableRow key={row.product_code} className={rowTone(isMutedStatus(row.product_status))}>
                            <TableCell>
                                <span className="block font-medium">{row.product_code}</span>
                                <span className="text-xs text-muted-foreground">{row.product_name ?? "Nama tidak tersedia"}</span>
                                <div className="mt-1">
                                    <Badge variant={isMutedStatus(row.product_status) ? "destructive" : "secondary"}>{STATUS_LABEL[row.product_status]}</Badge>
                                </div>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{row.outlet_count}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatNumber(row.total_sales)}</TableCell>
                            <TableCell className="text-right font-semibold tabular-nums">{formatNumber(row.safety_stock)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatNumber(row.sales_to_stock_ratio)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatPercent(row.buffer_percentage)}</TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    );
}
