import { useState } from "react";
import { useFieldArray, type UseFormReturn } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { InputForm } from "@/components/ui/form/input";
import { QC_COUNT_MAX_BOX_LINES } from "@erp/shared/qc/incoming/incoming-count.schema";
import { summarizeCountBoxes } from "@erp/shared/qc/incoming/count-calculation";
import { formatQuantity } from "@/lib/utils";
import { qty } from "@/features/qc/qc-format";
import { packingText, type CountLot } from "../incoming-count-forms";
import { isPackingEntry, removeBoxLine, type CountFormReading, type CountFormValues } from "../incoming-count-form.schema";
import { useFocusAfterRender } from "../use.focus-after-render";
import { touchField } from "./lot-fields";

export const COUNT_FIELD_CLASS = touchField;

/**
 * The total of the lot, and its baris isi: "Jumlah Box Fisik" and "Isi per Box" per line, with the box sisa of a single line (BR1, BR5). The boxes of
 * Terima Fisik show as text, and "Jumlah box berbeda" opens the fields (final-decision BR23).
 */
export function CountBoxLines({ form, reading, unit, packingLines }: {
  form: UseFormReturn<CountFormValues>;
  reading: CountFormReading;
  unit: string | null;
  packingLines: CountLot["packing_lines"];
}) {
  const { fields, append } = useFieldArray({ control: form.control, name: "box_lines" });
  const [addButton, focusAddButton] = useFocusAfterRender<HTMLButtonElement>();
  const { errors } = form.formState;
  const several = fields.length > 1;
  const [editing, setEditing] = useState(false);
  const fromPacking = !editing && !errors.box_lines && isPackingEntry(form.watch("box_lines"), packingLines);
  const edit = () => {
    setEditing(true);
    setTimeout(() => form.setFocus("box_lines.0.box_count"), 0);
  };

  const remove = (index: number) => {
    // One reset for the three lists. A `setValue` per list leaves an empty row behind, because the removed fields still
    // register themselves once.
    form.reset(removeBoxLine(form.getValues(), index), { keepDefaultValues: true, keepIsSubmitted: true });
    focusAddButton();
  };

  // The boxes before any issue. They can differ from Jumlah diterima when the number of boxes differs.
  const total = reading.summary ? summarizeCountBoxes(reading.summary.lines.map((line) => ({ ...line, findings: [] })), 0).counted_qty : null;
  return (
    <section className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 px-3 py-2.5" role="group" aria-labelledby="count-total">
      <div>
        <h3 id="count-total" className="text-sm font-semibold text-foreground">Total {unit ?? "isi box"}</h3>
        <p className="text-lg font-semibold tabular-nums text-foreground">{total === null ? "—" : qty(total, unit)}</p>
      </div>
      {fromPacking && (
        <div className="flex flex-col gap-2">
          <ul aria-label="Box dari Terima Fisik" className="flex flex-col gap-1 text-sm tabular-nums text-foreground">
            {packingLines.map((line, index) => (
              <li key={index}>
                {formatQuantity(line.box_count)} box @ {qty(line.box_content_qty, unit)}{packingLines.length > 1 && <> = <strong>{qty(summarizeCountBoxes([{ ...line, position: index + 1, remainder_qty: null, findings: [] }], 0).counted_qty, unit)}</strong></>}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Dari Packing List saat Terima Fisik.</p>
          <Button type="button" variant="outline" size="sm" className="w-fit max-sm:h-11" onClick={edit}>Jumlah box berbeda</Button>
        </div>
      )}
      {!fromPacking && packingLines.length > 0 && <p className="text-sm tabular-nums text-muted-foreground">Packing List: {packingText(packingLines)}. Isi jumlah fisik yang benar.</p>}
      {!fromPacking && fields.map((field, index) => {
        const place = several ? ` baris ${index + 1}` : "";
        const error = errors.box_lines?.[index];
        // A single line shows its total with the box sisa.
        const line = reading.summary?.lines[index];
        const total = line ? summarizeCountBoxes([{ ...line, findings: [] }], 0).counted_qty : null;
        return (
          <div key={field.id} className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[1fr_1fr_minmax(7rem,auto)_auto]">
            <InputForm name={`box_lines.${index}.box_count`} control={form.control} label="Jumlah Box Fisik" aria-label={`Jumlah Box Fisik${place}`}
              inputMode="numeric" autoComplete="off" required className={COUNT_FIELD_CLASS} error={error?.box_count} />
            <InputForm name={`box_lines.${index}.box_content_qty`} control={form.control} label="Isi per Box" aria-label={`Isi per Box${place}`}
              inputMode="decimal" autoComplete="off" required suffix={unit && <span className="text-xs text-muted-foreground">{unit}</span>}
              className={COUNT_FIELD_CLASS} error={error?.box_content_qty} />
            <p className="self-center text-sm font-semibold tabular-nums text-foreground sm:pt-5">= {total === null ? "—" : qty(total, unit)}</p>
            {several && (
              <Button type="button" variant="ghost" size="icon" className="justify-self-end max-sm:size-11 sm:mt-5" aria-label={`Hapus baris isi ${index + 1}`} onClick={() => remove(index)}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            )}
          </div>
        );
      })}
      {!several && reading.remainderQty > 0 && (
        <div className="flex flex-col gap-1">
          <CheckboxForm name="box_lines.0.has_remainder_box" control={form.control} label={`1 box sisa berisi ${qty(reading.remainderQty, unit)}`}
            className="text-sm font-medium normal-case text-foreground" error={errors.box_lines?.[0]?.has_remainder_box} />
          {!reading.weighed && <p className="pl-6 text-xs text-muted-foreground">Isinya berbeda? Hapus centang, lalu catat di Issue.</p>}
        </div>
      )}
      {!fromPacking && fields.length < QC_COUNT_MAX_BOX_LINES && (
        <Button ref={addButton} type="button" variant="outline" size="sm" className="w-fit max-sm:h-11"
          onClick={() => append({ box_content_qty: "", box_count: "", has_remainder_box: true })}>
          <Plus className="mr-1.5 size-3.5" aria-hidden /> Tambah Isi Lain
        </Button>
      )}
    </section>
  );
}
