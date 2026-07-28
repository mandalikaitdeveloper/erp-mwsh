// apps/web/src/features/forecast/components/index.tsx
import { useMemo, useState } from "react";
import { Search, Play, Lock } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useForecastQuery, useForecastTableState } from "../use.forecast";
import { RunForecastDialog } from "./run-dialog";
import { FinalizeForecastDialog } from "./finalize-dialog";
import { SafetyRatioDialog } from "./safety-ratio-dialog";
import { getForecastColumns } from "./columns";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function ForecastList() {
    usePageTitle("Forecast FG");
    const table = useForecastTableState();
    const { data: forecasts, meta, isLoading, isError } = useForecastQuery(table.queryParams);
    const [runOpen, setRunOpen] = useState(false);
    const [finalizeOpen, setFinalizeOpen] = useState(false);
    const [safetyRatioRow, setSafetyRatioRow] = useState<ResponseForecastDTO | null>(null);
    const now = new Date();

    const periods = useMemo(
        () =>
            Array.from({ length: table.horizon }, (_, i) => {
                const d = new Date(table.start_year, table.start_month - 1 + i, 1);
                return { month: d.getMonth() + 1, year: d.getFullYear() };
            }),
        [table.horizon, table.start_month, table.start_year],
    );

    const columns = useMemo(
        () => getForecastColumns({ periods, onEditSafetyRatio: setSafetyRatioRow }),
        [periods],
    );

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Forecast FG
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Demand forecasting engine + safety stock + manual override.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Can perm={PERMISSIONS.forecast.finalize}>
                        <Button size="sm" variant="outline" className="font-bold text-amber-600 hover:bg-amber-50 border-amber-200" onClick={() => setFinalizeOpen(true)}>
                            <Lock className="h-4 w-4 mr-2" /> Finalize Periode
                        </Button>
                    </Can>
                    <Can perm={PERMISSIONS.forecast.run}>
                        <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none" onClick={() => setRunOpen(true)}>
                            <Play className="h-4 w-4 mr-2" /> Run Forecast
                        </Button>
                    </Can>
                </div>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 flex flex-col lg:flex-row gap-3 items-start lg:items-end justify-between">
                    <InputGroup className="w-full md:w-72 bg-white">
                        <InputGroupAddon>
                            <Search className="h-4 w-4 text-slate-400" />
                        </InputGroupAddon>
                        <InputGroupInput
                            placeholder="Cari kode atau nama FG..."
                            value={table.search}
                            className="h-9 text-xs font-medium"
                            onChange={(e) => table.setSearch(e.target.value)}
                        />
                    </InputGroup>

                    <div className="flex items-center gap-2 flex-wrap">
                        <Select
                            value={table.status ?? "ALL"}
                            onValueChange={(v) => table.setStatus(v === "ALL" ? undefined : (v as ResponseForecastDTO["monthly_data"][number]["status"]))}
                        >
                            <SelectTrigger className="w-32 border h-9 text-xs font-bold bg-white">
                                <SelectValue placeholder="Status" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">Semua Status</SelectItem>
                                <SelectItem value="DRAFT">Draft</SelectItem>
                                <SelectItem value="ADJUSTED">Adjusted</SelectItem>
                                <SelectItem value="FINALIZED">Finalized</SelectItem>
                            </SelectContent>
                        </Select>
                        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border bg-muted/30">
                            <Label className="text-[10px] font-bold uppercase text-muted-foreground">Periode</Label>
                            <Select value={String(table.start_month)} onValueChange={(v) => table.setStartPeriod(Number(v), table.start_year)}>
                                <SelectTrigger className="w-16 border-none bg-transparent h-6 p-0 text-xs font-bold"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {MONTH_NAMES.map((name, i) => (
                                        <SelectItem key={i + 1} value={String(i + 1)}>{name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Select value={String(table.start_year)} onValueChange={(v) => table.setStartPeriod(table.start_month, Number(v))}>
                                <SelectTrigger className="w-16 border-none bg-transparent h-6 p-0 text-xs font-bold"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {Array.from({ length: 4 }, (_, i) => now.getFullYear() - 2 + i).map((y) => (
                                        <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border bg-muted/30">
                            <Label className="text-[10px] font-bold uppercase text-muted-foreground">Horizon</Label>
                            <Select value={String(table.horizon)} onValueChange={(v) => table.setHorizon(Number(v))}>
                                <SelectTrigger className="w-16 border-none bg-transparent h-6 p-0 text-xs font-bold"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                                        <SelectItem key={h} value={String(h)}>{h} Bln</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : isError ? (
                        <p className="text-sm text-rose-600">Gagal memuat data forecast.</p>
                    ) : !forecasts || forecasts.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-10">Tidak ada data forecast untuk periode ini.</p>
                    ) : (
                        <DataTable
                            tableId="forecast-table"
                            columns={columns}
                            data={forecasts}
                            page={table.queryParams.page ?? 1}
                            pageSize={table.queryParams.take ?? 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseForecastDTO) => row.fg_id}
                        />
                    )}
                </CardContent>
            </Card>

            <RunForecastDialog open={runOpen} onOpenChange={setRunOpen} />
            <FinalizeForecastDialog
                open={finalizeOpen} onOpenChange={setFinalizeOpen}
                defaultMonth={table.start_month} defaultYear={table.start_year}
            />
            <SafetyRatioDialog
                open={!!safetyRatioRow} onOpenChange={(o) => !o && setSafetyRatioRow(null)}
                row={safetyRatioRow} month={table.start_month} year={table.start_year}
            />
        </div>
    );
}
