import { useFormContext } from "react-hook-form";
import type { FGBuilderFormValues } from "../builder.schema";
import { FGFormSection } from "../../components/form/fg-form-section";
import { ForecastGroupFields } from "../../components/form/forecast-group-fields";

export function StepForecast() {
    const form = useFormContext<FGBuilderFormValues>();
    const errors = form.formState.errors.fg?.forecast_group;
    return <FGFormSection title="Forecast Grouping" description="Hubungkan produk ke grup forecast dan tentukan perannya.">
        <ForecastGroupFields value={form.watch("fg.forecast_group")} eligible={form.watch("fg.status") !== "PENDING"} onChange={value => {
            form.setValue("fg.forecast_group", value, { shouldDirty: true });
            form.clearErrors("fg.forecast_group");
        }} errors={{ id: errors?.id?.message, version: errors?.version?.message, role: errors?.role?.message, mirror_source_fg_slug: errors?.mirror_source_fg_slug?.message }} />
    </FGFormSection>;
}
