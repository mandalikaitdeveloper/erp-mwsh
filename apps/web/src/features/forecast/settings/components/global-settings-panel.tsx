import { useState } from "react";
import { Settings } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useGlobalSettings, useFormSettingsGlobal } from "@/features/forecast/settings/use.settings";
import type { RequestForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";

export function GlobalSettingsPanel() {
    const { data: setting, isLoading, isError } = useGlobalSettings();
    const updateSettings = useFormSettingsGlobal();

    const [useLeadTime, setUseLeadTime] = useState(false);
    const [salesHistoryMonths, setSalesHistoryMonths] = useState(3);
    const [safetyWindowMonths, setSafetyWindowMonths] = useState(4);
    const [initialized, setInitialized] = useState(false);

    if (!initialized && setting) {
        setUseLeadTime(setting.use_lead_time);
        setSalesHistoryMonths(setting.sales_history_months);
        setSafetyWindowMonths(setting.safety_window_months);
        setInitialized(true);
    }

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

    const handleSave = () => {
        const body: RequestForecastSettingDTO = {
            forecast_method: "MODEL",
            use_lead_time: useLeadTime,
            sales_history_months: salesHistoryMonths,
            safety_window_months: safetyWindowMonths,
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
                    <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                    Engine Forecast
                    </Label>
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
                    <div className="space-y-2">
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                            Riwayat Penjualan (bulan)
                        </Label>
                        <Input
                            type="number"
                            min={1}
                            max={12}
                            value={salesHistoryMonths}
                            onChange={(e) => setSalesHistoryMonths(Number(e.target.value))}
                            className="h-9"
                        />
                    </div>
                    <div className="space-y-2">
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                            Window Safety Stock (bulan)
                        </Label>
                        <Input
                            type="number"
                            min={1}
                            max={12}
                            value={safetyWindowMonths}
                            onChange={(e) => setSafetyWindowMonths(Number(e.target.value))}
                            className="h-9"
                        />
                    </div>
                </div>

                {/* Lead Time Toggle */}
                <div className="flex items-center gap-3 rounded-md bg-muted p-4">
                    <Switch
                        id="use_lead_time"
                        checked={useLeadTime}
                        onCheckedChange={setUseLeadTime}
                        disabled={updateSettings.isPending}
                    />
                    <Label htmlFor="use_lead_time" className="font-medium text-foreground">
                        Gunakan lead time dalam formula safety stock
                    </Label>
                </div>

                {/* Save Action */}
                <Can perm={PERMISSIONS.forecast.settingsManage}>
                    <div className="flex justify-end border-t border-border pt-4">
                        <Button
                            type="button"
                            onClick={handleSave}
                            disabled={updateSettings.isPending}
                            className="bg-success text-success-foreground hover:bg-success/90"
                        >
                            {updateSettings.isPending ? "Menyimpan..." : "Simpan Pengaturan"}
                        </Button>
                    </div>
                </Can>
            </CardContent>
        </Card>
    );
}