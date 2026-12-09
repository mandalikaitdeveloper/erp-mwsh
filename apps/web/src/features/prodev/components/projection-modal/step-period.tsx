import { useFormContext, useWatch } from "react-hook-form";
import { InputForm } from "@/components/ui/form/input";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { memberKey, type ProjectionFormValues } from "@/features/prodev/projection-form.schema";
import { formatPlanRange } from "@/features/prodev/prodev.labels";

interface Props {
    referenceGroupName: string;
}

/** Step 4: the launch month, the horizon, the plan range, and a summary of what "Simpan" sends. */
export function StepPeriod({ referenceGroupName }: Props) {
    const { control, setValue, formState } = useFormContext<ProjectionFormValues>();
    const [groupMode, groupName, adoptGroupName, launchMonth, launchYear, horizon, members] = useWatch({
        control,
        name: ["group_mode", "group_name", "adopt_group_name", "launch_month", "launch_year", "horizon", "members"],
    });
    const taking = members.filter((member) => member.included);
    const periodError = formState.errors.launch_month ?? formState.errors.launch_year;

    return (
        <div className="flex flex-col gap-5">
            <div className="grid gap-4 md:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Bulan launch</span>
                    <MonthPicker
                        value={{ month: launchMonth, year: launchYear }}
                        onChange={({ month, year }) => {
                            setValue("launch_month", month, { shouldDirty: true, shouldValidate: true });
                            setValue("launch_year", year, { shouldDirty: true, shouldValidate: true });
                        }}
                    />
                    {periodError?.message && (
                        <p role="alert" className="text-xs text-destructive">
                            {periodError.message}
                        </p>
                    )}
                </div>
                <InputForm
                    name="horizon"
                    control={control}
                    type="number"
                    min={1}
                    max={12}
                    label="Horizon (bulan)"
                    required
                    error={formState.errors.horizon}
                />
            </div>
            <p className="text-sm text-muted-foreground">{`Rencana: ${formatPlanRange(launchMonth, launchYear, horizon)}`}</p>
            <section aria-label="Ringkasan" className="flex flex-col gap-2 rounded-md border border-border p-4">
                <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">Ringkasan</h3>
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
                    <dt className="text-muted-foreground">Grup</dt>
                    <dd className="font-medium">{(groupMode === "ADOPT" ? adoptGroupName : groupName).trim()}</dd>
                    <dt className="text-muted-foreground">Referensi</dt>
                    <dd className="font-medium">{referenceGroupName}</dd>
                    <dt className="text-muted-foreground">Jumlah FG</dt>
                    <dd className="font-medium tabular-nums">{taking.length}</dd>
                    {taking.map((member) => (
                        <div key={memberKey(member)} className="contents">
                            <dt className="text-muted-foreground">{member.fg_code || member.fg_name}</dt>
                            <dd className="tabular-nums">{`${member.bom.length} baris BOM`}</dd>
                        </div>
                    ))}
                </dl>
            </section>
        </div>
    );
}
