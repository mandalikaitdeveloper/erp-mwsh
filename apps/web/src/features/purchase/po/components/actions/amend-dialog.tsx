import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
                    items: [],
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
                <form onSubmit={submit} className="flex flex-col gap-4">
                    <div>
                        <Label htmlFor="amend-reason">Alasan</Label>
                        <Textarea id="amend-reason" {...form.register("reason")} placeholder="Alasan perubahan..." />
                        {form.formState.errors.reason && (
                            <p className="text-xs text-destructive">{form.formState.errors.reason.message}</p>
                        )}
                    </div>
                    <div>
                        <Label htmlFor="amend-date">Perkiraan Pengiriman (opsional)</Label>
                        <Input id="amend-date" type="date" {...form.register("expected_delivery_date")} />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Button type="submit" size="sm" disabled={amend.isPending}>
                            {amend.isPending ? "Memproses..." : "Simpan Amend"}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
