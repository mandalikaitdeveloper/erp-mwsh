import type { ReactNode } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import type { Option } from "@/components/ui/form/select";
import { formatNumber } from "@/lib/utils";
import { formatZ } from "@/features/outlet/safety-stock/format";
import {
  WAREHOUSE_SAFETY_DEFAULTS,
  type RequestForecastSettingDTO,
} from "@erp/shared/forecast/settings/settings.schema";
import { SAFETY_STOCK_SERVICE_LEVELS } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { MONTH_OPTIONS, SettingSelect, WarehouseSafetyTable } from "./warehouse-safety-table";

// One global Z for Outlet Safety Stock inside Forecast FG/RM/BOM.
const OUTLET_LEVEL_OPTIONS: Option[] = SAFETY_STOCK_SERVICE_LEVELS.map((level) => ({
  value: level,
  label: `${level}% (Z ${formatZ(level)})`,
}));

const CALCULATION_STEPS = ["Forecast", "+ Safety Stock Toko", "+ Safety Stock Gudang", "− Stok"];

// The example uses a fixed average Sales of 1.000 (ui.md → Copy).
const EXAMPLE_SALES = 1000;

interface PercentageSettingsCardProps {
  form: UseFormReturn<RequestForecastSettingDTO>;
  canWrite: boolean;
  /**
   * `percentage`: the full card of the PERCENTAGE method (BR11, layout D).
   * `safety-window`: MODEL with FG Forecast inactive; only "Rata-rata Safety Stock FC" (AVG_SALES use).
   */
  variant: "percentage" | "safety-window";
}

function Help({ children }: { children: ReactNode }) {
  return <p className="mt-1 text-[11px] text-muted-foreground">{children}</p>;
}

function GroupTitle({ children }: { children: ReactNode }) {
  return (
    <span className="mb-3 block text-[10px] font-extrabold uppercase text-muted-foreground">{children}</span>
  );
}

function CalculationSteps() {
  return (
    <ol aria-label="Alur hitung" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {CALCULATION_STEPS.map((step, index) => (
        <li key={step} className="flex items-center gap-2 rounded-md border border-border bg-muted px-3 py-2">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground tabular-nums">
            {index + 1}
          </span>
          <span className="text-xs font-bold text-foreground">{step}</span>
        </li>
      ))}
    </ol>
  );
}

/** Settings card of the PERCENTAGE method; replaces the "Jendela Waktu" card. */
export function PercentageSettingsCard({ form, canWrite, variant }: PercentageSettingsCardProps) {
  const safetyWindowMonths = useWatch({ control: form.control, name: "safety_window_months" });
  const top6 = (useWatch({ control: form.control, name: "warehouse_safety" }) ?? WAREHOUSE_SAFETY_DEFAULTS).top6;

  const safetyWindowField = (
    <SettingSelect
      form={form}
      name="safety_window_months"
      label="Rata-rata Safety Stock FC"
      options={MONTH_OPTIONS}
      canWrite={canWrite}
    />
  );

  if (variant === "safety-window") {
    return (
      <div className="rounded-md border border-border bg-card p-4">
        {safetyWindowField}
        <Help>Bulan rata-rata pemakaian untuk Safety Stock RM dan Resep BOM saat FG Forecast nonaktif.</Help>
      </div>
    );
  }

  const exampleWarehouse = Math.round((EXAMPLE_SALES * top6.percentage) / 100);

  return (
    <div className="flex flex-col gap-4 rounded-md border border-border bg-card p-4">
      <CalculationSteps />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-md border border-border p-4">
          <GroupTitle>Riwayat & Safety Stock FC</GroupTitle>
          <div className="flex flex-col gap-4">
            <div>
              <SettingSelect
                form={form}
                name="sales_history_months"
                label="Riwayat penjualan"
                options={MONTH_OPTIONS}
                canWrite={canWrite}
              />
              <Help>Jumlah bulan Sales yang dipakai untuk menghitung Forecast Percentage.</Help>
            </div>
            <div>
              {safetyWindowField}
              <Help>{`Safety Stock FC = rata-rata Forecast setelah stok di M1–M${safetyWindowMonths} × % Safety per FG.`}</Help>
            </div>
          </div>
        </div>
        <div className="rounded-md border border-border p-4">
          <GroupTitle>Safety Stock Toko</GroupTitle>
          <SettingSelect
            form={form}
            name="outlet_service_level"
            label="Target layanan"
            options={OUTLET_LEVEL_OPTIONS}
            canWrite={canWrite}
          />
          <Help>
            Makin tinggi target, makin besar buffer. Dihitung dari Sales mingguan tiap toko pada bulan sebelum periode (M−1).
          </Help>
        </div>
      </div>

      <WarehouseSafetyTable form={form} canWrite={canWrite} />

      <div className="flex flex-col gap-2 text-[11px] text-muted-foreground">
        <p>Top 6 = sampai 6 forecast group dengan Sales tertinggi di M−1 periode yang dibuka. FG lain dan FG tanpa group masuk Lainnya.</p>
        <p className="rounded-md border border-border bg-muted px-3 py-2 tabular-nums">
          {`Contoh Top 6: rata-rata Sales ${formatNumber(EXAMPLE_SALES)} × ${top6.percentage}% = Gudang ${formatNumber(exampleWarehouse)}. Toko + Gudang ditambahkan ke bulan Percentage M1–M${top6.application_months}.`}
        </p>
        <p>Perubahan langsung terlihat di semua periode, termasuk periode final. Data forecast tersimpan tidak berubah.</p>
      </div>
    </div>
  );
}
