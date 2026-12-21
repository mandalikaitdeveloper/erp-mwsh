import { useRef } from "react";
import { Controller, useFieldArray, type UseFormReturn } from "react-hook-form";
import { Plus, X } from "lucide-react";
import { QC_DECISION_MAX_SAMPLES } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { QCIconButton } from "@/features/qc/components/qc-icon-button";
import { SAMPLE_PURPOSE } from "@/features/qc/components/qc-labels";
import { blankSampleLine, FIXED_SAMPLES, type FinalFormValues } from "../incoming-final-form.schema";
import { sectionTitle, touchField } from "./lot-fields";

const RECIPIENT_MAX = 255;
const DETAIL_MAX = 500;

type FinalSamplesProps = { form: UseFormReturn<FinalFormValues>; uom: string | null };

/** Card 2 of "Keputusan Akhir": QC and Prodev stand ready, and QC adds other lines (final-decision BR16). */
export function FinalSamples({ form, uom }: FinalSamplesProps) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "samples" });
  const add = useRef<HTMLButtonElement>(null);
  return (
    <section aria-label="Pengambilan barang" className="flex flex-col gap-3 rounded-md border border-border p-4">
      <div>
        <h3 className={sectionTitle}>Pengambilan barang</h3>
        <p className="text-xs text-muted-foreground">Diambil dari Good dan tidak kembali. Kosongkan jumlah bila tidak ada.</p>
      </div>
      {fields.map((field, index) => {
        const fixed = index < FIXED_SAMPLES;
        const name = fixed ? `Sampel ${SAMPLE_PURPOSE[field.purpose]}` : `Pengambilan ${index + 1}`;
        return (
          <div key={field.id} role="group" aria-label={name} className="flex flex-col gap-2 border-t border-border pt-3 first-of-type:border-t-0 first-of-type:pt-0">
            <div className="flex min-h-8 items-center justify-between gap-2">
              {fixed ? <p className="text-sm font-semibold">{name}</p> : (
                <Controller control={form.control} name={`samples.${index}.purpose`} render={({ field: purpose }) => (
                  <RadioGroup aria-label={`Untuk ${name.toLowerCase()}`} value={purpose.value} onValueChange={purpose.onChange} className="flex flex-wrap items-center gap-4">
                    {(["OTHER", "SAMPLING", "PRODEV"] as const).map((value) => (
                      <div key={value} className="flex items-center gap-2 max-sm:min-h-11">
                        <RadioGroupItem id={`${field.id}-${value}`} value={value} />
                        <Label htmlFor={`${field.id}-${value}`} className="text-sm font-medium">{SAMPLE_PURPOSE[value]}</Label>
                      </div>
                    ))}
                  </RadioGroup>
                )} />
              )}
              {!fixed && (
                <QCIconButton label={`Hapus ${name.toLowerCase()}`} onClick={() => { remove(index); add.current?.focus(); }}>
                  <X className="size-4" aria-hidden />
                </QCIconButton>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[8rem_minmax(0,1fr)_minmax(0,2fr)]">
              <InputForm name={`samples.${index}.qty`} control={form.control} label="Jumlah" inputMode="decimal" autoComplete="off" className={touchField}
                suffix={uom && <span className="text-xs text-muted-foreground">{uom}</span>} />
              <InputForm name={`samples.${index}.recipient_name`} control={form.control} label="Penerima" maxLength={RECIPIENT_MAX} autoComplete="off" className={touchField} />
              <InputForm name={`samples.${index}.purpose_detail`} control={form.control} label="Keterangan" maxLength={DETAIL_MAX} autoComplete="off" className={touchField} />
            </div>
          </div>
        );
      })}
      <Button ref={add} type="button" variant="outline" size="sm" className="w-fit max-sm:h-11" disabled={fields.length >= QC_DECISION_MAX_SAMPLES}
        onClick={() => append(blankSampleLine(), { focusName: `samples.${fields.length}.qty` })}>
        <Plus className="size-3.5" aria-hidden /> Tambah Pengambilan
      </Button>
    </section>
  );
}
