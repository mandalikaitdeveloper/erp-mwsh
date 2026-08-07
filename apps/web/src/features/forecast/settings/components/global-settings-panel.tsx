import { useEffect, useState, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Settings, Cpu, TrendingUp } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { SelectForm, type Option } from "@/components/ui/form/select";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/features/auth/use.permissions";
import {
  useGlobalSettings,
  useFormSettingsGlobal,
  usePercentages,
  useFormSettingsPercentages,
} from "@/features/forecast/settings/use.settings";
import { PanelError, PanelLoading } from "./panel-state";
import {
  RequestForecastSettingSchema,
  type RequestForecastSettingDTO,
} from "@erp/shared/forecast/settings/settings.schema";
import {
  FORECAST_PERCENTAGE_YEAR_MAX,
  FORECAST_PERCENTAGE_YEAR_MIN,
  type ResponseForecastPercentageDTO,
} from "@erp/shared/forecast/settings/percentage.schema";

type ForecastMethodUI = "MODEL" | "PERCENTAGE";

// PERCENTAGE engine temporarily disabled while the growth-rate data source
// is being finalized. Re-enable by flipping this to false.
const PERCENTAGE_ENGINE_DISABLED = true;

const MONTH_OPTIONS: Option[] = Array.from({ length: 12 }, (_, i) => {
  const month = i + 1;
  return { value: month, label: String(month) };
});

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

const FORECAST_MODEL_OPTIONS: Array<{
  value: string;
  label: string;
  description: string;
}> = [
  {
    value: "SIMPLE_MOVING_AVERAGE",
    label: "Simple Moving Average (SMA)",
    description:
      "Rata-rata aritmatika dari N periode terakhir. Setiap periode memiliki bobot yang sama. Cocok untuk permintaan stabil tanpa tren atau musim — mulus tapi lambat merespons perubahan.",
  },
  {
    value: "WEIGHTED_MOVING_AVERAGE",
    label: "Weighted Moving Average (WMA)",
    description:
      "Variasi SMA dengan bobot menurun secara linier — data terbaru mendapat bobot lebih besar. Lebih responsif terhadap perubahan terkini dibanding SMA murni.",
  },
  {
    value: "EXPONENTIAL_SMOOTHING",
    label: "Exponential Smoothing (SES)",
    description:
      "Menghaluskan data dengan bobot yang meluruh secara eksponensial ke masa lalu. Parameter α (alpha) mengontrol seberapa cepat bobot meluruh — α tinggi = lebih responsif, α rendah = lebih halus.",
  },
  {
    value: "HOLT_WINTERS",
    label: "Holt-Winters (Triple ES)",
    description:
      "Ekspansi dari exponential smoothing yang menangani tiga komponen sekaligus: level, tren (β/beta), dan musim (γ/gamma). Model multiplikatif atau aditif. Ideal untuk data dengan pola musiman jelas seperti penjualan parfum musim liburan.",
  },
  {
    value: "LINEAR_REGRESSION",
    label: "Linear Regression",
    description:
      "Membangun garis lurus y = a + bx dari data historis menggunakan metode kuadrat terkecil (OLS). Asumsi hubungan linier antara waktu dan permintaan — sederhana tapi tidak menangkap musim.",
  },
  {
    value: "ETS",
    label: "ETS (Error-Trend-Seasonality)",
    description:
      "Framework model state-space yang secara otomatis memilih kombinasi Error (A/M), Trend (N/A/Ad), dan Seasonality (N/A/M). Lebih fleksibel dari Holt-Winters karena mencakup 30 variasi model dan memilih yang terbaik via AIC.",
  },
  {
    value: "THETA",
    label: "Theta Method",
    description:
      "Mengalikan data dengan koefisien theta (theta < 1) untuk mengekstrak garis tren jangka panjang yang lebih datar (flattened trend). Komponen musim dipisahkan dengan seasonal decomposition. Sering unggul di kompetisi forecasting M3.",
  },
  {
    value: "AUTO",
    label: "Auto",
    description:
      "Sistem menjalankan seluruh model di atas secara paralel, membandingkan metrik akurasi (RMSE, MAE, MAPE) pada data validasi, dan memilih model dengan error terendah untuk setiap FG secara otomatis.",
  },
];

