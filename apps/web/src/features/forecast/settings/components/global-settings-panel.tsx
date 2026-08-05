import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Settings } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { SelectForm, type Option } from "@/components/ui/form/select";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { usePermissions } from "@/features/auth/use.permissions";
import { useGlobalSettings, useFormSettingsGlobal } from "@/features/forecast/settings/use.settings";
import { PanelError, PanelLoading } from "./panel-state";
import {
    RequestForecastSettingSchema,
    type RequestForecastSettingDTO,
} from "@erp/shared/forecast/settings/settings.schema";

const MONTH_OPTIONS: Option[] = Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    return { value: month, label: String(month) };
});

const FORECAST_MODEL_OPTIONS: Array<{ value: string; label: string; description: string }> = [
    {
        value: "SIMPLE_MOVING_AVERAGE",
        label: "Simple Moving Average",
        description: "Rata-rata sederhana dari N bulan terakhir. Cocok untuk permintaan stabil tanpa tren.",
    },
    {
        value: "WEIGHTED_MOVING_AVERAGE",
        label: "Weighted Moving Average",
        description: "Rata-rata berbobot dengan bulan terdekat mendapat bobot lebih besar.",
    },
    {
        value: "EXPONENTIAL_SMOOTHING",
        label: "Exponential Smoothing",
        description: "Memperhatikan seluruh riwayat dengan bobot meluruh secara eksponensial.",
    },
    {
        value: "HOLT_WINTERS",
        label: "Holt-Winters",
        description: "Memodelkan tren dan musim (seasonality) pada data historis.",
    },
    {
        value: "LINEAR_REGRESSION",
        label: "Linear Regression",
        description: "Proyeksi garis tren linier berdasarkan waktu.",
    },
    {
        value: "ETS",
        label: "ETS (Error Trend Seasonality)",
        description: "Keluarga model eksponensial dengan komponen error, tren, dan musim.",
    },
    {
        value: "THETA",
        label: "Theta Method",
        description: "Dekomposisi deret waktu menjadi garis tren dengan pelandaian (flattening).",
    },
    {
        value: "AUTO",
        label: "Auto",
        description: "Sistem memilih model terbaik secara otomatis dari metrik akurasi.",
    },
];

export function GlobalSettingsPanel() {
    const { data: setting, isLoading, isError } = useGlobalSettings();
    const updateSettings = useFormSettingsGlobal();
    const { has } = usePermissions();
    const canWrite = has(PERMISSIONS.forecast.settingsManage);

    const form = useForm<RequestForecastSettingDTO>({
        resolver: zodResolver(RequestForecastSettingSchema),
        defaultValues: {
            forecast_method: "MODEL",
            sales_history_months: 3,
            safety_window_months: 4,
            use_lead_time: false,
        },
    });

    useEffect(() => {
        if (setting) {
            form.reset({
                sales_history_months: setting.sales_history_months,
                safety_window_months: setting.safety_window_months,
                use_lead_time: setting.use_lead_time,
                forecast_method: "MODEL",
            });
        }
    }, [setting, form]);

    if (isLoading) {
        return (
            <PanelLoading
                icon={Settings}
                title="Global & Engine"
                description="Memuat pengaturan..."
            />
        );
    }

    if (isError || !setting) {
        return (
            <PanelError
                icon={Settings}
                title="Global & Engine"
                description="Konfigurasi metode forecast dan jendela waktu."
                message="Pengaturan global gagal dimuat."
            />
        );
    }

    const onSubmit = (values: RequestForecastSettingDTO) => {
        updateSettings.mutate(values);
    };

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="flex flex-row items-center gap-3 p-6">
                <div className="p-2.5 bg-primary/10 rounded-md">
                    <Settings className="size-5 text-primary" />
                </div>
                <div>
                    <div className="text-base font-bold text-foreground">Global & Engine</div>
                    <p className="text-[11px] text-muted-foreground">
                        Konfigurasi metode forecast dan jendela waktu.
                    </p>
                </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-5 border-t border-border p-6">
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="contents">
                    {/* Engine Selection */}
                    <section className="rounded-md border border-border bg-card p-4">
                        <div className="mb-3 flex flex-col gap-0.5">
                            <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                                Engine Forecast
                            </span>
                            <p className="text-[11px] text-muted-foreground">
                                Pilih metode perhitungan utama untuk forecast.
                            </p>
                        </div>
                        <div className="flex flex-col gap-3 sm:flex-row">
                            <Button
                                type="button"
                                disabled
                                aria-pressed="true"
                                className="h-auto w-full justify-start gap-2 border border-primary/30 bg-primary/10 px-4 py-2.5 text-primary sm:w-auto"
                            >
                                <div className="size-2 rounded-full bg-primary" />
                                <span className="text-sm font-bold text-primary">MODEL</span>
                            </Button>
                            <Button
                                type="button"
                                disabled
                                variant="outline"
                                aria-pressed="false"
                                className="h-auto w-full justify-start gap-2 bg-muted px-4 py-2.5 sm:w-auto"
                            >
                                <div className="size-2 rounded-full bg-muted-foreground" />
                                <span className="text-sm text-muted-foreground">PERCENTAGE</span>
                            </Button>
                        </div>
                        <p className="mt-3 text-[10px] italic text-muted-foreground">
                            Engine PERCENTAGE sedang dalam pengembangan dan akan tersedia di rilis mendatang.
                        </p>

                        {form.watch("forecast_method") === "MODEL" && (
                            <div className="mt-4 border-t border-border pt-4">
                                <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                                    Model Forecast
                                </span>
                                <ul className="mt-3 flex flex-col gap-2">
                                    {FORECAST_MODEL_OPTIONS.map((model) => (
                                        <li
                                            key={model.value}
                                            className="rounded-md border border-border bg-muted/40 p-3"
                                        >
                                            <div className="text-sm font-bold text-foreground">
                                                {model.label}
                                            </div>
                                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                                                {model.description}
                                            </p>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </section>

                    {/* Windows */}
                    <section className="rounded-md border border-border bg-card p-4">
                        <div className="mb-3">
                            <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                                Jendela Waktu
                            </span>
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <SelectForm
                                control={form.control}
                                name="sales_history_months"
                                label="Riwayat Penjualan (bulan)"
                                options={MONTH_OPTIONS}
                                placeholder="Pilih jumlah bulan"
                                disabled={!canWrite}
                                error={form.formState.errors.sales_history_months}
                            />
                            <SelectForm
                                control={form.control}
                                name="safety_window_months"
                                label="Window Safety Stock (bulan)"
                                options={MONTH_OPTIONS}
                                placeholder="Pilih jumlah bulan"
                                disabled={!canWrite}
                                error={form.formState.errors.safety_window_months}
                            />
                        </div>
                    </section>

                    {/* Lead Time Toggle */}
                    <section className="flex items-center gap-3 rounded-md border border-border bg-muted p-4">
                        <CheckboxForm
                            control={form.control}
                            name="use_lead_time"
                            label="Gunakan lead time dalam formula safety stock"
                            disabled={!canWrite}
                        />
                    </section>

                    {/* Save Action */}
                    <Can perm={PERMISSIONS.forecast.settingsManage}>
                        <div className="flex justify-end border-t border-border pt-4">
                            <Button
                                type="submit"
                                disabled={updateSettings.isPending}
                                className="bg-success text-success-foreground hover:bg-success/90"
                            >
                                {updateSettings.isPending ? "Menyimpan..." : "Simpan Pengaturan"}
                            </Button>
                        </div>
                    </Can>
                </Form>
            </CardContent>
        </Card>
    );
}
