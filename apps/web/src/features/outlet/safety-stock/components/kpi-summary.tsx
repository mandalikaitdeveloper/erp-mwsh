import { Package, ShieldCheck, BarChart3, Calendar, Layers } from "lucide-react";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { formatNumber, formatZ } from "../format";
import type { ResponseOutletSafetyStockDTO, ResponseOutletSafetyStockSummaryDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";

export function SafetyStockKpis({
    data,
    isSummary,
    loading,
}: {
    data: ResponseOutletSafetyStockDTO | ResponseOutletSafetyStockSummaryDTO;
    isSummary: boolean;
    loading: boolean;
}) {
    return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
                label={isSummary ? "Total Produk (FG)" : "Total Pasangan"}
                value={String(data.total)}
                hint={isSummary ? "SKU FG terdaftar periode ini" : "Outlet × FG terdaftar"}
                icon={isSummary ? Layers : Package}
                accent="primary"
                loading={loading}
            />
            <KpiCard
                label="Target Layanan (SL)"
                value={`${data.service_level}%`}
                hint={`Faktor Z: ${formatZ(data.service_level)}`}
                icon={ShieldCheck}
                accent="info"
            />
            <KpiCard
                label="Penjualan Kalender"
                value={formatNumber(data.reconciliation.calendar_month_sales)}
                hint="Total unit kalender bulan"
                icon={BarChart3}
                accent="success"
                loading={loading}
            />
            <KpiCard
                label="Minggu Terhitung"
                value={formatNumber(data.reconciliation.counted_week_sales)}
                hint={`${data.weeks.length} minggu (Selisih: ${formatNumber(data.reconciliation.delta)})`}
                icon={Calendar}
                accent="primary"
                loading={loading}
            />
        </div>
    );
}
