import type { QueryForecastHistoryDTO, ForecastHistoryStoredRowDTO } from "@erp/shared/forecast/history/history.schema";
import type { ForecastHistoryCompleteContextDTO } from "@erp/shared/forecast/history/history-meta.schema";
import type { QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { renderMaterialForecastPrint } from "../../components/forecast-print";
import { formatForecastPeriod } from "../../components/period-label";

export function archiveReportQuery(context: ForecastHistoryCompleteContextDTO, filters: QueryForecastHistoryDTO): QueryForecastRmDTO {
    return { start_month: context.month, start_year: context.year, horizon: context.horizon, po_months: context.po_months ?? undefined, group: filters.group, visibility: filters.visibility, search: filters.search };
}

export function renderLegacyHistoryReport(rows: ForecastHistoryStoredRowDTO[]): string {
    const headers = ["Identitas saat migrasi", "Periode tersimpan", "Base Forecast tersimpan", "Final Forecast tersimpan", "Need tersimpan", "Safety tersimpan", "Rasio Safety tersimpan", "MAE tersimpan"];
    const cells = rows.flatMap((row) => {
        const payload = row.payload;
        if (payload.kind !== "LEGACY_FG" && payload.kind !== "LEGACY_RM") return [];
        return [[{ value: `${row.code ?? "—"} ${row.name ?? row.entity_key}` }, { value: formatForecastPeriod(payload.month, payload.year) }, ...[payload.base_forecast, payload.final_forecast, payload.need_produce, payload.safety_stock_quantity, payload.safety_stock_ratio, payload.mean_absolute_error].map((value) => ({ value }))]];
    });
    return renderMaterialForecastPrint("FINALIZED lama", "Snapshot lengkap tidak tersedia. Hanya fakta tersimpan; konteks perhitungan asli tidak tersedia. Identitas dari master saat migrasi.", headers.map((value) => ({ value })), cells);
}
