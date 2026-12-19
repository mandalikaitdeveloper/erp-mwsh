import { useId } from "react";
import { Controller, type FieldPath, type FieldValues, type UseFormReturn } from "react-hook-form";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { sectionTitle } from "./lot-fields";

export type OutcomeOption = { value: string; label: string; disabled?: boolean };

/**
 * The three choices at the end of a check (final-decision BR4, BR12). "Cek ulang" is off when no recheck is left.
 * `releasable` false: a Release needs the release key (final-decision BR36).
 */
export const checkOutcomes = (rechecksLeft: number, releasable = true): OutcomeOption[] => [
  { value: "RECHECK", label: "Cek ulang", disabled: rechecksLeft === 0 },
  { value: "HOLD", label: "Hold" },
  { value: "RELEASED", label: "Release", disabled: !releasable },
];

type LotOutcomeFieldProps<T extends FieldValues> = {
  form: UseFormReturn<T>;
  name: FieldPath<T>;
  title: string;
  options: readonly OutcomeOption[];
  /** What the chosen option does. */
  hint?: string;
};

export function LotOutcomeField<T extends FieldValues>({ form, name, title, options, hint }: LotOutcomeFieldProps<T>) {
  const id = useId();
  const message = form.getFieldState(name, form.formState).error?.message;
  return (
    <div className="flex flex-col gap-2">
      <p id={id} className={sectionTitle}>{title}</p>
      <Controller control={form.control} name={name} render={({ field }) => (
        <RadioGroup aria-labelledby={id} aria-describedby={message ? `${id}-error` : hint ? `${id}-hint` : undefined} value={field.value} onValueChange={field.onChange}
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
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {message && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{message}</p>}
    </div>
  );
}
