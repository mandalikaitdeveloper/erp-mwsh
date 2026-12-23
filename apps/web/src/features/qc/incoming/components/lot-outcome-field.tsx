import { useId } from "react";
import { Controller, type FieldPath, type FieldValues, type UseFormReturn } from "react-hook-form";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { sectionTitle } from "./lot-fields";

export type OutcomeOption = { value: string; label: string; disabled?: boolean };

/** "Sortir 100%" and "Hitung 100%" are a HOLD with an order (full-inspection BR2), so this value is only a radio: no request has it. */
const FULL_INSPECTION = "FULL_INSPECTION";

type CheckOutcomeOptions = {
  /** The name of the full inspection of this check. Without it the check offers none (full-inspection BR4). */
  fullInspection?: string | undefined;
  /** "Cek ulang" is off for these numbers (full-inspection BR15). */
  recheckRefused?: boolean;
};

/**
 * The choices at the end of a check (final-decision BR4, BR12; full-inspection BR1). "Cek ulang" is off when no recheck is left.
 * `releasable` false: a Release needs the release key (final-decision BR36).
 */
export const checkOutcomes = (rechecksLeft: number, releasable = true, { fullInspection, recheckRefused = false }: CheckOutcomeOptions = {}): OutcomeOption[] => [
  { value: "RECHECK", label: "Cek ulang", disabled: rechecksLeft === 0 || recheckRefused },
  ...(fullInspection ? [{ value: FULL_INSPECTION, label: fullInspection }] : []),
  { value: "HOLD", label: "Hold" },
  { value: "RELEASED", label: "Release", disabled: !releasable },
];

type LotOutcomeFieldProps<T extends FieldValues> = {
  form: UseFormReturn<T>;
  name: FieldPath<T>;
  title: string;
  options: readonly OutcomeOption[];
  /** The field that turns a HOLD into the full inspection. Every other option sets it to false. */
  fullInspection?: { chosen: boolean; onChange: (chosen: boolean) => void };
  /** What the chosen option does. */
  hint?: string;
  /** Why an option is off. */
  note?: string | null;
};

export function LotOutcomeField<T extends FieldValues>({ form, name, title, options, fullInspection, hint, note }: LotOutcomeFieldProps<T>) {
  const id = useId();
  const message = form.getFieldState(name, form.formState).error?.message;
  // The refusal of the save can be the same text.
  const shownNote = note && note !== message ? note : null;
  const describedBy = [message ? `${id}-error` : hint && `${id}-hint`, shownNote && `${id}-note`].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-2">
      <p id={id} className={sectionTitle}>{title}</p>
      <Controller control={form.control} name={name} render={({ field }) => (
        <RadioGroup aria-labelledby={id} aria-describedby={describedBy || undefined}
          value={field.value === "HOLD" && fullInspection?.chosen ? FULL_INSPECTION : field.value}
          onValueChange={(picked) => {
            fullInspection?.onChange(picked === FULL_INSPECTION);
            field.onChange(picked === FULL_INSPECTION ? "HOLD" : picked);
          }}
          className="flex flex-wrap gap-x-6 gap-y-2">
          {options.map((option) => (
            <div key={option.value} className="flex items-center gap-2 max-sm:min-h-11">
              {/* `peer` lets the Label dim with an option that is off, such as "Tolak seluruh lot" without a batch (BR43). */}
              <RadioGroupItem id={`${id}-${option.value}`} className="peer" value={option.value} disabled={option.disabled} aria-invalid={message ? true : undefined} />
              <Label htmlFor={`${id}-${option.value}`} className="text-sm font-medium">{option.label}</Label>
            </div>
          ))}
        </RadioGroup>
      )} />
      {shownNote && <p id={`${id}-note`} className="text-xs text-muted-foreground">{shownNote}</p>}
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {message && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{message}</p>}
    </div>
  );
}
