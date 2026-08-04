import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { Settings } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useGlobalSettings, useFormSettingsGlobal } from "@/features/forecast/settings/use.settings";
import type { RequestForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";

interface GlobalSettingsFormValues {
    sales_history_months: number;
    safety_window_months: number;
    use_lead_time: boolean;
}

export function GlobalSettingsPanel() {
    const { data: setting, isLoading, isError } = useGlobalSettings();
    const updateSettings = useFormSettingsGlobal();

    const form = useForm<GlobalSettingsFormValues>({
        defaultValues: {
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
            });
        }
    }, [setting, form]);

    if (isLoading) {
        return (
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-row items-center gap-3 p-6">
                    <div className="p-2.5 bg-primary/10 rounded-md">
                        <Settings className="size-5 text-primary" />
                    </div>
                    <div>
                        <div className="text-base font-bold text-foreground">Global & Engine</div>
                        <p className="text-[11px] text-muted-foreground">Memuat pengaturan...</p>
                    </div>
                </CardHeader>
            </Card>
        );
    }

    if (isError || !setting) {
        return (
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-6">
                    <p className="text-sm text-destructive">Pengaturan global gagal dimuat.</p>
                </CardContent>
            </Card>
        );
    }

    const onSubmit = (values: GlobalSettingsFormValues) => {
        const body: RequestForecastSettingDTO = {
            forecast_method: "MODEL",
            use_lead_time: values.use_lead_time,
            sales_history_months: values.sales_history_months,
            safety_window_months: values.safety_window_months,
        };
        updateSettings.mutate(body);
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
            <CardContent className="space-y-6 border-t border-border p-6">
                {/* Engine Selection */}
                <div className="space-y-3">
                    <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                        Engine Forecast
                    </span>
                    <div className="flex gap-4">
                        <div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-4 py-2.5">
                            <div className="size-2 rounded-full bg-primary" />
                            <span className="text-sm font-bold text-primary">MODEL</span>
                        </div>
                        <div className="flex items-center gap-2 rounded-md border border-border bg-muted/50 px-4 py-2.5 opacity-60">
                            <div className="size-2 rounded-full bg-muted-foreground" />
                            <span className="text-sm text-muted-foreground">PERCENTAGE</span>
                        </div>
                    </div>
                    <p className="text-[10px] text-muted-foreground italic">
                        Engine PERCENTAGE sedang dalam pengembangan dan akan tersedia di rilis mendatang.
                    </p>
                </div>

                {/* Windows */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <InputForm
                        control={form.control}
                        name="sales_history_months"
                        label="Riwayat Penjualan (bulan)"
                        type="number"
                        min={1}
                        max={12}
                    />
                    <InputForm
                        control={form.control}
                        name="safety_window_months"
                        label="Window Safety Stock (bulan)"
                        type="number"
                        min={1}
                        max={12}
                    />
                </div>

                {/* Lead Time Toggle */}
                <div className="flex items-center gap-3 rounded-md bg-muted p-4">
                    <CheckboxForm
                        control={form.control}
                        name="use_lead_time"
                        label="Gunakan lead time dalam formula safety stock"
                    />
                </div>

                {/* Save Action */}
                <Can perm={PERMISSIONS.forecast.settingsManage}>
                    <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex justify-end border-t border-border pt-4">
                        <Button
                            type="submit"
                            disabled={updateSettings.isPending}
                            className="bg-success text-success-foreground hover:bg-success/90"
                        >
                            {updateSettings.isPending ? "Menyimpan..." : "Simpan Pengaturan"}
                        </Button>
                    </Form>
                </Can>
            </CardContent>
        </Card>
    );
}
