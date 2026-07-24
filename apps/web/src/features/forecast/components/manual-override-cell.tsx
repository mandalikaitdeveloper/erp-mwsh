import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useFormForecastManualUpdate, useActionResetForecast } from "../use.forecast";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Props = { fg_id: string; month: ResponseForecastDTO["monthly_data"][number] };

export function ManualOverrideCell({ fg_id, month }: Props) {
    const manualUpdate = useFormForecastManualUpdate();
    const finalFc = month.final_forecast ?? 0;
    const [value, setValue] = useState(() => String(Math.round(finalFc)));
    const locked = month.status === "FINALIZED";

    if (!month.is_actionable) return <span>{finalFc.toFixed(0)}</span>;
    if (locked) return <span className="text-zinc-400" title="Periode sudah di-finalize">{finalFc.toFixed(0)}</span>;

    const commit = () => {
        const parsed = Number(value);
        if (!Number.isFinite(parsed) || parsed < 0 || Math.round(parsed) === Math.round(finalFc)) {
            setValue(String(Math.round(finalFc)));
            return;
        }
        manualUpdate.mutate({ fg_id, month: month.month, year: month.year, final_forecast: parsed });
    };

    return (
        <Can perm={PERMISSIONS.forecast.adjust} fallback={<span>{finalFc.toFixed(0)}</span>}>
            <Input
                type="number" min={0} value={value}
                onChange={(e) => setValue(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                disabled={manualUpdate.isPending}
                className="h-8 w-28 text-right"
            />
        </Can>
    );
}

export function ResetForecastButton({ fg_id }: { fg_id: string }) {
    const reset = useActionResetForecast();
    return (
        <Can perm={PERMISSIONS.forecast.adjust}>
            <Button
                variant="ghost" size="sm"
                disabled={reset.isPending}
                onClick={() => {
                    if (confirm("Reset seluruh data forecast untuk FG ini?")) reset.mutate(fg_id);
                }}
            >
                Reset
            </Button>
        </Can>
    );
}
