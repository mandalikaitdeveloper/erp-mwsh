import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import { CircleAlert, Undo2 } from "lucide-react";
import type { ResponsePurchaseRejectFollowupDTO } from "@erp/shared/purchase/po/reject-followup/reject-followup.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ApiClientError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import { formatQuantity } from "@/lib/utils";
import { setNotificationAtom } from "@/shared/store";
import { rejectFollowupFormSchema, type RejectFollowupFormValues } from "../po-reject-followup";
import { useFormRejectFollowup } from "../use.po-reject-followup";

const EMPTY: RejectFollowupFormValues = { outcome: "REPLACE", reason: "" };

export type PoRejectFollowupDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    poSlug: string;
    /** The PO version the follow-up is sent against. */
    poVersion: number;
    followup: ResponsePurchaseRejectFollowupDTO;
    unit: string | null;
    /** Reloads the PO detail after a conflict. */
    onReload: () => Promise<unknown>;
};

/** Tindak Lanjut REJECT: "minta pengganti" reopens the rejected quantity, "tutup kurang" keeps it closed (ui.md). */
export function PoRejectFollowupDialog({ open, onOpenChange, poSlug, poVersion, followup, unit, onReload }: PoRejectFollowupDialogProps) {
    const save = useFormRejectFollowup(open);
    const notify = useSetAtom(setNotificationAtom);
    const [alert, setAlert] = useState<string | null>(null);
    const [reloading, setReloading] = useState(false);
    const quantity = `${formatQuantity(followup.reject_qty)}${unit ? ` ${unit}` : ""}`;
    const form = useForm<RejectFollowupFormValues>({ resolver: zodResolver(rejectFollowupFormSchema), defaultValues: EMPTY });
    const outcome = form.watch("outcome");

    // The form starts fresh each time the dialog opens (allowed effect, FT05).
    useEffect(() => {
        if (!open) return;
        form.reset(EMPTY);
        setAlert(null);
    }, [open, form]);

    const submit = form.handleSubmit(async (values) => {
        setAlert(null);
        try {
            await save.mutateAsync({ slug: poSlug, followupSlug: followup.slug, body: { expected_version: poVersion, ...values } });
            notify({ title: "Tindak Lanjut REJECT", message: "Tindak lanjut disimpan." });
            onOpenChange(false);
        } catch (error) {
            if (!(error instanceof ApiClientError)) {
                form.setError("root", { message: "Tindak lanjut gagal disimpan. Coba lagi." });
            } else if (error.status === 409 || error.status === 403) {
                // 409: already followed up or the PO changed. 403: the API refuses this user (BR16).
                setAlert(error.message);
            } else if (!handleApiFormError(error, form.setError)) {
                form.setError("root", { message: error.message });
            }
        }
    });

    const reload = async () => {
        setReloading(true);
        try {
            await onReload();
            onOpenChange(false);
        } catch {
            setAlert("Data gagal dimuat ulang. Coba lagi.");
        } finally {
            setReloading(false);
        }
    };

    const locked = save.isPending;
    const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const choices = [
        { value: "REPLACE", label: `Minta pengganti — ${quantity} kembali menjadi Open` },
        { value: "CLOSE_SHORT", label: `Tutup kurang — PO dianggap kurang kirim ${quantity}` },
    ] as const;

    // Radio group keyboard (WAI-ARIA): arrows move and select, Space selects, only the checked option is tabbable.
    const onChoiceKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
        const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
        if (step === 0 && event.key !== " ") return;
        event.preventDefault();
        const target = step === 0 ? index : (index + step + choices.length) % choices.length;
        form.setValue("outcome", choices[target]!.value, { shouldDirty: true });
        optionRefs.current[target]?.focus();
    };

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!(locked && !next)) onOpenChange(next); }}>
            <DialogContent className="max-w-lg">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><Undo2 className="size-5 text-primary" aria-hidden /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Tindak lanjut REJECT — {followup.lot_code} · {quantity}</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">Pilih sekali. Pilihan ini tidak dapat diubah.</DialogDescription>
                    </div>
                </DialogHeader>

                {alert !== null && (
                    <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-3 text-destructive">
                        <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                        <div className="flex flex-col items-start gap-2">
                            <p className="text-sm font-bold">{alert}</p>
                            <Button type="button" variant="outline" size="sm" disabled={reloading} onClick={() => void reload()}>Muat ulang</Button>
                        </div>
                    </div>
                )}

                <Form methods={form} onSubmit={submit} noValidate className="space-y-4">
                    <div role="radiogroup" aria-label="Hasil tindak lanjut" className="flex flex-col gap-2">
                        {choices.map((choice, index) => (
                            <Button
                                key={choice.value}
                                ref={(node) => { optionRefs.current[index] = node; }}
                                tabIndex={outcome === choice.value ? 0 : -1}
                                onKeyDown={(event) => onChoiceKeyDown(event, index)}
                                type="button"
                                role="radio"
                                aria-checked={outcome === choice.value}
                                variant="outline"
                                disabled={locked}
                                className={cn("h-auto justify-start whitespace-normal text-left", outcome === choice.value && "border-primary bg-primary/10")}
                                onClick={() => form.setValue("outcome", choice.value, { shouldDirty: true })}
                            >
                                {choice.label}
                            </Button>
                        ))}
                    </div>
                    <TextareaForm control={form.control} name="reason" label="Catatan" required maxLength={500} error={form.formState.errors.reason} />
                    {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}
                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" variant="outline" disabled={locked} onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" variant="success" disabled={locked || reloading}>{locked ? "Menyimpan..." : "Simpan"}</Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
