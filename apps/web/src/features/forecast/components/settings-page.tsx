import { useForecastSetting, useFormForecastSettings } from "../use.forecast";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

export function ForecastSettingsPage() {
    const { data: setting, isLoading } = useForecastSetting();
    const updateSetting = useFormForecastSettings();

    if (isLoading || !setting) return <p className="p-6 text-sm text-zinc-500">Memuat...</p>;

    return (
        <div className="flex flex-col gap-4 p-6">
            <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">Pengaturan Forecast</h1>
            <div className="flex items-center gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                <Switch
                    id="use_lead_time"
                    checked={setting.use_lead_time}
                    onCheckedChange={(checked) => updateSetting.mutate({ use_lead_time: checked })}
                    disabled={updateSetting.isPending}
                />
                <Label htmlFor="use_lead_time">
                    Masukkan lead_time ke formula safety stock (z_value × MAE × √(lead_time/30))
                </Label>
            </div>
        </div>
    );
}