export function GlobalSettingsPanel({ onEngineChange }: { onEngineChange?: (method: ForecastMethodUI) => void }) {
  const { data: setting, isLoading, isError } = useGlobalSettings();
  const updateSettings = useFormSettingsGlobal();
  const { has } = usePermissions();
  const canWrite = has(PERMISSIONS.forecast.settingsManage);

  const [methodUI, setMethodUI] = useState<ForecastMethodUI>("MODEL");

  // Growth Bulanan state (for PERCENTAGE inline summary)
  const [growthYear, setGrowthYear] = useState(() => new Date().getFullYear());
  const { data: percentages } = usePercentages({ year: growthYear });
  const updatePercentages = useFormSettingsPercentages();
  const [growthValues, setGrowthValues] = useState<Record<number, string>>({});
  const [growthDirty, setGrowthDirty] = useState(false);

  useEffect(() => {
    if (percentages) {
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
    }
  }, [percentages]);

  const handleGrowthChange = useCallback((month: number, value: string) => {
    setGrowthValues((prev) => ({ ...prev, [month]: value }));
    setGrowthDirty(true);
  }, []);

  const handleSaveGrowth = useCallback(() => {
    const changes: { month: number; value: number | null }[] = [];
    for (let m = 1; m <= 12; m++) {
      const raw = growthValues[m];
      if (raw === undefined || raw === "") continue;
      const num = Number(raw);
      if (!Number.isNaN(num)) changes.push({ month: m, value: num });
    }
    if (changes.length > 0) {
      updatePercentages.mutate(
        { year: growthYear, values: changes },
        { onSuccess: () => setGrowthDirty(false) },
      );
    }
  }, [growthValues, growthYear, updatePercentages]);

  const form = useForm<RequestForecastSettingDTO>({
    resolver: zodResolver(RequestForecastSettingSchema),
    defaultValues: {
      forecast_method: "MODEL",
      sales_history_months: 3,
      safety_window_months: 4,
      use_lead_time: false,
      fg_forecast_active: true,
      auto_selection_metric: "MAE",
      auto_mape_threshold: null,
    },
  });

  useEffect(() => {
    if (setting) {
      form.reset({
        sales_history_months: setting.sales_history_months,
        safety_window_months: setting.safety_window_months,
        use_lead_time: setting.use_lead_time,
        forecast_method: setting.forecast_method,
        fg_forecast_active: setting.fg_forecast_active,
        auto_selection_metric: setting.auto_selection_metric,
        auto_mape_threshold: setting.auto_mape_threshold,
      });
      setMethodUI(setting.forecast_method);
      onEngineChange?.(setting.forecast_method);
    }
  }, [setting, form, onEngineChange]);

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
          {/* FG Forecast Active Toggle */}
          <section className="flex flex-col gap-3 rounded-md border border-border bg-muted p-4">
            <CheckboxForm
              control={form.control}
              name="fg_forecast_active"
              label="FG Forecast Aktif"
              disabled={!canWrite}
            />
            <p className="ml-7 text-[11px] text-muted-foreground">
              Non-aktifkan untuk menghentikan proses forecast FG. Pengaturan
              ini belum menghentikan proses apa pun — disimpan untuk
              pemakaian mendatang.
            </p>
          </section>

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
                onClick={() => {
                  setMethodUI("MODEL");
                  form.setValue("forecast_method", "MODEL", { shouldDirty: true });
                  onEngineChange?.("MODEL");
                }}
                aria-pressed={methodUI === "MODEL"}
                disabled={!canWrite}
                className={cn(
                  "h-auto w-full justify-start gap-2 border px-4 py-2.5 sm:w-auto",
                  methodUI === "MODEL"
                    ? "border-primary/30 bg-primary/10 text-primary hover:bg-primary/15"
                    : "border-transparent bg-transparent text-muted-foreground hover:border-primary/20 hover:bg-primary/10 hover:text-primary",
                )}
              >
                <Cpu
                  className={cn(
                    "size-4 transition-all duration-300",
                    methodUI === "MODEL"
                      ? "text-primary animate-pulse"
                      : "text-muted-foreground",
                  )}
                />
                <span className="text-sm font-bold">MODEL</span>
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setMethodUI("PERCENTAGE");
                  form.setValue("forecast_method", "PERCENTAGE", { shouldDirty: true });
                  onEngineChange?.("PERCENTAGE");
                }}
                aria-pressed={methodUI === "PERCENTAGE"}
                disabled={!canWrite || PERCENTAGE_ENGINE_DISABLED}
                className={cn(
                  "h-auto w-full justify-start gap-2 border px-4 py-2.5 sm:w-auto",
                  methodUI === "PERCENTAGE"
                    ? "border-primary/30 bg-primary/10 text-primary hover:bg-primary/15"
                    : "border-transparent bg-transparent text-muted-foreground hover:border-primary/20 hover:bg-primary/10 hover:text-primary",
                )}
              >
                <TrendingUp
                  className={cn(
                    "size-4 transition-all duration-300",
                    methodUI === "PERCENTAGE"
                      ? "text-primary animate-pulse"
                      : "text-muted-foreground",
                  )}
                />
                <span className="text-sm font-bold">PERCENTAGE</span>
              </Button>
            </div>
            {methodUI === "PERCENTAGE" && (
              <div className="mt-4 border-t border-border pt-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                    Growth Bulanan
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      aria-label="Tahun sebelumnya"
                      disabled={growthYear <= FORECAST_PERCENTAGE_YEAR_MIN}
                      onClick={() =>
                        setGrowthYear((y) =>
                          Math.max(FORECAST_PERCENTAGE_YEAR_MIN, y - 1),
                        )
                      }
                      className="h-6 w-6 p-0 text-xs"
                    >
                      ‹
                    </Button>
                    <span className="text-sm font-bold tabular-nums text-foreground min-w-10 text-center">
                      {growthYear}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      aria-label="Tahun berikutnya"
                      disabled={growthYear >= FORECAST_PERCENTAGE_YEAR_MAX}
                      onClick={() =>
                        setGrowthYear((y) =>
                          Math.min(FORECAST_PERCENTAGE_YEAR_MAX, y + 1),
                        )
                      }
                      className="h-6 w-6 p-0 text-xs"
                    >
                      ›
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
                  {MONTH_LABELS.map((label, idx) => {
                    const month = idx + 1;
                    const val = growthValues[month] ?? "";
                    return (
                      <div key={month} className="space-y-1">
                        <label
                          htmlFor={`growth-inline-${month}`}
                          className="block text-[10px] font-extrabold uppercase text-muted-foreground"
                        >
                          {label}
                        </label>
                        <InputGroup
                          className={cn(
                            val === "" && "border-warning/25 bg-warning/10",
                          )}
                        >
                          <InputGroupInput
                            id={`growth-inline-${month}`}
                            type="number"
                            min={-100}
                            max={999.99}
                            step={0.01}
                            value={val}
                            onChange={(e) =>
                              handleGrowthChange(month, e.target.value)
                            }
                            placeholder="-"
                            disabled={!canWrite}
                            className="h-7 text-xs tabular-nums"
                          />
                          <InputGroupAddon align="inline-end">
                            %
                          </InputGroupAddon>
                        </InputGroup>
                      </div>
                    );
                  })}
                </div>

                <Can perm={PERMISSIONS.forecast.settingsManage}>
                  <div className="mt-3 flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      disabled={!growthDirty || updatePercentages.isPending}
                      onClick={handleSaveGrowth}
                      className="bg-success text-success-foreground hover:bg-success/90 h-7 text-xs"
                    >
                      {updatePercentages.isPending
                        ? "Menyimpan..."
                        : "Simpan Growth"}
                    </Button>
                  </div>
                </Can>
              </div>
            )}

            {methodUI === "MODEL" && (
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
                      {model.value === "AUTO" && (
                        <div className="mt-3 flex flex-col gap-3">
                          <div>
                            <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                              Metrik Pemilihan Model
                            </span>
                            <div className="mt-1 flex gap-2">
                              {(["MAE", "MAPE"] as const).map((metric) => (
                                <Button
                                  key={metric}
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  onClick={() => {
                                    form.setValue("auto_selection_metric", metric, {
                                      shouldDirty: true,
                                    });
                                    if (metric !== "MAPE") {
                                      form.setValue("auto_mape_threshold", null, {
                                        shouldDirty: true,
                                      });
                                    }
                                  }}
                                  aria-pressed={form.watch("auto_selection_metric") === metric}
                                  disabled={!canWrite}
                                  className={cn(
                                    "h-7 text-xs",
                                    form.watch("auto_selection_metric") === metric
                                      ? "border-primary/30 bg-primary/10 text-primary"
                                      : "text-muted-foreground",
                                  )}
                                >
                                  {metric}
                                </Button>
                              ))}
                            </div>
                          </div>
                          {form.watch("auto_selection_metric") === "MAPE" && (
                          <div className="max-w-48">
                            <label
                              htmlFor="auto-mape-threshold"
                              className="block text-[10px] font-extrabold uppercase text-muted-foreground"
                            >
                              Batas Ambang MAPE (%)
                            </label>
                            <InputGroup className="mt-1">
                              <InputGroupInput
                                id="auto-mape-threshold"
                                type="number"
                                min={0}
                                max={999.99}
                                step={0.01}
                                value={(() => {
                                  const v = form.watch("auto_mape_threshold");
                                  return typeof v === "number" ? v : "";
                                })()}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  form.setValue(
                                    "auto_mape_threshold",
                                    raw === "" ? null : Number(raw),
                                    { shouldDirty: true },
                                  );
                                }}
                                placeholder="Tanpa batas"
                                disabled={!canWrite}
                                className="h-7 text-xs tabular-nums"
                              />
                              <InputGroupAddon align="inline-end">
                                %
                              </InputGroupAddon>
                            </InputGroup>
                            <p className="mt-1 text-[10px] text-muted-foreground">
                              Berlaku saat Metrik Pemilihan Model = MAPE.
                            </p>
                          </div>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="grid grid-cols-2 gap-5">
            {/* Windows */}
            <div className="rounded-md border border-border bg-card p-4">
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
            </div>

            {/* Lead Time Toggle */}
            <div className="flex flex-col gap-3 rounded-md border border-border bg-muted p-4">
              <CheckboxForm
                control={form.control}
                name="use_lead_time"
                label="Gunakan lead time dalam formula safety stock"
                disabled={!canWrite}
              />
              <div className="ml-7 text-[11px] text-muted-foreground">
                {form.watch("use_lead_time") ? (
                  <div className="flex flex-col gap-2">
                    <div className="rounded border border-info/25 bg-info/5 px-3 py-2 font-mono text-xs text-info">
                      <span className="font-bold">SS = Z × σ × √LT</span>
                      <span className="ml-2 text-muted-foreground">
                        (dengan lead time)
                      </span>
                    </div>
                    <p>
                      Safety stock memperhitungkan variabilitas permintaan
                      selama lead time. Semakin panjang lead time supplier,
                      semakin besar buffer yang dibutuhkan.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    <div className="rounded border border-border bg-card px-3 py-2 font-mono text-xs text-muted-foreground">
                      <span className="font-bold">SS = Z × σ × √1</span>
                      <span className="ml-2">
                        (tanpa lead time, LT = 1 periode)
                      </span>
                    </div>
                    <p>
                      Safety stock hanya berdasarkan standar deviasi permintaan
                      per periode tanpa memperhitungkan durasi lead time. Cocok
                      bila lead time supplier konsisten pendek atau tidak
                      diketahui.
                    </p>
                  </div>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground italic">
                Berlaku juga untuk Forecast RM — satu pengaturan global untuk kedua modul.
              </p>
            </div>
          </section>

          {/* Save Action */}
          <Can perm={PERMISSIONS.forecast.settingsManage}>
            <div className="flex justify-end border-t border-border pt-4">
              <Button
                type="submit"
                disabled={updateSettings.isPending}
                className="bg-success text-success-foreground hover:bg-success/90"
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
