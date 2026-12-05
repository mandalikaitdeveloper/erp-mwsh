import type { UseFormReturn } from "react-hook-form";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import type { RequestForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";
import { PercentageSettingsCard } from "./percentage-settings-card";

interface OperationalSettingsSectionProps {
  form: UseFormReturn<RequestForecastSettingDTO>;
  canWrite: boolean;
}

export function OperationalSettingsSection({
  form,
  canWrite,
}: OperationalSettingsSectionProps) {
  const method = form.watch("forecast_method");
  const fgForecastActive = form.watch("fg_forecast_active");
  // A hidden input keeps its value in the form and in the PUT body (AC14).
  const isPercentage = method === "PERCENTAGE";
  const showSafetyWindow = isPercentage || !fgForecastActive;

  return (
    <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {showSafetyWindow && (
        <div className={isPercentage ? "lg:col-span-2" : undefined}>
          <PercentageSettingsCard
            form={form}
            canWrite={canWrite}
            variant={isPercentage ? "percentage" : "safety-window"}
          />
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-md border border-border bg-muted p-4">
        <CheckboxForm
          control={form.control}
          name="use_lead_time"
          label="Gunakan lead time dalam formula safety stock"
          disabled={!canWrite}
        />
        <div className="ml-7 flex flex-col gap-2 text-[11px] text-muted-foreground">
          {form.watch("forecast_method") === "PERCENTAGE" ? (
            <>
              <div className="rounded border border-info/25 bg-info/5 px-3 py-2 text-xs text-info">
                <span className="font-bold">FG: SS = rata-rata projected net demand × %SAFETY FG / 100</span>
              </div>
              <p>Percentage menghitung safety stock FG dari rata-rata kebutuhan neto setelah alokasi stok dalam window safety. Lead time tidak dipakai pada perhitungan Percentage FG.</p>
            </>
          ) : (
            <>
              <div className="rounded border border-info/25 bg-info/5 px-3 py-2 text-xs text-info">
                <span className="font-bold">FG MODEL: SS = Z × MAE{form.watch("use_lead_time") ? " × √(lead_time_days / 30)" : " × 1"}</span>
              </div>
              <p>MODEL memakai MAE (rata-rata galat absolut), dengan deviasi terhadap aktual terakhir bila MAE model nol. Lead time FG dinyatakan dalam hari; tanpa lead time, faktor pengali adalah 1.</p>
            </>
          )}
          <p>Forecast RM memakai alur perhitungan tersendiri dari pengeluaran FG dan recipe. Toggle lead time ini juga mengatur faktor √(lead_time_days / 30) pada safety MODEL RM saat FG Forecast aktif. Rumus Percentage FG di atas tidak diterapkan langsung ke RM.</p>
        </div>
      </div>
    </section>
  );
}
