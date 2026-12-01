import { useEffect, useRef, useState, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Settings } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Form } from "@/components/ui/form/main";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { handleApiFormError } from "@/lib/utils/error";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { usePermissions } from "@/features/auth/use.permissions";
import {
  useGlobalSettings,
  useFormSettingsGlobal,
  usePercentages,
  useFormSettingsPercentages,
} from "@/features/forecast/settings/use.settings";
import { PanelError, PanelLoading } from "./panel-state";
import {
  EngineSettingsSection,
  type ForecastMethodUI,
} from "./engine-settings-section";
import { OperationalSettingsSection } from "./operational-settings-section";
import {
  FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
  RequestForecastSettingSchema,
  type RequestForecastSettingDTO,
  type ResponseForecastSettingDTO,
} from "@erp/shared/forecast/settings/settings.schema";
import type { ResponseForecastPercentageDTO } from "@erp/shared/forecast/settings/percentage.schema";

function settingValues(setting: ResponseForecastSettingDTO): RequestForecastSettingDTO {
  return {
    sales_history_months: setting.sales_history_months,
    safety_window_months: setting.safety_window_months,
    use_lead_time: setting.use_lead_time,
    forecast_method: setting.forecast_method,
    fg_forecast_active: setting.fg_forecast_active,
    outlet_service_level: setting.outlet_service_level,
    warehouse_safety_stock_percentage: setting.warehouse_safety_stock_percentage,
    auto_selection_metric: setting.auto_selection_metric,
    auto_mape_threshold: setting.auto_mape_threshold,
    // A response without the margin reads as the default; the form always sends it (BR8).
    auto_switch_margin:
      setting.auto_switch_margin ?? FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
  };
}

