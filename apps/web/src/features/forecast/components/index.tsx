import { useState } from "react";
import { useForecast, useForecastTableState } from "../use.forecast";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RunForecastDialog } from "./run-dialog";
import { FinalizeForecastDialog } from "./finalize-dialog";
import { ManualOverrideCell, ResetForecastButton } from "./manual-override-cell";

export function ForecastList() {
    const { search, setSearch, queryParams } = useForecastTableState();
    const { forecasts, isLoading } = useForecast(queryParams);
    const [runOpen, setRunOpen] = useState(false);
    const [finalizeOpen, setFinalizeOpen] = useState(false);
    const now = new Date();

    return (
        <div className="flex flex-col gap-4 p-6">
            <div className="flex items-center justify-between">
                <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">Forecast FG</h1>
                <div className="flex items-center gap-2">
                    <Can perm={PERMISSIONS.forecast.finalize}>
                        <Button variant="outline" onClick={() => setFinalizeOpen(true)}>Finalize Periode</Button>
                    </Can>
                    <Can perm={PERMISSIONS.forecast.run}>
                        <Button onClick={() => setRunOpen(true)}>Run Forecast</Button>
                    </Can>
                </div>
            </div>

            <Input
                placeholder="Cari kode / nama FG..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="max-w-sm"
            />

            {isLoading ? (
                <p className="text-sm text-zinc-500">Memuat...</p>
            ) : (
                <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <table className="w-full text-sm">
                        <thead className="bg-zinc-50 dark:bg-zinc-900">
                            <tr>
                                <th className="p-3 text-left">Kode</th>
                                <th className="p-3 text-left">Nama FG</th>
                                <th className="p-3 text-right">Stok Saat Ini</th>
                                <th className="p-3 text-right">Total Forecast</th>
                                <th className="p-3 text-right">Safety Stock</th>
                                <th className="p-3 text-right">Need Produce</th>
                                <th className="p-3 text-right">Final Forecast (Bulan Aktif)</th>
                                <th className="p-3 text-center">Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {forecasts?.items.map((row) => (
                                <tr key={row.fg_id} className="border-t border-zinc-200 dark:border-zinc-800">
                                    <td className="p-3">{row.fg_code}</td>
                                    <td className="p-3">{row.fg_name}</td>
                                    <td className="p-3 text-right">{row.current_stock}</td>
                                    <td className="p-3 text-right">{row.total_forecast.toFixed(0)}</td>
                                    <td className="p-3 text-right">{row.safety_stock.toFixed(0)}</td>
                                    <td className="p-3 text-right font-medium">{row.need_produce.toFixed(0)}</td>
                                    <td className="p-3 text-right">
                                        {(() => {
                                            const actionable = row.monthly_data.find((m) => m.is_actionable);
                                            return actionable ? <ManualOverrideCell fg_id={row.fg_id} month={actionable} /> : "-";
                                        })()}
                                    </td>
                                    <td className="p-3 text-center"><ResetForecastButton fg_id={row.fg_id} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            <RunForecastDialog open={runOpen} onOpenChange={setRunOpen} />
            <FinalizeForecastDialog
                open={finalizeOpen} onOpenChange={setFinalizeOpen}
                defaultMonth={Number(queryParams.start_month) || now.getMonth() + 1}
                defaultYear={Number(queryParams.start_year) || now.getFullYear()}
            />
        </div>
    );
}
