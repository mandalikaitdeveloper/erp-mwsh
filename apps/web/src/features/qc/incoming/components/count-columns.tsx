import { useState, type ReactNode } from "react";
import { useFieldArray, type UseFormReturn } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Input } from "@/components/ui/input";
import { SelectForm } from "@/components/ui/form/select";
import { rejectedByCount } from "@erp/shared/qc/incoming/final-decision-calculation";
import { QC_COUNT_MAX_FINDINGS } from "@erp/shared/qc/incoming/incoming-count.schema";
import { formatQuantity } from "@/lib/utils";
import { QCFormError } from "../../components/qc-ui";
import { qty } from "../../qc-format";
import { blankFinding, goodBoxCount, withGoodBoxes, type CountFormReading, type CountFormValues } from "../incoming-count-form.schema";
import { countColumns, type CountColumnRow } from "../incoming-count-forms";
import { parseQCNumber } from "../qc-number";
import { useFocusAfterRender } from "../use.focus-after-render";
import { COUNT_FIELD_CLASS } from "./count-box-lines";

type CountColumnsFieldProps = {
  form: UseFormReturn<CountFormValues>;
  reading: CountFormReading;
  unit: string | null;
  receivedQty: number;
};

/**
 * The columns "Good" and "Issue", each with its boxes and pcs (final-decision BR2). Both take boxes, and one follows
 * the other, so together they are always all boxes (BR31).
 * A lot in KG has weights instead of rows, so its columns only show the result.
 */
export function CountColumnsField({ form, reading, unit, receivedQty }: CountColumnsFieldProps) {
  const { fields, append, remove, update, replace } = useFieldArray({ control: form.control, name: "findings" });
  const [addReject, focusAddReject] = useFocusAfterRender<HTMLButtonElement>();
  const [addSurplus, focusAddSurplus] = useFocusAfterRender<HTMLButtonElement>();
  const errors = form.formState.errors.findings;
  const { summary, weighed } = reading;
  const columns = summary && countColumns(summary.lines, summary.difference_qty);
  const full = fields.length >= QC_COUNT_MAX_FINDINGS;
  const indexes = (surplus: boolean) => fields.flatMap((field, index) => (field.is_surplus === surplus ? [index] : []));
  const rejects = indexes(false);

  const row = (index: number, place: number) => {
    const surplus = fields[index]!.is_surplus;
    return (
      <FindingRow key={fields[index]!.id} form={form} reading={reading} unit={unit} index={index} name={`${surplus ? "Isi lebih" : "Issue"} ${place + 1}`}
        label={surplus ? "Lebih per Box" : "Issue per Box"}
        onRemove={() => {
          // The column "Issue" keeps one row to type in.
          if (!surplus && rejects.length === 1) update(index, blankFinding());
          else remove(index);
          if (surplus) focusAddSurplus();
          else focusAddReject();
        }} />
    );
  };
  const add = (surplus: boolean) => append(blankFinding(surplus), { focusName: `findings.${fields.length}.box_count` });

  return (
    <div className="flex flex-col gap-2">
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <CountColumn title="Good" className="border-success/30 bg-success/5" boxes={columns?.good_boxes} quantity={summary ? qty(summary.counted_qty, unit) : undefined}>
          {!weighed && reading.lines?.map((line, index) => (
            <GoodBoxes key={index} form={form} reading={reading} unit={unit} index={index} line={line} onFindings={replace} />
          ))}
          {columns && <GoodRows rows={columns.good_rows} unit={unit} />}
          {!weighed && indexes(true).map(row)}
          {!weighed && !full && (
            <Button ref={addSurplus} type="button" variant="ghost" size="sm" className="w-fit px-2 max-sm:h-11" onClick={() => add(true)}>
              <Plus className="mr-1.5 size-3.5" aria-hidden /> Box isi lebih
            </Button>
          )}
        </CountColumn>
        <CountColumn title="Issue" className="border-destructive/30 bg-destructive/5" boxes={columns?.reject_boxes}
          quantity={summary ? qty(rejectedByCount(receivedQty, summary.counted_qty), unit) : undefined}>
          {!weighed && rejects.map(row)}
          {!weighed && !full && (
            <Button ref={addReject} type="button" variant="outline" size="sm" className="w-fit max-sm:h-11" onClick={() => add(false)}>
              <Plus className="mr-1.5 size-3.5" aria-hidden /> Tambah Issue
            </Button>
          )}
          {columns && columns.box_difference_qty !== 0 && (
            <p className="text-xs text-muted-foreground">{columns.box_difference_qty < 0 ? "Kurang" : "Lebih"} {qty(Math.abs(columns.box_difference_qty), unit)} karena jumlah box berbeda.</p>
          )}
        </CountColumn>
      </div>
      <QCFormError message={errors?.root?.message ?? errors?.message} />
    </div>
  );
}

