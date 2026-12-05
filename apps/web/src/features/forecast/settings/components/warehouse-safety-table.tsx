import type { ReactNode } from "react";
import { useWatch, type FieldPath, type UseFormReturn } from "react-hook-form";
import { SelectForm, type Option } from "@/components/ui/form/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  WAREHOUSE_SAFETY_DEFAULTS,
  WAREHOUSE_SAFETY_STOCK_PERCENTAGES,
  type RequestForecastSettingDTO,
  type WarehouseSafetyDTO,
} from "@erp/shared/forecast/settings/settings.schema";

type SettingForm = UseFormReturn<RequestForecastSettingDTO>;
type SettingField = FieldPath<RequestForecastSettingDTO>;
type ScopeKey = keyof WarehouseSafetyDTO;

export const MONTH_OPTIONS: Option[] = Array.from({ length: 12 }, (_, index) => ({
  value: index + 1,
  label: `${index + 1} bulan`,
}));

const PERCENTAGE_OPTIONS: Option[] = WAREHOUSE_SAFETY_STOCK_PERCENTAGES.map((percentage) => ({
  value: percentage,
  label: percentage === 0 ? "Nonaktif" : `${percentage}%`,
}));

const SCOPES: { key: ScopeKey; label: string }[] = [
  { key: "top6", label: "Top 6" },
  { key: "others", label: "Lainnya" },
];

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

interface SettingSelectProps {
  form: SettingForm;
  name: SettingField;
  label: string;
  options: Option[];
  canWrite: boolean;
  /** The label stays for screen readers only, for a select inside the scope table. */
  hideLabel?: boolean;
}

/** A select for holders of `forecast:settings`; plain text for every other user (DS-O03). */
export function SettingSelect({ form, name, label, options, canWrite, hideLabel = false }: SettingSelectProps) {
  const value = useWatch({ control: form.control, name });
  if (!canWrite) {
    const text = options.find((option) => String(option.value) === String(value))?.label ?? "—";
    return (
      <div className="flex flex-col gap-1.5">
        {!hideLabel && (
          <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">{label}</span>
        )}
        <span className="text-sm font-medium tabular-nums text-foreground">{text}</span>
      </div>
    );
  }
  return (
    <SelectForm
      control={form.control}
      name={name}
      label={hideLabel ? <span className="sr-only">{label}</span> : label}
      options={options}
      placeholder="Pilih"
      error={form.getFieldState(name, form.formState).error}
    />
  );
}

/** Two rows of 6 chips (M1–M6, M7–M12), so the scope table fits a narrow card without horizontal scroll. */
function MonthBar({ months, scopeLabel }: { months: number; scopeLabel: string }) {
  return (
    <div
      role="img"
      aria-label={`Bulan penerapan ${scopeLabel}: M1–M${months}`}
      className="mt-2 grid grid-cols-6 gap-0.5"
    >
      {MONTHS.map((month) => {
        const marked = month <= months;
        return (
          <span
            key={month}
            aria-hidden="true"
            data-marked={marked}
            className={cn(
              "rounded-sm py-0.5 text-center text-[9px] tabular-nums",
              marked ? "bg-primary font-bold text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            {month}
          </span>
        );
      })}
    </div>
  );
}

function RowLabel({ title, help }: { title: string; help: string }) {
  return (
    <TableCell role="rowheader" className="min-w-48 whitespace-normal border-r border-border align-top">
      <span className="block text-xs font-bold text-foreground">{title}</span>
      <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">{help}</span>
    </TableCell>
  );
}

interface WarehouseSafetyTableProps {
  form: SettingForm;
  canWrite: boolean;
}

/** Safety Stock Gudang per scope: Top 6 and Lainnya (BR11). */
export function WarehouseSafetyTable({ form, canWrite }: WarehouseSafetyTableProps) {
  const scopes = useWatch({ control: form.control, name: "warehouse_safety" }) ?? WAREHOUSE_SAFETY_DEFAULTS;

  return (
    <Table className="rounded-md border border-border">
      <TableHeader>
        <TableRow>
          <TableHead className="border-r border-border">Safety Stock Gudang</TableHead>
          {/* Recorded DS-C09 exception: the header names the top six groups that the Forecast FG table marks. */}
          <TableHead className="border-r border-border bg-highlight/18 text-highlight-foreground">★ Top 6</TableHead>
          <TableHead>Lainnya</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <ScopeRow
          title="% Safety Gudang"
          help="Persentase dari rata-rata Sales."
          render={(scope) => (
            <SettingSelect form={form} name={`warehouse_safety.${scope.key}.percentage`} label={`% Safety Gudang ${scope.label}`} options={PERCENTAGE_OPTIONS} canWrite={canWrite} hideLabel />
          )}
        />
        <ScopeRow
          title="Rata-rata Sales"
          help="Rata-rata Sales bulan terakhir sebelum periode (M−1 ke belakang). Bulan tanpa Sales tidak dihitung."
          render={(scope) => (
            <SettingSelect form={form} name={`warehouse_safety.${scope.key}.sales_window_months`} label={`Rata-rata Sales ${scope.label}`} options={MONTH_OPTIONS} canWrite={canWrite} hideLabel />
          )}
        />
        <ScopeRow
          title="Bulan penerapan"
          help="Safety Stock Toko + Gudang ditambahkan ke bulan Forecast Percentage, dari M1 sampai bulan ini."
          render={(scope) => (
            <>
              <SettingSelect form={form} name={`warehouse_safety.${scope.key}.application_months`} label={`Bulan penerapan ${scope.label}`} options={MONTH_OPTIONS} canWrite={canWrite} hideLabel />
              <MonthBar months={scopes[scope.key].application_months} scopeLabel={scope.label} />
            </>
          )}
        />
      </TableBody>
    </Table>
  );
}

function ScopeRow({
  title,
  help,
  render,
}: {
  title: string;
  help: string;
  render: (scope: { key: ScopeKey; label: string }) => ReactNode;
}) {
  return (
    <TableRow className="hover:bg-transparent">
      <RowLabel title={title} help={help} />
      {SCOPES.map((scope, index) => (
        <TableCell
          key={scope.key}
          className={cn("min-w-40 align-top", index === 0 && "border-r border-border")}
        >
          {render(scope)}
        </TableCell>
      ))}
    </TableRow>
  );
}
