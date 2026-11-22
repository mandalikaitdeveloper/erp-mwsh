import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Loader2, SlidersHorizontal } from "lucide-react";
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
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import {
    StockOpnameToleranceFormSchema,
    toStockOpnameToleranceRequest,
    type StockOpnameToleranceFormValues,
} from "../stock-opname.schema";
import { useFormStockOpnameTolerance } from "../use.stock-opname";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    warehouseSlug: string;
    warehouseName: string;
    currentTolerancePct: number;
}

export function StockOpnameToleranceDialog({
    open,
    onOpenChange,
    warehouseSlug,
    warehouseName,
    currentTolerancePct,
}: Props) {
    const setError = useSetAtom(errorAtom);
    const { update } = useFormStockOpnameTolerance();
    const [serverError, setServerError] = useState<string | null>(null);

    const form = useForm<StockOpnameToleranceFormValues>({
        resolver: zodResolver(StockOpnameToleranceFormSchema),
        defaultValues: {
            opname_tolerance_pct: String(currentTolerancePct),
        },
    });

    useEffect(() => {
        if (!open) return;
        setServerError(null);
        form.reset({ opname_tolerance_pct: String(currentTolerancePct) });
    }, [open, currentTolerancePct, form]);

    const onSubmit = async (values: StockOpnameToleranceFormValues) => {
        setServerError(null);
        try {
            await update.mutateAsync({
                warehouseSlug,
                body: toStockOpnameToleranceRequest(values),
            });
            onOpenChange(false);
        } catch (err: unknown) {
            const handled = handleApiFormError(err, form.setError, {
                onUnmappedIssue: (message) => setError({ message }),
            });
            if (handled) return;
            if (err instanceof ApiClientError) {
                setServerError(err.message);
                return;
            }
            setError({ message: "Gagal mengubah toleransi SO" });
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <SlidersHorizontal className="size-5 text-primary" aria-hidden="true" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Ubah toleransi SO
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground">
                            {warehouseName}
                        </DialogDescription>
                    </div>
                </DialogHeader>

                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    <InputForm
                        name="opname_tolerance_pct"
                        control={form.control}
                        label="Toleransi (%)"
                        placeholder="0"
                        inputMode="decimal"
                        numberAsString
                        required
                        error={form.formState.errors.opname_tolerance_pct}
                    />
                    <p className="text-xs text-muted-foreground">
                        Nilai 0–100 dengan maksimal 2 angka desimal.
                    </p>

                    <p className="text-xs text-muted-foreground">
                        Plan yang sudah dibuat tetap memakai toleransi lamanya.
                    </p>

                    {serverError && (
                        <p role="alert" className="text-xs font-medium text-destructive">
                            {serverError}
                        </p>
                    )}

                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={update.isPending}
                        >
                            Batal
                        </Button>
                        <Button type="submit" variant="success" disabled={update.isPending}>
                            {update.isPending ? (
                                <>
                                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                                    Menyimpan...
                                </>
                            ) : (
                                "Simpan"
                            )}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
