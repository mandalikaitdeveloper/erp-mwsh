import { useEffect, useRef, useState } from "react";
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
    const [currentVersion, setCurrentVersion] = useState(version);
    const [isStale, setIsStale] = useState(false);
    const [isReloading, setIsReloading] = useState(false);
    const reloadRequest = useRef(0);
    const form = useForm<AmendForm>({
        resolver: zodResolver(amendSchema),
        defaultValues: { reason: "", expected_delivery_date: undefined },
    });

    useEffect(() => {
        if (open) {
            setCurrentVersion(version);
            setIsStale(false);
            setIsReloading(false);
            form.reset({ reason: "", expected_delivery_date: undefined });
        }
        reloadRequest.current += 1;
    }, [open, slug, version, form]);

    useEffect(() => () => {
        reloadRequest.current += 1;
    }, []);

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
                    if (error.status === 409) setIsStale(true);
                },
            },
        );
    });

    const reload = async () => {
        const request = ++reloadRequest.current;
        setIsReloading(true);
        try {
            const latest = await refreshAfterConflict(slug);
            if (request === reloadRequest.current) {
                setCurrentVersion(latest.version);
                form.reset({ reason: "", expected_delivery_date: undefined });
                setIsStale(false);
            }
        } catch {
            if (request === reloadRequest.current) setIsStale(true);
        } finally {
            if (request === reloadRequest.current) setIsReloading(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Amend PO</DialogTitle>
                    <DialogDescription>
                        Perubahan quantity atau harga tidak tersedia di Amend; gunakan Cancel Sisa untuk pengurangan.
                    </DialogDescription>
                </DialogHeader>
                {isStale && (
                    <div role="alert" className="rounded-md border border-warning/25 bg-warning/10 p-3 text-sm text-warning">
                        Data PO sudah berubah. Muat ulang data sebelum mencoba lagi.
                        <Button type="button" variant="outline" size="sm" className="ml-3" disabled={isReloading} onClick={() => void reload()}>
                            Muat Ulang Data
                        </Button>
                    </div>
                )}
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
