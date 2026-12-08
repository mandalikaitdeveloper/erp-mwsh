import { useFormContext, useWatch } from "react-hook-form";
import { InputForm } from "@/components/ui/form/input";
import { ItemForecastGroupField } from "@/features/item/components/item-forecast-group-field";
import type { FgBuilderFormValues } from "../builder.schema";

interface FgBuilderStepForecastProps {
  /** The name of the group the item holds now, for the label before the group list has it. */
  storedGroupName?: string;
  /** The stored version of the loaded group is not loaded yet. */
  locked: boolean;
  /** The editor picked or cleared a group: the form keeps its name for Tinjau. */
  onPickGroup: (name: string | undefined) => void;
}

/** Step Forecast: Grup Forecast, Peran, Z value, Lead time, and Safety % (BR12, AC16, AC19b). Shown only with both forecast keys. */
export function FgBuilderStepForecast({ storedGroupName, locked, onPickGroup }: FgBuilderStepForecastProps) {
  const form = useFormContext<FgBuilderFormValues>();
  const group = useWatch({ control: form.control, name: "forecast.group" });
  const errors = form.formState.errors.forecast?.group;

  return (
    <section aria-label="Forecast" className="grid grid-cols-1 gap-4">
      <ItemForecastGroupField
        value={group ?? null}
        storedName={storedGroupName}
        locked={locked}
        error={errors?.id?.message ?? errors?.version?.message}
        roleError={errors?.role?.message}
        onChange={(next, name) => {
          form.setValue("forecast.group", next, { shouldDirty: true });
          form.clearErrors("forecast.group");
          onPickGroup(name);
        }}
        onReloaded={(version) => {
          const current = form.getValues("forecast.group");
          if (current) form.setValue("forecast.group", { ...current, version }, { shouldDirty: true });
          form.clearErrors("forecast.group");
        }}
      />
      <InputForm name="forecast.z_value" control={form.control} label="Z value" inputMode="decimal" />
      <InputForm name="forecast.lead_time" control={form.control} label="Lead time (hari)" inputMode="numeric" />
      <InputForm name="forecast.safety_percentage" control={form.control} label="Safety %" inputMode="decimal" />
    </section>
  );
}