/** "Jumlah Box" of Good for one baris isi. A valid number moves the other boxes to "Issue" at once. */
function GoodBoxes({ form, reading, unit, index, line, onFindings }: Omit<CountColumnsFieldProps, "receivedQty"> & {
  index: number; line: NonNullable<CountFormReading["lines"]>[number]; onFindings: (rows: CountFormValues["findings"]) => void;
}) {
  // The text stays as typed while the field has the focus.
  const [typed, setTyped] = useState<string | null>(null);
  const values = form.watch();
  const id = `good_boxes.${index}`;
  const name = `Jumlah Box Good${(reading.lines?.length ?? 1) > 1 ? ` baris ${index + 1}` : ""}`;
  const error = reading.issues.find((issue) => issue.path[0] === "good_boxes" && issue.path[1] === index)?.message;
  const follow = formatQuantity(goodBoxCount(values.findings, index + 1, line.box_count));
  const change = (text: string) => {
    setTyped(text);
    const good = parseQCNumber(text);
    const valid = good !== null && good <= line.box_count;
    form.setValue(`good_boxes.${index}`, valid ? "" : text, { shouldDirty: true });
    if (valid) onFindings(withGoodBoxes(form.getValues("findings"), index + 1, line.box_count, good));
  };
  return (
    <div className="grid grid-cols-[1fr_1fr_auto] items-start gap-2">
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-[10px] font-extrabold uppercase text-muted-foreground">Jumlah Box</label>
        <Input id={id} aria-label={name} inputMode="numeric" autoComplete="off" className={COUNT_FIELD_CLASS} value={typed ?? (values.good_boxes?.[index] || follow)}
          aria-invalid={error ? true : undefined} aria-describedby={error && `${id}-error`} onChange={(event) => change(event.target.value)} onBlur={() => setTyped(null)} />
        {error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>}
      </div>
      <div className="space-y-1.5">
        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Isi per Box</p>
        <p className="flex h-9 items-center text-sm tabular-nums text-foreground">{qty(line.box_content_qty, unit)}</p>
      </div>
    </div>
  );
}

/** How Good is made: "39 box @ 25 Pcs = 975 Pcs". */
export function GoodRows({ rows, unit }: { rows: readonly CountColumnRow[]; unit: string | null }) {
  return (
    <ul aria-label="Rincian good" className="flex flex-col gap-0.5 text-xs tabular-nums text-muted-foreground">
      {rows.map((entry, index) => (
        // The rows have no id, and they change only together.
        <li key={index}>{formatQuantity(entry.box_count)} box @ {qty(entry.content_qty, unit)} = {qty(entry.quantity, unit)}</li>
      ))}
    </ul>
  );
}

export function CountColumn({ title, className, boxes, quantity, children }: { title: string; className: string; boxes: number | undefined; quantity: string | undefined; children: ReactNode }) {
  return (
    <section role="group" aria-label={title} className={`flex min-w-0 flex-col gap-3 rounded-md border p-3 ${className}`}>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <dl className="grid grid-cols-2 gap-3 tabular-nums">
        <div><dt className="text-xs text-muted-foreground">Jumlah box</dt><dd className="text-lg font-semibold text-foreground">{boxes === undefined ? "—" : `${formatQuantity(boxes)} box`}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Jumlah isi</dt><dd className="text-lg font-semibold text-foreground">{quantity ?? "—"}</dd></div>
      </dl>
      {children}
    </section>
  );
}

function FindingRow({ form, reading, unit, index, name, label, onRemove }: Omit<CountColumnsFieldProps, "receivedQty"> & { index: number; name: string; label: string; onRemove: () => void }) {
  const error = form.formState.errors.findings?.[index];
  const lineCount = form.watch("box_lines").length;
  const effect = reading.findingRows[index]?.effect_qty;
  return (
    <div role="group" aria-label={name} className="grid grid-cols-[1fr_1fr_auto] items-start gap-2">
      {lineCount > 1 && (
        <div className="col-span-3">
          <SelectForm name={`findings.${index}.line_position`} control={form.control} label="Baris isi box" triggerClassName={COUNT_FIELD_CLASS} error={error?.line_position}
            options={Array.from({ length: lineCount }, (_line, place) => {
              const content = reading.lines?.[place]?.box_content_qty;
              return { value: place + 1, label: content === undefined ? `Baris ${place + 1}` : `Baris ${place + 1} (@ ${qty(content, unit)})` };
            })} />
        </div>
      )}
      <InputForm name={`findings.${index}.box_count`} control={form.control} label="Jumlah Box" inputMode="numeric" autoComplete="off" className={COUNT_FIELD_CLASS} error={error?.box_count} />
      <InputForm name={`findings.${index}.reject_qty`} control={form.control} label={label} inputMode="decimal" autoComplete="off"
        suffix={unit && <span className="text-xs text-muted-foreground">{unit}</span>} className={COUNT_FIELD_CLASS} error={error?.reject_qty} />
      <Button type="button" variant="ghost" size="icon" className="mt-5 max-sm:size-11" aria-label={`Hapus ${name.toLowerCase()}`} onClick={onRemove}>
        <Trash2 className="size-4" aria-hidden />
      </Button>
      {effect !== undefined && <p className="col-span-3 text-xs font-semibold tabular-nums text-foreground">= {qty(Math.abs(effect), unit)}</p>}
    </div>
  );
}
