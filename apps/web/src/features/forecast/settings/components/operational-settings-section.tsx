import type { UseFormReturn } from "react-hook-form";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { SelectForm, type Option } from "@/components/ui/form/select";
import type { RequestForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";

const MONTH_OPTIONS: Option[] = Array.from({ length: 12 }, (_, index) => {
  const month = index + 1;
  return { value: month, label: String(month) };
});

interface OperationalSettingsSectionProps {
  form: UseFormReturn<RequestForecastSettingDTO>;
  canWrite: boolean;
}

export function OperationalSettingsSection({
  form,
  canWrite,
}: OperationalSettingsSectionProps) {
  return (
    <section className="grid grid-cols-2 gap-5">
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
                Safety stock memperhitungkan variabilitas permintaan selama lead
                time. Semakin panjang lead time supplier, semakin besar buffer
                yang dibutuhkan.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="rounded border border-border bg-card px-3 py-2 font-mono text-xs text-muted-foreground">
                <span className="font-bold">SS = Z × σ × √1</span>
                <span className="ml-2">(tanpa lead time, LT = 1 periode)</span>
              </div>
              <p>
                Safety stock hanya berdasarkan standar deviasi permintaan per
                periode tanpa memperhitungkan durasi lead time. Cocok bila lead
                time supplier konsisten pendek atau tidak diketahui.
              </p>
            </div>
          )}
        </div>
        <p className="text-[10px] italic text-muted-foreground">
          Berlaku juga untuk Forecast RM — satu pengaturan global untuk kedua
          modul.
        </p>
      </div>
    </section>
  );
}
