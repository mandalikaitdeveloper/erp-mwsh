import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useSetAtom } from "jotai";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { TextareaForm } from "@/components/ui/form/text.area";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { useActionPurchaseOrder } from "../../use.po";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";

const amendSchema = z.object({
    reason: z.string().trim().min(1, "Alasan amend wajib diisi"),
    expected_delivery_date: z.string().optional(),
});
type AmendForm = z.infer<typeof amendSchema>;

export function AmendDialog({
    open,
    onOpenChange,
    slug,
    version,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    slug: string;
    version: number;
}) {
    const { amend, refreshAfterConflict } = useActionPurchaseOrder();
    const setError = useSetAtom(errorAtom);
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug, version, refreshAfterConflict });
    const form = useForm<AmendForm>({
        resolver: zodResolver(amendSchema),
        defaultValues: { reason: "", expected_delivery_date: undefined },
    });

    useEffect(() => {
        if (open) {
            form.reset({ reason: "", expected_delivery_date: undefined });
        }
    }, [open, form]);

    const submit = form.handleSubmit((values) => {
        amend.mutate(
            {
                slug,
                body: {
                    expected_version: currentVersion,
                    reason: values.reason.trim(),
                    expected_delivery_date: values.expected_delivery_date || null,
                },
            },
            {
                onSuccess: () => onOpenChange(false),
                onError: (error) => {
                    handleApiFormError(error, form.setError, {
                        onUnmappedIssue: (message) => setError({ message }),
                    });
                    if (error.status === 409) markStale();
                },
            },
        );
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Amend PO</DialogTitle>
                    <DialogDescription>
                        Perubahan quantity atau harga tidak tersedia di Amend; gunakan Cancel Sisa untuk pengurangan.
                    </DialogDescription>
                </DialogHeader>
                {isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().then(() => form.reset({ reason: "", expected_delivery_date: undefined })).catch(() => undefined)} />}
                <Form methods={form} onSubmit={submit} className="flex flex-col gap-4">
                    <TextareaForm
                        name="reason"
                        control={form.control}
                        label="Alasan Perubahan"
                        placeholder="Alasan perubahan..."
                        error={form.formState.errors.reason}
                        maxLength={500}
                    />
                    <DatePickerForm
                        name="expected_delivery_date"
                        control={form.control}
                        label="Perkiraan Pengiriman"
                        clearable
                    />
                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Button type="submit" size="sm" disabled={amend.isPending || isReloading}>
                            {amend.isPending ? "Memproses..." : "Simpan Amend"}
                        </Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