export function GlobalSettingsPanel({
  onEngineChange,
}: {
  onEngineChange?: (method: ForecastMethodUI) => void;
}) {
  const { data: setting, isLoading, isError } = useGlobalSettings();
  const updateSettings = useFormSettingsGlobal();
  const { has } = usePermissions();
  const canWrite = has(PERMISSIONS.forecast.settingsManage);
  const onEngineChangeRef = useRef(onEngineChange);

  const [methodUI, setMethodUI] = useState<ForecastMethodUI>("MODEL");

  // Growth Bulanan state (for PERCENTAGE inline summary)
  const [growthYear, setGrowthYear] = useState(() => new Date().getFullYear());
  const growthQuery = usePercentages({ year: growthYear });
  const percentages = growthQuery.data;
  const updatePercentages = useFormSettingsPercentages();
  const [growthValues, setGrowthValues] = useState<Record<number, string>>({});
  const [growthDirty, setGrowthDirty] = useState(false);
  const changedGrowthMonths = useRef(new Set<number>());
  const [loadedGrowthYear, setLoadedGrowthYear] = useState<number | null>(null);
  const growthReady = loadedGrowthYear === growthYear && !growthQuery.isPending && !growthQuery.isFetching && !growthQuery.isError;

  useEffect(() => {
    if (loadedGrowthYear === growthYear && growthDirty) return;
    if (percentages && !growthQuery.isPending && !growthQuery.isFetching && !growthQuery.isError) {
      const values: Record<number, string> = {};
      for (let m = 1; m <= 12; m++) {
        const slot = percentages.find(
          (p: ResponseForecastPercentageDTO) => p.month === m,
        );
        values[m] =
          slot?.value !== null && slot?.value !== undefined
            ? String(slot.value)
            : "";
      }
      setGrowthValues(values);
      setGrowthDirty(false);
      changedGrowthMonths.current.clear();
      setLoadedGrowthYear(growthYear);
    }
  }, [percentages, growthYear, loadedGrowthYear, growthDirty, growthQuery.isPending, growthQuery.isFetching, growthQuery.isError]);

  const handleGrowthYearChange = useCallback((year: number) => {
    setLoadedGrowthYear(null);
    setGrowthValues({});
    setGrowthDirty(false);
    changedGrowthMonths.current.clear();
    setGrowthYear(year);
  }, []);

  const handleGrowthChange = useCallback((month: number, value: string) => {
    changedGrowthMonths.current.add(month);
    setGrowthValues((prev) => ({ ...prev, [month]: value }));
    setGrowthDirty(true);
  }, []);

  const handleSaveGrowth = useCallback(() => {
    if (!growthReady || !canWrite || updatePercentages.isPending) return;
    const changes: { month: number; value: number | null }[] = [];
    for (let m = 1; m <= 12; m++) {
      if (!changedGrowthMonths.current.has(m)) continue;
      const raw = growthValues[m];
      if (raw === undefined) return;
      if (raw === "") {
        changes.push({ month: m, value: null });
        continue;
      }
      const num = Number(raw);
      if (!Number.isFinite(num)) return;
      changes.push({ month: m, value: num });
    }
    if (changes.length > 0) {
      updatePercentages.mutate(
        { year: growthYear, values: changes },
        { onSuccess: () => {
          changedGrowthMonths.current.clear();
          setGrowthDirty(false);
        } },
      );
    }
  }, [growthReady, canWrite, growthValues, growthYear, updatePercentages]);

  const form = useForm<RequestForecastSettingDTO>({
    resolver: zodResolver(RequestForecastSettingSchema),
    defaultValues: {
      forecast_method: "MODEL",
      sales_history_months: 3,
      safety_window_months: 4,
      use_lead_time: false,
      fg_forecast_active: true,
      outlet_service_level: 80,
      warehouse_safety_stock_percentage: 0,
      auto_selection_metric: "MAE",
      auto_mape_threshold: null,
      auto_switch_margin: FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
    },
  });
  const fgForecastActive = form.watch("fg_forecast_active");
  const derivedMetric = fgForecastActive ? "MAE" : "MAPE";
  const autoMapeThreshold = form.watch("auto_mape_threshold");

  useEffect(() => {
    onEngineChangeRef.current = onEngineChange;
  }, [onEngineChange]);

  useEffect(() => {
    form.setValue("auto_selection_metric", derivedMetric);
    if (fgForecastActive) form.setValue("auto_mape_threshold", null);
  }, [derivedMetric, fgForecastActive, form]);

  const baseline = useRef<string | null>(null);
  const observedServer = useRef<string | null>(null);
  const [serverChanged, setServerChanged] = useState(false);
  const isDirty = form.formState.isDirty;
  const loadSetting = useCallback((fresh: ResponseForecastSettingDTO) => {
    const values = settingValues(fresh);
    baseline.current = JSON.stringify(values);
    form.reset(values);
    setMethodUI(fresh.forecast_method);
    setServerChanged(false);
    onEngineChangeRef.current?.(fresh.forecast_method);
  }, [form]);

  useEffect(() => {
    if (!setting) return;
    const key = JSON.stringify(settingValues(setting));
    if (key === observedServer.current) {
      if (serverChanged && !isDirty) loadSetting(setting);
      return;
    }
    observedServer.current = key;
    if (baseline.current !== null && isDirty) {
      setServerChanged(key !== baseline.current);
      return;
    }
    loadSetting(setting);
  }, [setting, isDirty, serverChanged, loadSetting]);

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
    const submittedValues = JSON.stringify(form.getValues());
    updateSettings.mutate(
      {
        ...values,
        auto_selection_metric: values.fg_forecast_active ? "MAE" : "MAPE",
        auto_mape_threshold: values.fg_forecast_active
          ? null
          : values.auto_mape_threshold,
        // Always sent; a cleared field falls back to the stored margin (BR8, AC25).
        auto_switch_margin:
          values.auto_switch_margin ??
          setting.auto_switch_margin ??
          FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
      },
      {
        onSuccess: (saved) => {
          if (JSON.stringify(form.getValues()) === submittedValues) {
            loadSetting(saved);
            return;
          }
          const savedValues = settingValues(saved);
          baseline.current = JSON.stringify(savedValues);
          const laterDraft = form.getValues();
          form.reset(savedValues);
          form.reset(laterDraft, { keepDefaultValues: true });
          setServerChanged(false);
        },
        onError: (error) => handleApiFormError(error, form.setError),
      },
    );
  };

  const handleMethodChange = (method: ForecastMethodUI) => {
    if (!canWrite || (method === "PERCENTAGE" && !fgForecastActive)) return;
    setMethodUI(method);
    form.setValue("forecast_method", method, { shouldDirty: true, shouldValidate: true });
    onEngineChange?.(method);
  };

  return (
    <Card className="rounded-md border-border shadow-none">
      <CardHeader className="flex flex-row items-center gap-3 p-6">
        <div className="p-2.5 bg-primary/10 rounded-md">
          <Settings className="size-5 text-primary" />
        </div>
        <div>
          <div className="text-base font-bold text-foreground">
            Global & Engine
          </div>
          <p className="text-[11px] text-muted-foreground">
            Konfigurasi metode forecast dan jendela waktu.
          </p>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5 border-t border-border p-6">
        <Form
          methods={form}
          onSubmit={form.handleSubmit(onSubmit)}
          className="contents"
        >
          {updateSettings.menuRefreshFailed && (
            <Alert variant="warning">
              <AlertDescription>
                <p>Pengaturan tersimpan, tetapi menu belum diperbarui.</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void updateSettings.reloadMenu()}>
                  Muat Ulang
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {serverChanged && (
            <div role="alert" className="rounded-md border border-warning/25 bg-warning/10 p-3 text-xs text-foreground">
              <p>Pengaturan server berubah. Perubahan belum disimpan tetap dipertahankan. Simpan akan mengirim draft Anda.</p>
              <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => loadSetting(setting)}>
                Muat Ulang Pengaturan
              </Button>
            </div>
          )}

          {/* FG Forecast Active Toggle */}
          <section className="flex flex-col gap-3 rounded-md border border-border bg-muted p-4">
            <CheckboxForm
              control={form.control}
              name="fg_forecast_active"
              label="FG Forecast Aktif"
              disabled={!canWrite}
            />
            <p className="ml-7 text-[11px] text-muted-foreground">
              Percentage memerlukan FG Forecast aktif. Untuk menonaktifkannya,
              pilih MODEL terlebih dahulu. Pengaturan ini juga menentukan metrik
              otomatis: MAE saat aktif, MAPE saat tidak aktif.
            </p>
          </section>

          <EngineSettingsSection
            form={form}
            methodUI={methodUI}
            canWrite={canWrite}
            growthYear={growthYear}
            growthValues={growthValues}
            growthDirty={growthDirty}
            growthReady={growthReady}
            isSavingGrowth={updatePercentages.isPending}
            fgForecastActive={fgForecastActive}
            derivedMetric={derivedMetric}
            autoMapeThreshold={autoMapeThreshold}
            onMethodChange={handleMethodChange}
            onGrowthYearChange={handleGrowthYearChange}
            onGrowthChange={handleGrowthChange}
            onSaveGrowth={handleSaveGrowth}
          />

          <OperationalSettingsSection form={form} canWrite={canWrite} />

          {/* Save Action */}
          <Can perm={PERMISSIONS.forecast.settingsManage}>
            <div className="sticky -bottom-4 z-10 -mx-6 -mb-6 flex justify-end border-t border-border bg-card px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:-bottom-6">
              <Button
                type="submit"
                disabled={updateSettings.isPending}
                className="w-full bg-success text-success-foreground hover:bg-success/90 sm:w-auto"
              >
                {updateSettings.isPending
                  ? "Menyimpan..."
                  : "Simpan Pengaturan"}
              </Button>
            </div>
          </Can>
        </Form>
      </CardContent>
    </Card>
  );
}
