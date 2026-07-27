import { useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Search, Play, Lock } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useForecastQuery, useForecastTableState } from "../use.forecast";
import { RunForecastDialog } from "./run-dialog";
import { FinalizeForecastDialog } from "./finalize-dialog";
import { ManualOverrideCell, ResetForecastButton } from "./manual-override-cell";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

const STATUS_PILL_CLASS: Record<string, string> = {
    DRAFT: "bg-slate-50 text-slate-600 border-slate-200",
    FINALIZED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    ADJUSTED: "bg-amber-50 text-amber-700 border-amber-200",
};

function statusOf(row: ResponseForecastDTO) {
    return row.monthly_data.find((m) => m.is_actionable)?.status ?? null;
}

export function ForecastList() {
    usePageTitle("Forecast FG");
    const table = useForecastTableState();
    const { data: forecasts, isLoading, meta } = useForecastQuery(table.queryParams);
    const [runOpen, setRunOpen] = useState(false);
    const [finalizeOpen, setFinalizeOpen] = useState(false);
    const now = new Date();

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
                        <Button
                            size="sm"
                            variant="outline"
                            className="font-bold text-amber-600 hover:bg-amber-50 border-amber-200"
                            onClick={() => setFinalizeOpen(true)}
                        >
                            <Lock className="h-4 w-4 mr-2" /> Finalize Periode
                        </Button>
                    </Can>
                    <Can perm={PERMISSIONS.forecast.run}>
                        <Button
                            size="sm"
                            className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                            onClick={() => setRunOpen(true)}
                        >
                            <Play className="h-4 w-4 mr-2" /> Run Forecast
                        </Button>
                    </Can>
                </div>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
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
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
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
                open={finalizeOpen}
                onOpenChange={setFinalizeOpen}
                defaultMonth={now.getMonth() + 1}
                defaultYear={now.getFullYear()}
            />
        </div>
    );
}

/* ---------- Table Columns ---------- */

const columns: ColumnDef<ResponseForecastDTO>[] = [
    {
        id: "fg_code", accessorKey: "fg_code", enableHiding: false,
        header: () => <span className="text-[9px] uppercase">Kode</span>,
        cell: ({ row }) => (
            <span className="font-mono text-sm font-bold text-slate-800">{row.original.fg_code}</span>
        ),
    },
    {
        id: "fg_name", accessorKey: "fg_name", enableHiding: false,
        header: () => <span className="text-[9px] uppercase">Nama FG</span>,
        cell: ({ row }) => <span className="font-medium text-slate-800">{row.original.fg_name}</span>,
    },
    {
        id: "status", header: () => <span className="text-[9px] uppercase">Status</span>,
        cell: ({ row }) => {
            const s = statusOf(row.original);
            if (!s) return <span className="text-zinc-500 text-sm">-</span>;
            return (
                <StatusPill className={STATUS_PILL_CLASS[s] ?? STATUS_PILL_CLASS.DRAFT}>
                    {s}
                </StatusPill>
            );
        },
    },
    {
        id: "current_stock", header: () => <span className="text-[9px] uppercase">Stok</span>,
        cell: ({ row }) => (
            <span className="font-mono text-sm tabular-nums">{row.original.current_stock.toFixed(0)}</span>
        ),
    },
    {
        id: "total_forecast", header: () => <span className="text-[9px] uppercase">Total Fc</span>,
        cell: ({ row }) => (
            <span className="font-mono text-sm tabular-nums">{row.original.total_forecast.toFixed(0)}</span>
        ),
    },
    {
        id: "safety_stock", header: () => <span className="text-[9px] uppercase">Safety Stok</span>,
        cell: ({ row }) => (
            <span className="font-mono text-sm tabular-nums">{row.original.safety_stock.toFixed(0)}</span>
        ),
    },
    {
        id: "need_produce", header: () => <span className="text-[9px] uppercase">Need Prod.</span>,
        cell: ({ row }) => (
            <span className="font-mono text-sm font-bold tabular-nums text-slate-800">
                {row.original.need_produce.toFixed(0)}
            </span>
        ),
    },
    {
        id: "final_forecast",
        header: () => <span className="text-[9px] uppercase">Final Fc (Aktif)</span>,
        cell: ({ row }) => {
            const actionable = row.original.monthly_data.find((m) => m.is_actionable);
            return actionable ? (
                <ManualOverrideCell fg_id={row.original.fg_id} month={actionable} />
            ) : (
                <span className="text-zinc-500 text-sm">-</span>
            );
        },
    },
    {
        id: "actions", header: "AKSI",
        cell: ({ row }) => <ResetForecastButton fg_id={row.original.fg_id} />,
    },
];
