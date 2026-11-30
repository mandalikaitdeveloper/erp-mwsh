import { Cpu, TrendingUp } from "lucide-react";
import type { UseFormReturn } from "react-hook-form";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import type { RequestForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";
import {
  FORECAST_PERCENTAGE_YEAR_MAX,
  FORECAST_PERCENTAGE_YEAR_MIN,
} from "@erp/shared/forecast/settings/percentage.schema";

export type ForecastMethodUI = "MODEL" | "PERCENTAGE";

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

const FORECAST_MODEL_OPTIONS = [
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

interface EngineSettingsSectionProps {
  form: UseFormReturn<RequestForecastSettingDTO>;
  methodUI: ForecastMethodUI;
  canWrite: boolean;
  growthYear: number;
  growthValues: Record<number, string>;
  growthDirty: boolean;
  growthReady: boolean;
  isSavingGrowth: boolean;
  fgForecastActive: boolean | undefined;
  derivedMetric: "MAE" | "MAPE";
  autoMapeThreshold: unknown;
  autoSwitchMargin: unknown;
  onMethodChange: (method: ForecastMethodUI) => void;
  onGrowthYearChange: (year: number) => void;
  onGrowthChange: (month: number, value: string) => void;
  onSaveGrowth: () => void;
}

export function EngineSettingsSection({
  form,
  methodUI,
  canWrite,
  growthYear,
  growthValues,
  growthDirty,
  growthReady,
  isSavingGrowth,
  fgForecastActive,
  derivedMetric,
  autoMapeThreshold,
  autoSwitchMargin,
  onMethodChange,
  onGrowthYearChange,
  onGrowthChange,
  onSaveGrowth,
}: EngineSettingsSectionProps) {
  return (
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
        {(["MODEL", "PERCENTAGE"] as const).map((method) => {
          const Icon = method === "MODEL" ? Cpu : TrendingUp;
          return (
            <Button
              key={method}
              type="button"
              onClick={() => onMethodChange(method)}
              aria-pressed={methodUI === method}
              disabled={!canWrite || (method === "PERCENTAGE" && !fgForecastActive)}
              className={cn(
                "h-auto w-full justify-start gap-2 border px-4 py-2.5 sm:w-auto",
                methodUI === method
                  ? "border-primary/30 bg-primary/10 text-primary hover:bg-primary/15"
                  : "border-transparent bg-transparent text-muted-foreground hover:border-primary/20 hover:bg-primary/10 hover:text-primary",
              )}
            >
              <Icon
                className={cn(
                  "size-4 transition-all duration-300",
                  methodUI === method
                    ? "text-primary animate-pulse"
                    : "text-muted-foreground",
                )}
              />
              <span className="text-sm font-bold">{method}</span>
            </Button>
          );
        })}
      </div>

      {!fgForecastActive && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Aktifkan FG Forecast untuk memilih Percentage.
        </p>
      )}
      {form.formState.errors.forecast_method?.message && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {form.formState.errors.forecast_method.message}
        </p>
      )}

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
                disabled={isSavingGrowth || growthYear <= FORECAST_PERCENTAGE_YEAR_MIN}
                onClick={() =>
                  onGrowthYearChange(
                    Math.max(FORECAST_PERCENTAGE_YEAR_MIN, growthYear - 1),
                  )
                }
                className="h-6 w-6 p-0 text-xs"
              >
                ‹
              </Button>
              <span className="min-w-10 text-center text-sm font-bold tabular-nums text-foreground">
                {growthYear}
              </span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                aria-label="Tahun berikutnya"
                disabled={isSavingGrowth || growthYear >= FORECAST_PERCENTAGE_YEAR_MAX}
                onClick={() =>
                  onGrowthYearChange(
                    Math.min(FORECAST_PERCENTAGE_YEAR_MAX, growthYear + 1),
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
              const value = growthValues[month] ?? "";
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
                      value === "" && "border-warning/25 bg-warning/10",
                    )}
                  >
                    <InputGroupInput
                      id={`growth-inline-${month}`}
                      type="number"
                      min={-100}
                      max={999.99}
                      step={0.01}
                      value={value}
                      onChange={(event) =>
                        onGrowthChange(month, event.target.value)
                      }
                      placeholder="-"
                      disabled={!canWrite || !growthReady || isSavingGrowth}
                      className="h-7 text-xs tabular-nums"
                    />
                    <InputGroupAddon align="inline-end">%</InputGroupAddon>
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
                disabled={!growthDirty || !growthReady || isSavingGrowth}
                onClick={onSaveGrowth}
                className="h-7 bg-success text-xs text-success-foreground hover:bg-success/90"
              >
                {isSavingGrowth ? "Menyimpan..." : "Simpan Growth"}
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
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">
                      Metrik aktif: {derivedMetric}
                    </p>
                    {!fgForecastActive && (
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
                            value={
                              typeof autoMapeThreshold === "number"
                                ? autoMapeThreshold
                                : ""
                            }
                            onChange={(event) => {
                              const raw = event.target.value;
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
                          Forecast RM Auto: model periode lalu langsung diganti
                          bila MAPE-nya di atas ambang. Kosongkan untuk
                          mematikan.
                        </p>
                      </div>
                    )}
                    {!fgForecastActive && (
                      <div className="max-w-48">
                        <label
                          htmlFor="auto-switch-margin"
                          className="block text-[10px] font-extrabold uppercase text-muted-foreground"
                        >
                          Margin Ganti Model (poin %)
                        </label>
                        <InputGroup className="mt-1">
                          <InputGroupInput
                            id="auto-switch-margin"
                            type="number"
                            min={0}
                            max={100}
                            step={0.01}
                            value={
                              typeof autoSwitchMargin === "number"
                                ? autoSwitchMargin
                                : ""
                            }
                            onChange={(event) => {
                              const raw = event.target.value;
                              form.setValue(
                                "auto_switch_margin",
                                raw === "" ? undefined : Number(raw),
                                { shouldDirty: true, shouldValidate: true },
                              );
                            }}
                            aria-invalid={
                              form.formState.errors.auto_switch_margin
                                ? true
                                : undefined
                            }
                            disabled={!canWrite}
                            className="h-7 text-xs tabular-nums"
                          />
                          <InputGroupAddon align="inline-end">
                            %
                          </InputGroupAddon>
                        </InputGroup>
                        {form.formState.errors.auto_switch_margin && (
                          <p role="alert" className="mt-1 text-xs text-destructive">
                            Margin harus 0 sampai 100, maksimal 2 desimal.
                          </p>
                        )}
                        <p className="mt-1 text-[10px] text-muted-foreground">
                          Forecast RM Auto: model periode lalu tetap dipakai,
                          kecuali model terbaik lebih akurat lebih dari margin
                          ini. Isi 0 untuk mematikan.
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
  );
}
