import type { UseFormReturn } from "react-hook-form";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { SelectForm, type Option } from "@/components/ui/form/select";
import type { RequestForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";
import { WAREHOUSE_SAFETY_STOCK_PERCENTAGES } from "@erp/shared/forecast/settings/settings.schema";
import { SAFETY_STOCK_SERVICE_LEVELS } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { formatZ } from "@/features/outlet/safety-stock/format";

const MONTH_OPTIONS: Option[] = Array.from({ length: 12 }, (_, index) => {
  const month = index + 1;
  return { value: month, label: String(month) };
});
// One global Z for Outlet Safety Stock inside Forecast FG/RM/BOM.
const OUTLET_LEVEL_OPTIONS: Option[] = SAFETY_STOCK_SERVICE_LEVELS.map((level) => ({ value: level, label: `${level}% (Z ${formatZ(level)})` }));

// Safety Stock Gudang = ROUND(Sales M−1 × percentage ÷ 100), added to Forecast M1. 0 = off.
const WAREHOUSE_PERCENTAGE_OPTIONS: Option[] = WAREHOUSE_SAFETY_STOCK_PERCENTAGES.map((percentage) => ({ value: percentage, label: percentage === 0 ? "Nonaktif" : `${percentage}%` }));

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
          <SelectForm
            control={form.control}
            name="outlet_service_level"
            label="Target Layanan Safety Stock Outlet"
            options={OUTLET_LEVEL_OPTIONS}
            placeholder="Pilih target layanan"
            disabled={!canWrite}
            error={form.formState.errors.outlet_service_level}
          />
          <SelectForm
            control={form.control}
            name="warehouse_safety_stock_percentage"
            label="Safety Stock Gudang (% Sales M−1)"
            options={WAREHOUSE_PERCENTAGE_OPTIONS}
            placeholder="Pilih persentase"
            disabled={!canWrite}
            error={form.formState.errors.warehouse_safety_stock_percentage}
          />
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Window Safety Stock: bulan rata-rata Safety Stock FC metode Percentage (Forecast M1–M{form.watch("safety_window_months")} setelah stok) dan Others. Metode Model tidak memakai window ini. Saat FG Forecast nonaktif, Safety Stock di Resep BOM memakai rata-rata pengeluaran FG selama window ini.
        </p>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Z Safety Stock Toko dipakai Forecast FG; dihitung dari Sales mingguan toko pada bulan sebelum periode Forecast (M−1), hasilnya dibulatkan (ROUND) per toko. Safety Stock Toko dan Gudang masuk Forecast M1, lalu ke RM lewat resep BOM.
        </p>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Safety Stock Gudang = ROUND(Sales M−1 × persen ÷ 100). Ditambahkan ke Forecast M1 sebelum stok. Berlaku langsung, termasuk periode final.
        </p>
      </div>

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
