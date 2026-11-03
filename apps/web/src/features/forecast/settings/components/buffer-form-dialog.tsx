import { useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { useFormForecastBuffer } from "@/features/forecast/rm/use.buffer";
import {
    BufferFormSchema,
    toBufferRequest,
    type BufferFormValues,
} from "@/features/forecast/settings/buffer-form.schema";
import type { ResponseRmForecastBufferDTO } from "@erp/shared/forecast/rm/buffer.schema";

interface BufferFormDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initialData?: ResponseRmForecastBufferDTO | null;
}

const DEFAULT_VALUES: BufferFormValues = { name: "", percentage: "", is_active: false };

const toFormValues = (buffer: ResponseRmForecastBufferDTO): BufferFormValues => ({
    name: buffer.name,
    // Decimal comma, like the table.
    percentage: String(buffer.percentage).replace(".", ","),
    is_active: buffer.is_active,
});

export function BufferFormDialog({ open, onOpenChange, initialData }: BufferFormDialogProps) {
    const { create, update } = useFormForecastBuffer();
    const setError = useSetAtom(errorAtom);
    const isPending = create.isPending || update.isPending;
    const sessionRef = useRef(0);
    const isEdit = Boolean(initialData);

    const form = useForm<BufferFormValues>({
        resolver: zodResolver(BufferFormSchema),
        defaultValues: DEFAULT_VALUES,
    });

    useEffect(() => {
        if (!open) return;
        sessionRef.current += 1;
        form.reset(initialData ? toFormValues(initialData) : DEFAULT_VALUES);
    }, [open, initialData, form]);

    const handleOpenChange = (nextOpen: boolean) => {
        if (isPending) return;
        onOpenChange(nextOpen);
    };

    const onSubmit = async (values: BufferFormValues) => {
        const submitSession = sessionRef.current;
        try {
            const body = toBufferRequest(values);
            if (initialData) {
                await update.mutateAsync({ id: initialData.id, body });
            } else {
                await create.mutateAsync(body);
            }
            if (sessionRef.current === submitSession) onOpenChange(false);
        } catch (err: unknown) {
            if (!(err instanceof ApiClientError)) {
                form.setError("root", { type: "server", message: "Terjadi kesalahan" });
                return;
            }
            const handled = handleApiFormError(err, form.setError, {
                onUnmappedIssue: (message) => form.setError("root", { type: "server", message }),
            });
            if (handled) return;
            // 409 is a duplicate name when the API names the field (or its message says "nama"),
            // otherwise an activation race or the cap. The route is not in this worktree: O7 checks the body.
            if (err.status === 409 && (hasNameDetail(err.body) || /nama/i.test(err.message))) {
                form.setError("name", { type: "server", message: err.message || "Nama buffer sudah dipakai" });
                return;
            }
            setError({ message: err.message || "Gagal menyimpan buffer" });
        }
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">
                        {isEdit ? "Edit Buffer Forecast RM" : "Tambah Buffer Forecast RM"}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                        {isEdit ? `Ubah buffer ${initialData?.name}` : "Buat buffer persentase untuk forecast RM"}
                    </DialogDescription>
                </DialogHeader>

                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                    <InputForm name="name" label="Nama" placeholder="Contoh: Lebaran" required />
                    <InputForm
                        name="percentage"
                        label="Buffer (%)"
                        placeholder="Contoh: 25,00"
                        inputMode="decimal"
                        required
                    />
                    <div className="space-y-1">
                        <CheckboxForm control={form.control} name="is_active" label="Aktifkan" />
                        <p className="text-xs text-muted-foreground">Buffer aktif lain akan dinonaktifkan.</p>
                    </div>

                    {form.formState.errors.root?.message && (
                        <p role="alert" className="text-xs text-destructive">
                            {form.formState.errors.root.message}
                        </p>
                    )}

                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button type="button" variant="outline" size="sm" onClick={() => handleOpenChange(false)} disabled={isPending}>
                            Batal
                        </Button>
                        <Button type="submit" size="sm" disabled={isPending} className="font-bold">
                            {isPending ? "Menyimpan..." : "Simpan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

function hasNameDetail(body: unknown): boolean {
    if (typeof body !== "object" || body === null || !("details" in body)) return false;
    const details: unknown = body.details;
    return (
        Array.isArray(details) &&
        details.some((item: unknown) => {
            if (typeof item !== "object" || item === null || !("path" in item)) return false;
            const path: unknown = item.path;
            return path === "name" || (Array.isArray(path) && path[0] === "name");
        })
    );
}
