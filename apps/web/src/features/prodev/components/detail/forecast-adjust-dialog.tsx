import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import {
    ForecastAdjustFormSchema,
    toForecastAdjustRequest,
    type ForecastAdjustFormValues,
} from "@/features/prodev/forecast-adjust-form.schema";
import { toastMessage } from "@/features/prodev/prodev.errors";
import { formatLaunchPeriod } from "@/features/prodev/prodev.labels";
import { useActionProdevProjection } from "@/features/prodev/use.projection";

export interface AdjustTarget {
    fgSlug: string;
    fgName: string;
    month: number;
    year: number;
    baseForecast: number;
    finalForecast: number;
    /** Version of the forecast row the user read (BR22). */
    version: number;
}

interface Props {
    id: string;
    target: AdjustTarget;
    onClose: () => void;
    /** The row changed under the user: the caller reloads the forecast. */
    onConflict: () => void;
}

/** Manual final forecast of one member and month. The server keeps the base and the safety (BR4, BR22). */
export function ForecastAdjustDialog({ id, target, onClose, onConflict }: Props) {
    const setErrorToast = useSetAtom(errorAtom);
    const { adjustForecast } = useActionProdevProjection();
    const form = useForm<ForecastAdjustFormValues>({
        resolver: zodResolver(ForecastAdjustFormSchema),
        defaultValues: {
            fg_slug: target.fgSlug,
            month: target.month,
            year: target.year,
            version: target.version,
            final_forecast: String(target.finalForecast),
        },
    });

    const submit = form.handleSubmit(async (values) => {
        try {
            await adjustForecast.mutateAsync({ id, body: toForecastAdjustRequest(values) });
            onClose();
        } catch (error) {
            if (error instanceof ApiClientError && error.status === 409) {
                setErrorToast({ message: error.message });
                onConflict();
                onClose();
                return;
            }
            const handled = handleApiFormError(error, form.setError, {
                onUnmappedIssue: (message) => setErrorToast({ message }),
            });
            if (!handled) setErrorToast({ message: toastMessage(error, "Gagal mengubah forecast") });
        }
    });

    const period = formatLaunchPeriod(target.month, target.year);

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Ubah forecast</DialogTitle>
                    <DialogDescription>{`${target.fgName} · ${period} · base ${target.baseForecast}`}</DialogDescription>
                </DialogHeader>
                <Form methods={form} onSubmit={submit} className="flex flex-col gap-4">
                    <InputForm
                        name="final_forecast"
                        control={form.control}
                        label="Forecast akhir"
                        inputMode="decimal"
                        autoComplete="off"
                        required
                        error={form.formState.errors.final_forecast}
                    />
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>
                            Batal
                        </Button>
                        <Button type="submit" size="sm" disabled={adjustForecast.isPending}>
                            {adjustForecast.isPending ? "Menyimpan..." : "Simpan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
