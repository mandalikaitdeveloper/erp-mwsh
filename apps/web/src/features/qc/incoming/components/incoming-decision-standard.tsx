import type { Control } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Label } from "@/components/ui/label";
import type { DecisionStandard } from "../incoming-decision-plans";
import type { DecisionValues } from "../incoming-decision-forms";
import { SamplingStandardCombobox, type StandardSearch } from "./incoming-sampling-standard-combobox";

// ui.md → Keputusan Kualitas: version, per lot, plan refresh. The reason holds at most 500 characters (BR13).
const REASON_LABEL = "Alasan memakai standar ini";
const REASON_MAX = 500;
// README → Coverage C10: "Riwayat" shows the free reason to every Incoming reader.
const REASON_HINT = "Alasan tampil di Riwayat. Jangan isi data pribadi.";
const labelClass = "text-[10px] font-extrabold uppercase text-muted-foreground";

type Choice = {
  control: Control<DecisionValues>;
  defaultStandard: DecisionStandard;
  value: string;
  selectedName?: string;
  disabled: boolean;
  readFailed: boolean;
  search: StandardSearch;
  onRetry: () => void;
  onChange: (standard: string) => void;
};

type ReasonFieldProps = {
  name: "standard_reason" | `rows.${number}.standard_reason`;
  hintId: string;
  control: Control<DecisionValues>;
  disabled: boolean;
};

function ReasonField({ name, hintId, control, disabled }: ReasonFieldProps) {
  return (
    <div>
      <InputForm name={name} control={control} label={REASON_LABEL} maxLength={REASON_MAX} required disabled={disabled} aria-describedby={hintId} />
      <p id={hintId} className="mt-1 text-xs text-muted-foreground">{REASON_HINT}</p>
    </div>
  );
}

type PlanReadErrorProps = { onRetry: () => void };

function PlanReadError({ onRetry }: PlanReadErrorProps) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
      Rencana sampling gagal dimuat.
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>Coba Lagi</Button>
    </div>
  );
}

type DecisionStandardFieldProps = Omit<Choice, "defaultStandard"> & {
  canChoose: boolean;
  defaultStandard: DecisionStandard | null;
  noStandard: boolean;
  /** The read of a dialog choice runs, and no lot line shows its busy state (DS-M04, FU04). */
  loading: boolean;
};

/** The dialog version: a combobox with qc:incoming:sampling-choose, else plain text (AC15). */
export function DecisionStandardField({ canChoose, defaultStandard, noStandard, loading, ...choice }: DecisionStandardFieldProps) {
  if (!defaultStandard) return noStandard ? <p className="text-sm text-muted-foreground">Standar sampling belum terbit</p> : null;
  if (!canChoose) return <p className="text-sm">{`Standar sampling: ${defaultStandard.name} (Default)`}</p>;
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border p-3">
      <Label htmlFor="decision-standard" className={labelClass}>Standar sampling</Label>
      <SamplingStandardCombobox id="decision-standard" label="Standar sampling" defaultStandard={defaultStandard} value={choice.value}
        selectedName={choice.selectedName} disabled={choice.disabled} search={choice.search} onChange={choice.onChange} />
      {loading && <p role="status" className="text-xs text-muted-foreground">Memuat rencana sampling...</p>}
      {choice.readFailed && <PlanReadError onRetry={choice.onRetry} />}
      {choice.value !== "" && (
        <ReasonField name="standard_reason" hintId="decision-standard-reason-hint" control={choice.control} disabled={choice.disabled} />
      )}
    </div>
  );
}

type LotStandardFieldProps = Choice & {
  index: number;
  lotSlug: string;
  lotCode: string;
  /** null: the lot follows the dialog choice; "": the lot keeps the default on its own (BR12). */
  own: string | null;
  open: boolean;
  onOpen: () => void;
  onReset: () => void;
};

/** "Ubah standar": the same combobox and a reason for one lot; "Pakai standar dialog" returns the lot to the dialog choice. */
export function LotStandardField({ index, lotSlug, lotCode, own, open, onOpen, onReset, ...choice }: LotStandardFieldProps) {
  if (own === null && !open) {
    return (
      <Button type="button" variant="link" size="sm" className="h-auto w-fit px-0 text-xs" disabled={choice.disabled} onClick={onOpen}>
        Ubah standar
      </Button>
    );
  }
  const id = `decision-standard-${lotSlug}`;
  return (
    <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id} className={labelClass}>Standar sampling lot</Label>
        <Button type="button" variant="link" size="sm" className="h-auto px-0 text-xs" disabled={choice.disabled} onClick={onReset}>
          Pakai standar dialog
        </Button>
      </div>
      <SamplingStandardCombobox id={id} label={`Standar sampling ${lotCode}`} defaultStandard={choice.defaultStandard}
        value={own ?? choice.value} selectedName={choice.selectedName} disabled={choice.disabled} search={choice.search}
        onChange={choice.onChange} />
      {choice.readFailed && <PlanReadError onRetry={choice.onRetry} />}
      {own !== null && own !== "" && (
        <ReasonField name={`rows.${index}.standard_reason`} hintId={`${id}-reason-hint`} control={choice.control} disabled={choice.disabled} />
      )}
    </div>
  );
}
