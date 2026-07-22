import { useEffect, useMemo, useState } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Save } from "lucide-react";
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
import { handleApiFormError } from "@/lib/utils/error";
import {
    RequestIssuanceBulkSchema,
    type RequestIssuanceBulkDTO,
} from "@erp/shared/inventory/fg/issuance/issuance.schema";
import { useFormIssuance, useActiveChannels } from "../../use.issuance";
import { FgPicker } from "./fg-picker";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    presetFgSlug?: string;
}

const nowPeriod = () => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
};

export function BulkSaveDialog({ open, onOpenChange, presetFgSlug }: Props) {
    const { saveBulk } = useFormIssuance();
    const { options: channels, isLoading: channelsLoading } = useActiveChannels();
    const [submitError, setSubmitError] = useState<string | null>(null);

    const form = useForm<RequestIssuanceBulkDTO>({
        resolver: zodResolver(RequestIssuanceBulkSchema),
        defaultValues: { fg_slug: "", ...nowPeriod(), items: [] },
    });

    const { fields } = useFieldArray({ control: form.control, name: "items" });

    useEffect(() => {
        if (!open) return;
        form.reset({
            fg_slug: presetFgSlug ?? "",
            ...nowPeriod(),
            items: channels.map((c) => ({ channel_code: String(c.value), qty: 0 })),
        });
        setSubmitError(null);
    }, [open, presetFgSlug, channels, form]);

    const period = useMemo(nowPeriod, []);

    const onSubmit = async (body: RequestIssuanceBulkDTO) => {
        setSubmitError(null);
        const filled = body.items.filter((i) => i.qty > 0);
        if (filled.length === 0) {
            setSubmitError("Isi minimal satu qty channel > 0.");
            return;
        }
        try {
            await saveBulk.mutateAsync({ ...body, items: filled });
            onOpenChange(false);
        } catch (e) {
            handleApiFormError(e, form.setError);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Catat Pengeluaran FG</DialogTitle>
                    <DialogDescription>
                        Entri forecasting per tipe channel untuk satu periode.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                        <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Produk FG</Label>
                        <Controller
                            control={form.control}
                            name="fg_slug"
                            render={({ field }) => (
                                <FgPicker value={field.value} onChange={field.onChange} />
                            )}
                        />
                        {form.formState.errors.fg_slug && (
                            <span className="text-xs text-destructive">{form.formState.errors.fg_slug.message}</span>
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
                                        value={{ month: field.value ?? period.month, year: form.getValues("year") ?? period.year }}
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
                        {channelsLoading ? (
                            <div className="flex items-center gap-2 text-[10px] text-slate-400">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Memuat channel...
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 gap-2 max-h-52 overflow-auto pr-1">
                                {fields.map((field, i) => (
                                    <div key={field.id} className="flex items-center gap-2">
                                        <span className="text-[10px] font-bold text-muted-foreground w-24 truncate">
                                            {channels.find((c) => c.value === field.channel_code)?.label ?? field.channel_code}
                                        </span>
                                        <Input
                                            type="number"
                                            min={0}
                                            className="h-8 text-xs"
                                            {...form.register(`items.${i}.qty`, { valueAsNumber: true })}
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {submitError && (
                        <span className="text-xs text-destructive">{submitError}</span>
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
                </form>
            </DialogContent>
        </Dialog>
    );
}
