import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Store } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import type { RequestItemSuppliersDTO } from "@erp/shared/inventory/item/item.schema";
import type { ResponseSupplierMaterialDTO } from "@erp/shared/inventory/rm/rm.schema";
import { RMSupplierTable } from "@/features/inventory/rm/components/rm-supplier-table";
import type { SupplierOption } from "@/features/inventory/rm/components/supplier-picker";
import { RMFormSchema, toRMSupplierFormRow, toSupplierRequests } from "@/features/inventory/rm/rm.schema";

// The form holds only the supplier rows; the RM form schema owns the row shape (IM26 reuses it).
const SuppliersFormSchema = RMFormSchema.pick({ suppliers: true });
type SuppliersFormValues = Required<z.input<typeof SuppliersFormSchema>>;

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The item, for the title: "SKU — Nama". */
    itemLabel: string;
    /** Loaded rows. `undefined` while loading. */
    suppliers: readonly ResponseSupplierMaterialDTO[] | undefined;
    isError?: boolean;
    /** Replaces the rows. The caller picks the endpoint (FG-only or general item). */
    onSave: (body: RequestItemSuppliersDTO) => Promise<unknown>;
    isPending: boolean;
}

// Supplier & Harga of an FG-only or a general item (IM26). The dialog owns validation and field errors;
// the caller owns the endpoint. It closes only after a successful save.
export function ItemSuppliersDialog({ open, onOpenChange, itemLabel, suppliers, isError, onSave, isPending }: Props) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
                <DialogHeader className="flex shrink-0 flex-row items-center gap-3 border-b border-border px-4 py-4 pr-12 text-left sm:px-6 sm:pr-12">
                    <div className="shrink-0 rounded-md bg-primary/10 p-2.5 text-primary" aria-hidden="true"><Store className="size-5" /></div>
                    <div className="min-w-0 space-y-1">
                        <DialogTitle className="break-words text-base font-bold text-foreground">Supplier & Harga — {itemLabel}</DialogTitle>
                        <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
                            Atur supplier, mata uang, harga, minimum pembelian, dan lead time barang ini.
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {isError ? (
                    <div className="px-4 py-4 sm:px-6">
                        <Alert variant="destructive"><AlertDescription>Gagal memuat supplier. Tutup dialog lalu coba lagi.</AlertDescription></Alert>
                    </div>
                ) : suppliers === undefined ? (
                    <div className="flex flex-col gap-2 px-4 py-4 sm:px-6" aria-busy="true"><Skeleton className="h-8 w-full" /><Skeleton className="h-24 w-full" /></div>
                ) : (
                    <SuppliersBody suppliers={suppliers} onSave={onSave} isPending={isPending} onClose={() => onOpenChange(false)} />
                )}
            </DialogContent>
        </Dialog>
    );
}

interface BodyProps {
    suppliers: readonly ResponseSupplierMaterialDTO[];
    onSave: Props["onSave"];
    isPending: boolean;
    onClose: () => void;
}

// Mounted only after the rows load, so the defaults come from data and no effect copies them.
function SuppliersBody({ suppliers, onSave, isPending, onClose }: BodyProps) {
    const [formError, setFormError] = useState<string | null>(null);
    const form = useForm<SuppliersFormValues>({
        resolver: zodResolver(SuppliersFormSchema),
        defaultValues: { suppliers: suppliers.map(toRMSupplierFormRow) },
    });
    const linked: SupplierOption[] = suppliers.map((row) => ({
        slug: row.supplier_slug,
        name: row.supplier_name,
        currency: row.supplier_currency,
        country: row.supplier_country,
    }));

    const onSubmit = async (values: SuppliersFormValues) => {
        setFormError(null);
        const rows = toSupplierRequests(values.suppliers, "suppliers");
        if (!rows.ok) {
            for (const issue of rows.issues) form.setError(issue.path as `suppliers.${number}.currency`, { type: "validate", message: issue.message });
            return;
        }
        try {
            await onSave({ suppliers: rows.body });
            onClose();
        } catch (error) {
            if (handleApiFormError(error, form.setError)) return;
            // A 403 (fragrance guard) or 409 without field details shows once, above the table.
            if (error instanceof ApiClientError) setFormError(error.message);
        }
    };

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
                {formError && <Alert variant="destructive"><AlertDescription>{formError}</AlertDescription></Alert>}
                <RMSupplierTable fallbackSuppliers={linked} />
            </div>
            <DialogFooter className="shrink-0 border-t border-border px-4 py-3 sm:px-6">
                <Button type="button" variant="outline" onClick={onClose}>Batal</Button>
                <Button type="submit" disabled={isPending}>{isPending ? "Menyimpan..." : "Simpan"}</Button>
            </DialogFooter>
        </Form>
    );
}
