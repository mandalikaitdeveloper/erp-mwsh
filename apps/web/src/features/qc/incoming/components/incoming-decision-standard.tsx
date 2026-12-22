import type { UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Label } from "@/components/ui/label";
import type { DecisionFormValues } from "../incoming-decision-forms";
import type { DecisionStandard } from "../incoming-decision-plans";
import { SamplingStandardCombobox, type StandardSearch } from "./incoming-sampling-standard-combobox";

// ui.md → D6: the sampling version belongs to the shown lot. The reason holds at most 500 characters (BR13).
const REASON_MAX = 500;
// README → Coverage C10: "Riwayat" shows the free reason to every Incoming reader.
const REASON_HINT = "Alasan tampil di Riwayat. Jangan isi data pribadi.";

type DecisionStandardFieldProps = {
  form: UseFormReturn<DecisionFormValues>;
  /** The visual test, or one special test card with its own reason (special-test ui.md → Standar). */
  id: string;
  label: string;
  reasonName: "standard_reason" | `special_tests.${number}.sampling_reason`;
  /** What the combobox shows: its value, its default entry, and the name of a chosen value. */
  picker: { value: string; defaultStandard: DecisionStandard; selectedName?: string | undefined };
  /** A version other than the default: it needs its reason. */
  chosen: boolean;
  loading: boolean;
  readFailed: boolean;
  onChoose: (standard: string) => void;
  onRetry: () => void;
  open: boolean;
  onOpen: () => void;
  disabled: boolean;
  search: StandardSearch;
};

/** "Ubah Standar": the published versions and the reason of a version other than the default. */
export function DecisionStandardField({
  form, id, label, reasonName, picker, chosen, loading, readFailed, onChoose, onRetry, open, onOpen, disabled, search,
}: DecisionStandardFieldProps) {
  if (!open) {
    return <Button type="button" variant="link" size="sm" className="h-auto w-fit px-0 text-xs max-sm:h-11" disabled={disabled} onClick={onOpen}>Ubah Standar</Button>;
  }
  const hintId = `${id}-reason-hint`;
  return (
    <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-3">
      <Label htmlFor={id} className="text-[10px] font-extrabold uppercase text-muted-foreground">Standar sampling</Label>
      <SamplingStandardCombobox id={id} label={label} defaultStandard={picker.defaultStandard} value={picker.value}
        selectedName={picker.selectedName} disabled={disabled || loading} search={search} onChange={onChoose} />
      {readFailed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
          Rencana sampling gagal dimuat.
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>Coba Lagi</Button>
        </div>
      )}
      {chosen && (
        <div>
          <InputForm name={reasonName} control={form.control} label="Alasan memakai standar ini" maxLength={REASON_MAX} required
            disabled={disabled || loading} aria-describedby={hintId} />
          <p id={hintId} className="mt-1 text-xs text-muted-foreground">{REASON_HINT}</p>
        </div>
      )}
    </div>
  );
}
