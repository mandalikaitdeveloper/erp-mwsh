import { useFieldArray, type UseFormReturn } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { QC_COUNT_MAX_FINDINGS } from "@erp/shared/qc/incoming/incoming-count.schema";
import { QCFormError } from "../../components/qc-ui";
import { qty } from "../../qc-format";
import type { CountFormReading, CountFormValues } from "../incoming-count-form.schema";
import { useFocusAfterRender } from "../use.focus-after-render";
import { COUNT_FIELD_CLASS } from "./count-box-lines";

/** "Reject 2 Pcs" is the shortage of these boxes (final-decision BR2). A box can also hold more than it should. */
const effectText = (effect: number, unit: string | null) => (effect > 0 ? `Lebih ${qty(effect, unit)}` : `Reject ${qty(-effect, unit)}`);

/** "Box tidak sesuai": opened boxes with other contents than "Isi per Box" (BR3). A lot in KG has weights instead. */
export function CountFindings({ form, reading, unit }: { form: UseFormReturn<CountFormValues>; reading: CountFormReading; unit: string | null }) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "findings" });
  const [addButton, focusAddButton] = useFocusAfterRender<HTMLButtonElement>();
  const errors = form.formState.errors.findings;
  const lineCount = form.watch("box_lines").length;
  const lineOptions = Array.from({ length: lineCount }, (_line, index) => {
    const content = reading.lines?.[index]?.box_content_qty;
    return { value: index + 1, label: content === undefined ? `Baris ${index + 1}` : `Baris ${index + 1} (@ ${qty(content, unit)})` };
  });

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-foreground">Box tidak sesuai</h3>
      {fields.length === 0 && <p className="text-xs text-muted-foreground">Catat box yang isinya berbeda: jumlah box dulu, lalu pcs good per box. Box lain dihitung sesuai isi per box.</p>}
      {fields.map((field, index) => {
        const effect = reading.findingRows[index]?.effect_qty;
        const error = errors?.[index];
        return (
          <div key={field.id} role="group" aria-label={`Box tidak sesuai ${index + 1}`}
            className={lineCount > 1
              ? "grid grid-cols-2 items-start gap-3 sm:grid-cols-[1.4fr_1fr_1fr_minmax(5rem,auto)_auto]"
              : "grid grid-cols-2 items-start gap-3 sm:grid-cols-[1fr_1fr_minmax(7rem,auto)_auto]"}>
            {lineCount > 1 && (
              <SelectForm name={`findings.${index}.line_position`} control={form.control} label="Baris isi box" options={lineOptions} className="max-sm:col-span-2"
                triggerClassName={COUNT_FIELD_CLASS} error={error?.line_position} />
            )}
            <InputForm name={`findings.${index}.box_count`} control={form.control} label="Jumlah Box" inputMode="numeric" autoComplete="off" required
              className={COUNT_FIELD_CLASS} error={error?.box_count} />
            <InputForm name={`findings.${index}.content_qty`} control={form.control} label="Good per Box" inputMode="decimal" autoComplete="off" required
              suffix={unit && <span className="text-xs text-muted-foreground">{unit}</span>} className={COUNT_FIELD_CLASS} error={error?.content_qty} />
            <p className="self-center text-sm font-semibold tabular-nums text-foreground sm:pt-5">{effect === undefined ? "—" : effectText(effect, unit)}</p>
            <Button type="button" variant="ghost" size="icon" className="justify-self-end max-sm:size-11 sm:mt-5" aria-label={`Hapus box tidak sesuai ${index + 1}`}
              onClick={() => {
                remove(index);
                focusAddButton();
              }}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        );
      })}
      <QCFormError message={errors?.root?.message ?? errors?.message} />
      {fields.length < QC_COUNT_MAX_FINDINGS && (
        <Button ref={addButton} type="button" variant="outline" size="sm" className="w-fit max-sm:h-11"
          onClick={() => append({ line_position: 1, box_count: "", content_qty: "" }, { focusName: `findings.${fields.length}.box_count` })}>
          <Plus className="mr-1.5 size-3.5" aria-hidden /> Tambah Box
        </Button>
      )}
    </section>
  );
}
