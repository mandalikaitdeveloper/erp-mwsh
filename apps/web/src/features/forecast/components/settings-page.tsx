import { Settings } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useForecastSetting, useFormForecastSettings } from "../use.forecast";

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
                        <div className="text-base font-bold text-slate-800">Lead Time Factor</div>
                        <p className="text-[11px] text-slate-500">
                            Jika ON, safety stock dikali sqrt(lead_time / 30) per FG.
                        </p>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <Can perm={PERMISSIONS.forecast.settingsManage}>
                        <div className="flex items-center gap-3 rounded-md bg-slate-50 p-4">
                            <Switch
                                id="use_lead_time"
                                checked={setting.use_lead_time}
                                onCheckedChange={(checked) => updateSetting.mutate({ use_lead_time: checked })}
                                disabled={updateSetting.isPending}
                            />
                            <Label htmlFor="use_lead_time" className="font-medium text-slate-800">
                                Gunakan lead_time dalam formula safety stock
                            </Label>
                        </div>
                    </Can>
                    <p className="text-[11px] text-slate-400 mt-2">
                        Formula: z_value x MAE x {`sqrt(lead_time / 30)`} (jika ON) atau z_value x MAE x 1 (jika OFF).
                    </p>
                </CardContent>
            </Card>
        </div>
    );
}
