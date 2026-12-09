import { useEffect, useMemo, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Lock, LockOpen, AlertTriangle } from "lucide-react";
import { Form } from "@/components/ui/form/main";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { SelectFilter } from "@/components/ui/form/select";
import { handleApiFormError } from "@/lib/utils/error";
import { ApiClientError } from "@/lib/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
    RequestRMIssuanceLockSchema,
    type RequestRMIssuanceLockDTO,
} from "@erp/shared/inventory/issuance/rm/issuance.schema";
import { useActionRMIssuance, useActiveChannels } from "@/features/inventory/issuance/rm/use.issuance";
import { RmIssuancePicker } from "./rm-issuance-picker";
import { isRmIssuanceDisabledError } from "@/features/auth/rm-issuance-mode";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    presetRmSlug?: string;
    defaultPeriod: { year: number; month: number };
    defaultChannelCode?: string;
}

export function LockDialog({ open, onOpenChange, presetRmSlug, defaultPeriod, defaultChannelCode }: Props) {
    const { lock } = useActionRMIssuance();
    const { options: channels, isLoading: channelsLoading } = useActiveChannels();
    const [submitError, setSubmitError] = useState<string | null>(null);

    const form = useForm<RequestRMIssuanceLockDTO>({
        resolver: zodResolver(RequestRMIssuanceLockSchema),
        defaultValues: { rm_slug: "", ...defaultPeriod, channel_code: defaultChannelCode, action: "lock" },
    });

    const action = form.watch("action");

    useEffect(() => {
        if (!open) return;
        form.reset({ rm_slug: presetRmSlug ?? "", ...defaultPeriod, channel_code: defaultChannelCode, action: "lock" });
        setSubmitError(null);
    }, [open, presetRmSlug, defaultPeriod, defaultChannelCode, form]);

    const channelOptions = useMemo(
        () => [{ value: "", label: "Semua Channel (period-wide)" }, ...channels],
        [channels],
    );

    const onSubmit = async (values: RequestRMIssuanceLockDTO) => {
        setSubmitError(null);
        try {
            await lock.mutateAsync(values);
            onOpenChange(false);
        } catch (e) {
            // BR3, AC28: FG Forecast turned active. The hook turned the flag false; the page shows the info page.
            if (isRmIssuanceDisabledError(e)) {
                onOpenChange(false);
                return;
            }
            const handled = handleApiFormError(e, form.setError);
            if (!handled) {
                setSubmitError(e instanceof ApiClientError ? e.message : "Terjadi kesalahan");
            }
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Kunci / Buka Kunci Pengeluaran</DialogTitle>
                    <DialogDescription>
                        Kunci satu baris (pilih channel) atau seluruh periode (semua channel).
                    </DialogDescription>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Material RM</Label>
                        <Controller
                            control={form.control}
                            name="rm_slug"
                            render={({ field }) => <RmIssuancePicker value={field.value} onChange={field.onChange} disabled={!!presetRmSlug} />}
                        />
                        {form.formState.errors.rm_slug && (
                            <span className="text-xs text-destructive">{form.formState.errors.rm_slug.message}</span>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1.5">
                            <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Periode</Label>
                            <Controller
                                control={form.control}
                                name="month"
                                render={({ field }) => (
                                    <MonthPicker
                                        max={latestClosedPeriod()}
                                        value={{ month: field.value ?? defaultPeriod.month, year: form.getValues("year") ?? defaultPeriod.year }}
                                        onChange={({ month, year }) => {
                                            field.onChange(month);
                                            form.setValue("year", year);
                                        }}
                                    />
                                )}
                            />
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Channel</Label>
                            <Controller
                                control={form.control}
                                name="channel_code"
                                render={({ field }) => (
                                    <SelectFilter
                                        value={field.value ?? ""}
                                        onChange={(v) => field.onChange(v ? String(v) : undefined)}
                                        options={channelOptions}
                                        placeholder="Semua Channel"
                                        disabled={channelsLoading}
                                    />
                                )}
                            />
                        </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Aksi</Label>
                        <div className="flex gap-2">
                            <Button
                                type="button"
                                variant={action === "lock" ? "default" : "outline"}
                                size="sm"
                                className="h-9 text-xs font-bold"
                                onClick={() => form.setValue("action", "lock")}
                            >
                                <Lock className="h-3.5 w-3.5 mr-1" /> Kunci
                            </Button>
                            <Button
                                type="button"
                                variant={action === "unlock" ? "default" : "outline"}
                                size="sm"
                                className="h-9 text-xs font-bold"
                                onClick={() => form.setValue("action", "unlock")}
                            >
                                <LockOpen className="h-3.5 w-3.5 mr-1" /> Buka Kunci
                            </Button>
                        </div>
                    </div>

                    {submitError && (
                        <Alert variant="destructive">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertDescription>{submitError}</AlertDescription>
                        </Alert>
                    )}

                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Button type="submit" disabled={lock.isPending} className="font-bold">
                            {lock.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Terapkan
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
