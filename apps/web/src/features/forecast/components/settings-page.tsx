import { Settings, Sigma } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { FORECAST_MODEL, type ForecastModelDTO } from "@erp/shared";
import { useForecastSetting, useFormForecastSettings } from "../use.forecast";

// Copied from apps/api/.../forecast/forecast.engine.ts's actual implementation
// (window size, alpha/beta, dispatch thresholds) — keep in sync if the engine changes.
const FORECAST_MODEL_INFO: Record<ForecastModelDTO, { label: string; description: string }> = {
    AUTO: {
        label: "Auto (Rekomendasi)",
        description: "Pilih model otomatis berdasar jumlah bulan histori penjualan yang tidak nol: ≥12 bulan → ETS, ≥6 bulan → Theta, ≥3 bulan → Weighted Moving Average, <3 bulan → Linear Regression.",
    },
    SIMPLE_MOVING_AVERAGE: {
        label: "Simple Moving Average (SMA)",
        description: "Rata-rata penjualan 3 bulan terakhir, hasil forecast datar (flat) untuk seluruh horizon.",
    },
    WEIGHTED_MOVING_AVERAGE: {
        label: "Weighted Moving Average (WMA)",
        description: "Rata-rata tertimbang seluruh histori — bulan yang lebih baru diberi bobot lebih besar.",
    },
    EXPONENTIAL_SMOOTHING: {
        label: "Exponential Smoothing (Holt Linear)",
        description: "Double exponential smoothing dengan level + trend (alpha 0.3, beta 0.1) — cocok untuk data bertren tanpa musiman.",
    },
    HOLT_WINTERS: {
        label: "Holt-Winters (Additive)",
        description: "Level + trend + musiman aditif (siklus 12 bulan). Otomatis turun ke Exponential Smoothing jika histori kurang dari 12 bulan.",
    },
    ETS: {
        label: "ETS (Grid Search)",
        description: "Mencoba banyak kombinasi alpha/beta/gamma pada Holt-Winters (≥12 bulan histori) atau Holt Linear (<12 bulan), lalu pilih hasil dengan error (MAE) terkecil.",
    },
    THETA: {
        label: "Theta Method",
        description: "Menggabungkan garis tren linear dan garis Theta (2×data − tren) yang dihaluskan — dikenal akurat untuk data pendek/menengah.",
    },
    LINEAR_REGRESSION: {
        label: "Linear Regression",
        description: "Garis tren least-squares atas seluruh histori penjualan. Model fallback saat data sangat terbatas.",
    },
};

export function ForecastSettingsPage() {
    usePageTitle("Pengaturan Forecast");
    const { data: setting, isLoading, isError } = useForecastSetting();
    const updateSetting = useFormForecastSettings();

    if (isLoading) return <div className="p-6"><p className="text-sm text-muted-foreground">Memuat...</p></div>;
    if (isError) return <div className="p-6"><p className="text-sm text-destructive">Pengaturan forecast gagal dimuat.</p></div>;
    if (!setting) return <div className="p-6"><p className="text-sm text-muted-foreground">Pengaturan belum tersedia.</p></div>;

    return (
        <div className="flex flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                    Pengaturan Forecast
                </h1>
                <p className="text-sm text-muted-foreground font-medium">
                    Konfigurasi global formula safety stock.
                </p>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-row items-center gap-3 p-6">
                    <div className="p-2.5 bg-primary/10 rounded-md">
                        <Settings className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <div className="text-base font-bold text-foreground">Lead Time Factor</div>
                        <p className="text-[11px] text-muted-foreground">
                            Jika ON, safety stock dikali sqrt(lead_time / 30) per FG.
                        </p>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <Can perm={PERMISSIONS.forecast.settingsManage}>
                        <div className="flex items-center gap-3 rounded-md bg-muted p-4">
                            <Switch
                                id="use_lead_time"
                                checked={setting.use_lead_time}
                                onCheckedChange={(checked) => updateSetting.mutate({ forecast_method: "MODEL", use_lead_time: checked, sales_history_months: 3, safety_window_months: 4 })}
                                disabled={updateSetting.isPending}
                            />
                            <Label htmlFor="use_lead_time" className="font-medium text-foreground">
                                Gunakan lead_time dalam formula safety stock
                            </Label>
                        </div>
                    </Can>
                    <p className="text-[11px] text-muted-foreground mt-2">
                        Formula: z_value x MAE x {`sqrt(lead_time / 30)`} (jika ON) atau z_value x MAE x 1 (jika OFF).
                    </p>
                </CardContent>
            </Card>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-row items-center gap-3 p-6">
                    <div className="p-2.5 bg-primary/10 rounded-md">
                        <Sigma className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <div className="text-base font-bold text-foreground">Model Forecasting</div>
                        <p className="text-[11px] text-muted-foreground">
                            Penjelasan metode yang dipakai engine forecast per FG.
                        </p>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <div className="divide-y divide-border rounded-md border border-border">
                        {FORECAST_MODEL.map((model) => (
                            <div key={model} className="flex flex-col gap-1 p-3 sm:flex-row sm:items-start sm:gap-4">
                                <span className="shrink-0 rounded-md border border-primary/20 bg-primary/5 px-2 py-1 text-center text-[10px] font-bold text-primary sm:w-44">
                                    {FORECAST_MODEL_INFO[model].label}
                                </span>
                                <p className="text-[11px] leading-relaxed text-muted-foreground">
                                    {FORECAST_MODEL_INFO[model].description}
                                </p>
                            </div>
                        ))}
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
