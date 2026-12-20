import type { UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Label } from "@/components/ui/label";
import type { DecisionFormValues } from "../incoming-decision-forms";
import type { IncomingDecisionForm } from "../use.incoming-decision-form";
import { SamplingStandardCombobox, type StandardSearch } from "./incoming-sampling-standard-combobox";

// ui.md → D6: the sampling version belongs to the shown lot. The reason holds at most 500 characters (BR13).
const REASON_MAX = 500;
// README → Coverage C10: "Riwayat" shows the free reason to every Incoming reader.
const REASON_HINT = "Alasan tampil di Riwayat. Jangan isi data pribadi.";
const HINT_ID = "decision-standard-reason-hint";

type DecisionStandardFieldProps = {
  form: UseFormReturn<DecisionFormValues>;
  standard: IncomingDecisionForm["standard"];
  open: boolean;
  onOpen: () => void;
  disabled: boolean;
  search: StandardSearch;
};

/** "Ubah Standar": the published versions and the reason of a version other than the default. */
export function DecisionStandardField({ form, standard, open, onOpen, disabled, search }: DecisionStandardFieldProps) {
  if (!standard.defaultStandard) return null;
  if (!open) {
    return <Button type="button" variant="link" size="sm" className="h-auto w-fit px-0 text-xs max-sm:h-11" disabled={disabled} onClick={onOpen}>Ubah Standar</Button>;
  }
  return (
    <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-3">
      <Label htmlFor="decision-standard" className="text-[10px] font-extrabold uppercase text-muted-foreground">Standar sampling</Label>
      <SamplingStandardCombobox id="decision-standard" label="Standar sampling" defaultStandard={standard.defaultStandard} value={standard.value}
        selectedName={standard.selectedName} disabled={disabled || standard.loading} search={search} onChange={standard.choose} />
      {standard.readFailed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
          Rencana sampling gagal dimuat.
          <Button type="button" variant="outline" size="sm" onClick={standard.retry}>Coba Lagi</Button>
        </div>
      )}
      {standard.value !== "" && (
        <div>
          <InputForm name="standard_reason" control={form.control} label="Alasan memakai standar ini" maxLength={REASON_MAX} required
            disabled={disabled || standard.loading} aria-describedby={HINT_ID} />
          <p id={HINT_ID} className="mt-1 text-xs text-muted-foreground">{REASON_HINT}</p>
        </div>
      )}
    </div>
  );
}
