import { useForecast, useForecastTableState } from "../use.forecast";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ForecastList() {
    const { search, setSearch, queryParams } = useForecastTableState();
    const { forecasts, isLoading } = useForecast(queryParams);

    return (
        <div className="flex flex-col gap-4 p-6">
            <div className="flex items-center justify-between">
                <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">Forecast FG</h1>
                <Can perm={PERMISSIONS.forecast.run}>
                    <Button>Run Forecast</Button>
                </Can>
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
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
