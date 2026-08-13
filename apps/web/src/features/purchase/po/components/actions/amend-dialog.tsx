import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { TextareaForm } from "@/components/ui/form/text.area";
import { handleApiFormError } from "@/lib/utils/error";
import { useActionPurchaseOrder } from "../../use.po";

const amendSchema = z.object({
    reason: z.string().trim().min(1, "Alasan amend wajib diisi"),
    expected_delivery_date: z.string().optional(),
    notes: z.string().optional(),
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
    const { amend } = useActionPurchaseOrder();
    const form = useForm<AmendForm>({
        resolver: zodResolver(amendSchema),
        defaultValues: { reason: "", expected_delivery_date: undefined, notes: undefined },
    });

    useEffect(() => {
        if (open) form.reset({ reason: "", expected_delivery_date: undefined, notes: undefined });
    }, [open, form]);

    const submit = form.handleSubmit((values) => {
        amend.mutate(
            {
                slug,
                body: {
                    expected_version: version,
                    reason: values.reason.trim(),
                    expected_delivery_date: values.expected_delivery_date || null,
                    notes: values.notes || null,
                },
            },
            {
                onSuccess: () => onOpenChange(false),
                onError: (error) => handleApiFormError(error, form.setError),
            },
        );
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Amend PO</DialogTitle>
                    <DialogDescription>
                        Ubah detail PO yang sudah dipublish dengan alasan wajib.
                        Pengurangan qty dilakukan lewat Cancel, bukan amend.
                    </DialogDescription>
                </DialogHeader>
                <Form methods={form} onSubmit={submit} className="flex flex-col gap-4">
                    <TextareaForm
                        name="reason"
                        control={form.control}
                        label="Alasan"
                        placeholder="Alasan perubahan..."
                        error={form.formState.errors.reason}
                        maxLength={500}
                    />
                    <DatePickerForm
                        name="expected_delivery_date"
                        control={form.control}
                        label="Perkiraan Pengiriman (opsional)"
                    />
                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Button type="submit" size="sm" disabled={amend.isPending}>
                            {amend.isPending ? "Memproses..." : "Simpan Amend"}
                        </Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
