import type { UseFormReturn } from "react-hook-form";
import { AlertTriangle } from "lucide-react";
import { InputForm } from "@/components/ui/form/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { tolerableDeficiency } from "@erp/shared/qc/incoming/count-calculation";
import { formatQuantity } from "@/lib/utils";
import { QCFormError } from "../../components/qc-ui";
import { qty } from "../../qc-format";
import { weightRowCount, type CountFormReading, type CountFormValues, type WeightKind } from "../incoming-count-form.schema";
import { COUNT_FIELD_CLASS } from "./count-box-lines";

const kindValue = (kind: Pick<WeightKind, "line_position" | "is_remainder_box">) => `${kind.line_position}:${kind.is_remainder_box ? "sisa" : "isi"}`;
const kindLabel = (kind: WeightKind, unit: string | null) => `${kind.is_remainder_box ? "Box sisa" : "Box isi"} ${qty(kind.content_qty, unit)}`;

/** Net weight of each opened box of a KG lot (BR16 to BR21). "Jenis box" shows only when a box can be of two kinds (A11). */
export function CountWeights({ form, reading, unit }: { form: UseFormReturn<CountFormValues>; reading: CountFormReading; unit: string | null }) {
  const { control, formState, setValue, clearErrors } = form;
  const rows = form.watch("weights").slice(0, weightRowCount(form.watch("opened_box_count")));
  const errors = formState.errors.weights;
  const kinds = reading.kinds;
  const light = (reading.summary?.lines ?? []).filter((line) => line.is_average_below && line.average_weight_qty !== null);

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-foreground">Berat bersih per box</h3>
      {rows.length === 0 && <p className="text-xs text-muted-foreground">Isi jumlah box dibuka untuk memasukkan berat.</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {rows.map((row, index) => {
          const kind = kinds.length === 1 ? kinds[0] : kinds.find((entry) => kindValue(entry) === kindValue(row));
          const error = errors?.[index];
          const hintId = `weights.${index}.hint`;
          const warningId = `weights.${index}.warning`;
          const strong = reading.weightRows[index]?.is_strong_shortage ?? false;
          const kindError = error?.line_position ?? error?.is_remainder_box;
          const kindErrorId = `weights.${index}.line_position-error`;
          return (
            // The rows follow the number of opened boxes: their place is their identity.
            <div key={index} role="group" aria-label={`Box dibuka ${index + 1}`} className="flex flex-col gap-1.5 rounded-md border border-border p-3">
              {kinds.length > 1 && (
                <div className="space-y-1.5">
                  <label htmlFor={`weights.${index}.line_position`} className="block text-[10px] font-extrabold uppercase text-muted-foreground">Jenis box</label>
                  <Select value={kind ? kindValue(kind) : ""}
                    onValueChange={(value) => {
                      const chosen = kinds.find((entry) => kindValue(entry) === value);
                      if (!chosen) return;
                      setValue(`weights.${index}.line_position`, chosen.line_position, { shouldDirty: true });
                      setValue(`weights.${index}.is_remainder_box`, chosen.is_remainder_box, { shouldDirty: true });
                      // The choice of one box can settle the double box sisa that another box reports.
                      clearErrors([`weights.${index}.line_position`, ...rows.map((_row, place) => `weights.${place}.is_remainder_box` as const)]);
                    }}>
                    <SelectTrigger id={`weights.${index}.line_position`} className="w-full max-sm:h-11 max-sm:text-base" aria-invalid={kindError ? true : undefined}
                      aria-describedby={kindError ? kindErrorId : undefined}>
                      <SelectValue placeholder="Pilih jenis box" />
                    </SelectTrigger>
                    <SelectContent>
                      {kinds.map((entry) => <SelectItem key={kindValue(entry)} value={kindValue(entry)}>{kindLabel(entry, unit)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {kindError?.message && <p id={kindErrorId} role="alert" className="text-xs text-destructive">{kindError.message}</p>}
                </div>
              )}
              <InputForm name={`weights.${index}.weight_qty`} control={control} label={`Berat Bersih Box ${index + 1}`} inputMode="decimal" autoComplete="off" required
                suffix={unit && <span className="text-xs text-muted-foreground">{unit}</span>} className={COUNT_FIELD_CLASS}
                aria-describedby={[hintId, strong && warningId].filter(Boolean).join(" ")} error={error?.weight_qty} />
              <p id={hintId} className="text-xs text-muted-foreground">
                {kind && kind.content_qty > 0 ? `${kindLabel(kind, unit)}, toleransi ±${formatQuantity(tolerableDeficiency(kind.content_qty), 4)}${unit ? ` ${unit}` : ""}` : "Timbang isi tanpa kemasan."}
              </p>
              {strong && (
                <p id={warningId} role="status" className="flex items-start gap-1.5 text-xs font-semibold text-destructive">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden /> Kurang lebih dari 2 kali toleransi. Timbang ulang box ini.
                </p>
              )}
            </div>
          );
        })}
      </div>
      <QCFormError message={errors?.root?.message ?? errors?.message} />
      {light.map((line) => (
        <p key={line.position} role="status" className="flex items-start gap-1.5 rounded-md border border-warning/25 bg-warning/10 px-3 py-2 text-xs text-warning">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Rata-rata berat {qty(line.average_weight_qty, unit)}, di bawah isi per box {qty(line.box_content_qty, unit)}. Jumlah stok tidak berubah karena peringatan ini.
        </p>
      ))}
    </section>
  );
}
