import { useRef, useState } from "react";
import { Controller, useFieldArray, type UseFormReturn } from "react-hook-form";
import { ChevronDown, Plus, X } from "lucide-react";
import { QC_DECISION_MAX_SAMPLES } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { Button } from "@/components/ui/button";
import { QCIconButton } from "@/features/qc/components/qc-icon-button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { InputForm } from "@/components/ui/form/input";
import { RadioGroup } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { blankSampleLine, type DecisionFormValues } from "../incoming-decision-forms";
import { touchField } from "./decision-defect-lines";
import { RadioChoice } from "./incoming-decision-lot";

const RECIPIENT_MAX = 255;
const DETAIL_MAX = 500;

type DecisionSamplesProps = { form: UseFormReturn<DecisionFormValues>; uom: string | null };

/** "Permintaan Sampel" (BR54, D13): closed at first, with the number of its lines in the title. */
export function DecisionSamples({ form, uom }: DecisionSamplesProps) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "samples" });
  const [opened, setOpened] = useState(fields.length > 0);
  const add = useRef<HTMLButtonElement>(null);
  // A refused save must not hide its message in a closed section. The focus in a field keeps the section open after the correction.
  const open = opened || form.formState.errors.samples !== undefined;
  return (
    <Collapsible open={open} onOpenChange={setOpened} className="rounded-md border border-border">
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost" className="w-full justify-between rounded-md px-3 text-sm max-sm:h-11">
          Permintaan Sampel ({fields.length})
          <ChevronDown className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-2 px-3 pb-3" onFocusCapture={() => setOpened(true)}>
        <p className="text-xs text-muted-foreground">Sampel diambil dari GOOD dan tidak kembali.</p>
        {fields.map((field, index) => (
          <div key={field.id} role="group" aria-label={`Sampel ${index + 1}`} className="flex items-start gap-2 rounded-md border border-border p-3">
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
              <Controller control={form.control} name={`samples.${index}.purpose`} render={({ field: purpose }) => (
                <div className="space-y-1.5">
                  <p id={`sample-${field.id}-purpose`} className="text-[10px] font-extrabold uppercase text-muted-foreground">Peminta</p>
                  <RadioGroup aria-labelledby={`sample-${field.id}-purpose`} value={purpose.value} onValueChange={purpose.onChange} className="flex min-h-9 items-center gap-4">
                    <RadioChoice id={`sample-${field.id}-qc`} value="SAMPLING" label="QC" />
                    <RadioChoice id={`sample-${field.id}-prodev`} value="PRODEV" label="Prodev" />
                  </RadioGroup>
                </div>
              )} />
              <InputForm name={`samples.${index}.qty`} control={form.control} label="Jumlah" inputMode="decimal" autoComplete="off" className={touchField}
                suffix={uom && <span className="text-xs text-muted-foreground">{uom}</span>} />
              <InputForm name={`samples.${index}.recipient_name`} control={form.control} label="Penerima" maxLength={RECIPIENT_MAX} autoComplete="off" className={touchField} />
              <InputForm name={`samples.${index}.purpose_detail`} control={form.control} label="Keperluan" maxLength={DETAIL_MAX} autoComplete="off" className={touchField} />
            </div>
            <QCIconButton label={`Hapus sampel ${index + 1}`}
              onClick={() => { remove(index); add.current?.focus(); }}>
              <X className="size-4" aria-hidden />
            </QCIconButton>
          </div>
        ))}
        <Button ref={add} type="button" variant="outline" size="sm" className="w-fit max-sm:h-11" disabled={fields.length >= QC_DECISION_MAX_SAMPLES}
          onClick={() => append(blankSampleLine(), { focusName: `samples.${fields.length}.qty` })}>
          <Plus className="size-3.5" aria-hidden /> Tambah Sampel
        </Button>
      </CollapsibleContent>
    </Collapsible>
  );
}
