import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useFieldArray, Controller, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Save, AlertTriangle } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { handleApiFormError } from "@/lib/utils/error";
import { ApiClientError } from "@/lib/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
    RequestRMIssuanceSchema,
    type RequestRMIssuanceDTO,
} from "@erp/shared/inventory/issuance/rm/issuance.schema";
import { useFormRMIssuance, useActiveChannels, useRMIssuanceRekap } from "@/features/inventory/issuance/rm/use.issuance";
import { RmIssuancePicker } from "./rm-issuance-picker";
import { isRmIssuanceDisabledError } from "@/features/auth/rm-issuance-mode";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    presetRmSlug?: string;
    defaultPeriod: { year: number; month: number };
}

export function BulkSaveDialog({ open, onOpenChange, presetRmSlug, defaultPeriod }: Props) {
    const { saveBulk } = useFormRMIssuance();
    const { options: channels, isLoading: channelsLoading } = useActiveChannels();
    const [submitError, setSubmitError] = useState<string | null>(null);
    const hydratedKey = useRef("");

    const form = useForm<RequestRMIssuanceDTO>({
        resolver: zodResolver(RequestRMIssuanceSchema),
        defaultValues: { rm_slug: presetRmSlug ?? "", ...defaultPeriod, channels: [] },
    });

    const { fields } = useFieldArray({ control: form.control, name: "channels" });
    const rmSlug = useWatch({ control: form.control, name: "rm_slug" });
    const year = useWatch({ control: form.control, name: "year" });
    const month = useWatch({ control: form.control, name: "month" });
    const existing = useRMIssuanceRekap(
        open && rmSlug && year && month
            ? { rm_slug: rmSlug, year, month, page: 1, take: 100 }
            : undefined,
    );
    const existingRow = existing.data?.items.find((row) => row.rm_slug === rmSlug);
    const activeCodes = useMemo(
        () => new Set(channels.map((channel) => String(channel.value))),
        [channels],
    );
    const displayedChannels = useMemo(() => {
        const active = channels.map((channel) => ({
            code: String(channel.value),
            label: channel.label,
            qty: existingRow?.channels.find((item) => item.channel_code === String(channel.value))?.qty ?? 0,
            isActive: true,
        }));
        const inactive = (existingRow?.channels ?? [])
            .filter((item) => !activeCodes.has(item.channel_code))
            .map((item) => ({
                code: item.channel_code,
                label: item.channel_name,
                qty: item.qty,
                isActive: false,
            }));
        return [...active, ...inactive];
    }, [activeCodes, channels, existingRow]);

    useEffect(() => {
        if (!open) {
            hydratedKey.current = "";
            return;
        }
        form.reset({
            rm_slug: presetRmSlug ?? "",
            ...defaultPeriod,
            channels: [],
        });
        setSubmitError(null);
    }, [open, presetRmSlug, defaultPeriod, form]);

    useEffect(() => {
        if (!open || channelsLoading || existing.isLoading) return;
        if (presetRmSlug && rmSlug !== presetRmSlug) return;
        const key = [rmSlug, year, month, displayedChannels.map((item) => `${item.code}:${item.qty}`).join("|")].join(":");
        if (hydratedKey.current === key) return;
        form.reset({
            rm_slug: rmSlug,
            year,
            month,
            channels: displayedChannels.map((item) => ({ channel_code: item.code, qty: item.qty })),
        });
        hydratedKey.current = key;
    }, [channelsLoading, displayedChannels, existing.isLoading, rmSlug, form, month, open, year]);

    const onSubmit = async (body: RequestRMIssuanceDTO) => {
        setSubmitError(null);
        const changed = body.channels.filter((item, index) =>
            activeCodes.has(item.channel_code) && form.formState.dirtyFields.channels?.[index]?.qty,
        );
        if (changed.length === 0) {
            setSubmitError("Ubah minimal satu qty channel.");
            return;
        }
        try {
            await saveBulk.mutateAsync({ ...body, channels: changed });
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
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Catat Pengeluaran RM</DialogTitle>
                    <DialogDescription>
                        Entri forecasting per tipe channel untuk satu periode.
                    </DialogDescription>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Material RM</Label>
                        <Controller
                            control={form.control}
                            name="rm_slug"
                            render={({ field }) => (
                                <RmIssuancePicker value={field.value} onChange={field.onChange} disabled={!!presetRmSlug} />
                            )}
                        />
                        {form.formState.errors.rm_slug && (
                            <span className="text-xs text-destructive">{form.formState.errors.rm_slug.message}</span>
                        )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Periode</Label>
                        <div className="flex gap-2">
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
                        {(form.formState.errors.year || form.formState.errors.month) && (
                            <span className="text-xs text-destructive">Periode wajib dipilih.</span>
                        )}
                    </div>

                    <div className="flex flex-col gap-2">
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Qty Per Channel</Label>
                        {channelsLoading || existing.isLoading ? (
                            <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Memuat channel...
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 gap-2 max-h-52 overflow-auto pr-1">
                                {fields.map((field, i) => {
                                    const channel = displayedChannels[i];
                                    return (
                                    <div key={field.id} className="flex items-center gap-2">
                                        <div className="flex w-24 shrink-0 items-center gap-1">
                                            <span className="break-words text-[10px] font-bold leading-tight text-muted-foreground">
                                                {channel?.label ?? field.channel_code}
                                            </span>
                                            {channel && !channel.isActive && (
                                                <span className="rounded-full border border-border bg-muted px-1.5 py-0.5 text-[9px] font-black uppercase text-muted-foreground">
                                                    Nonaktif
                                                </span>
                                            )}
                                        </div>
                                        <Input
                                            type="number"
                                            min={0}
                                            step="0.01"
                                            disabled={channel ? !channel.isActive : true}
                                            className="h-8 text-xs"
                                            {...form.register(`channels.${i}.qty`, { valueAsNumber: true })}
                                        />
                                    </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {existing.isError && (
                        <Alert variant="destructive">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertDescription>Gagal memuat qty pengeluaran yang sudah tersimpan.</AlertDescription>
                        </Alert>
                    )}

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
                        <Button type="submit" disabled={saveBulk.isPending} className="font-bold">
                            {saveBulk.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            Simpan
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
