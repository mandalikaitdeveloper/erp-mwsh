import type { ColumnDef } from "@tanstack/react-table";
import type { ForecastHistoryStoredRowDTO } from "@erp/shared/forecast/history/history.schema";
import { formatForecastPeriod, formatQty } from "../../components/period-label";

export function getLegacyHistoryColumns(): ColumnDef<ForecastHistoryStoredRowDTO>[] {
    return [
        { id: "identity", header: "Identitas saat migrasi", cell: ({ row }) => <div>{row.original.code ?? "—"}<p className="text-xs text-muted-foreground">{row.original.name ?? row.original.entity_key}</p></div> },
        { id: "period", header: "Periode tersimpan", cell: ({ row }) => row.original.payload.kind === "LEGACY_FG" || row.original.payload.kind === "LEGACY_RM" ? formatForecastPeriod(row.original.payload.month, row.original.payload.year) : "—" },
        ...(["base_forecast", "final_forecast", "need_produce", "safety_stock_quantity", "safety_stock_ratio", "mean_absolute_error"] as const).map((field): ColumnDef<ForecastHistoryStoredRowDTO> => ({
            id: field, header: { base_forecast: "Base Forecast tersimpan", final_forecast: "Final Forecast tersimpan", need_produce: "Need tersimpan", safety_stock_quantity: "Safety tersimpan", safety_stock_ratio: "Rasio Safety tersimpan", mean_absolute_error: "MAE tersimpan" }[field],
            cell: ({ row }) => {
                const payload = row.original.payload;
                if (payload.kind !== "LEGACY_FG" && payload.kind !== "LEGACY_RM") return "—";
                return payload[field] === null ? "—" : formatQty(payload[field]);
            },
        })),
    ];
}
