import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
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
import { TextareaForm } from "@/components/ui/form/text.area";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import {
    RequestCancelStockOpnameSchema,
    RequestReturnStockOpnameSchema,
    type RequestCancelStockOpnameDTO,
    type RequestReturnStockOpnameDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

interface ReturnDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    documentNumber: string;
    isPending: boolean;
    onSubmitNote: (body: RequestReturnStockOpnameDTO) => Promise<void>;
}

export function StockOpnameReturnDialog({
    open,
    onOpenChange,
    documentNumber,
    isPending,
    onSubmitNote,
}: ReturnDialogProps) {
    const [serverError, setServerError] = useState<string | null>(null);
    const form = useForm<RequestReturnStockOpnameDTO>({
        resolver: zodResolver(RequestReturnStockOpnameSchema),
        defaultValues: { note: "" },
    });

    useEffect(() => {
        if (!open) return;
        setServerError(null);
        form.reset({ note: "" });
    }, [open, form]);

    const onSubmit = async (values: RequestReturnStockOpnameDTO) => {
        setServerError(null);
        try {
            await onSubmitNote(values);
            onOpenChange(false);
        } catch (err: unknown) {
            const handled = handleApiFormError(err, form.setError);
            if (!handled && err instanceof ApiClientError) {
                setServerError(err.message);
            }
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Kembalikan {documentNumber}</DialogTitle>
                    <DialogDescription>
                        Berikan catatan agar PJ SO dapat menghitung ulang item yang perlu diperiksa.
                    </DialogDescription>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    <TextareaForm
                        name="note"
                        control={form.control}
                        label="Catatan"
                        placeholder="Tuliskan catatan pengembalian"
                        required
                        maxLength={500}
                        error={form.formState.errors.note}
                    />
                    {serverError && (
                        <p role="alert" className="text-xs font-medium text-destructive">
                            {serverError}
                        </p>
                    )}
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
                            Batal
                        </Button>
                        <Button type="submit" disabled={isPending}>
                            {isPending ? (
                                <>
                                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                                    Mengirim...
                                </>
                            ) : (
                                "Kirim"
                            )}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

interface CancelDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    documentNumber: string;
    hasUnsavedCounts?: boolean;
    isPending: boolean;
    onSubmitReason: (body: RequestCancelStockOpnameDTO) => Promise<void>;
}

export function StockOpnameCancelDialog({
    open,
    onOpenChange,
    documentNumber,
    hasUnsavedCounts = false,
    isPending,
    onSubmitReason,
}: CancelDialogProps) {
    const [serverError, setServerError] = useState<string | null>(null);
    const form = useForm<RequestCancelStockOpnameDTO>({
        resolver: zodResolver(RequestCancelStockOpnameSchema),
        defaultValues: { reason: "" },
    });

    useEffect(() => {
        if (!open) return;
        setServerError(null);
        form.reset({ reason: "" });
    }, [open, form]);

    const onSubmit = async (values: RequestCancelStockOpnameDTO) => {
        setServerError(null);
        try {
            await onSubmitReason(values);
            onOpenChange(false);
        } catch (err: unknown) {
            const handled = handleApiFormError(err, form.setError);
            if (!handled && err instanceof ApiClientError) {
                setServerError(err.message);
            }
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Batalkan {documentNumber}?</DialogTitle>
                    <DialogDescription>
                        Pembatalan tidak mengubah saldo stok dan mengakhiri pembekuan gudang jika sudah dimulai.
                    </DialogDescription>
                    {hasUnsavedCounts && (
                        <p className="text-xs font-medium text-warning">
                            Hitungan yang belum disimpan akan hilang.
                        </p>
                    )}
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    <TextareaForm
                        name="reason"
                        control={form.control}
                        label="Alasan"
                        placeholder="Tuliskan alasan pembatalan"
                        required
                        maxLength={500}
                        error={form.formState.errors.reason}
                    />
                    {serverError && (
                        <p role="alert" className="text-xs font-medium text-destructive">
                            {serverError}
                        </p>
                    )}
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
                            Kembali
                        </Button>
                        <Button type="submit" variant="destructive" disabled={isPending}>
                            {isPending ? (
                                <>
                                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                                    Membatalkan...
                                </>
                            ) : (
                                "Batalkan SO"
                            )}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
