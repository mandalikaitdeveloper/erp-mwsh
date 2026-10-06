import type { ForecastHistoryContextDTO } from "@erp/shared/forecast/history/history-meta.schema";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatForecastPeriod } from "../../components/period-label";

export function HistoryBanner({ context }: { context: ForecastHistoryContextDTO }) {
    if (context.state === "LIVE") return null;
    return <Alert className="border-warning/25 bg-warning/10">
        <AlertTitle>{context.state === "COMPLETE" ? "Arsip FINALIZED" : "FINALIZED lama — snapshot lengkap tidak tersedia"}</AlertTitle>
        <AlertDescription>
            {formatForecastPeriod(context.month, context.year)} · {context.scope === "RM" ? "Seluruh RM reguler" : context.scope === "FG_OTHERS" ? "FG Others" : "FG General"}.
            {context.state === "COMPLETE" ? <span> Horizon terkunci {context.horizon} bulan · {context.source} · Finalized {new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(context.finalized_at)} oleh {context.finalized_by}. Sales Window: {context.captured_settings.sales_history_months ?? "tidak tersedia"} · Safety Window: {context.captured_settings.safety_window_months ?? "tidak tersedia"}. Periode berikutnya tetap dapat diedit.</span> : <span> Hanya nilai tersimpan yang ditampilkan. Stok, supplier, BOM, jendela perhitungan, dan waktu finalisasi asli tidak tersedia; klasifikasi berasal dari master saat migrasi.</span>}
        </AlertDescription>
    </Alert>;
}
