import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Form } from "@/components/ui/form/main";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom, notificationAtom } from "@/shared/store";
import { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useActionPurchaseOrder, useFormPurchaseOrder } from "../../use.po";
import { previewChargesFromForm } from "../../po-charge-preview";
import { summarizeChargeScopes } from "../../po-charge-scope";
import { DISCOUNT_EXCEEDS_MESSAGE, isDiscountExceedsError } from "../../po-discount";
import { POChargesEditor } from "../form/po-charges-editor";
import { POPaymentTermsEditor } from "../form/po-payment-terms-editor";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { PoFinancialsFormSchema, financialsDefaults, isFinancialsSaved, toFinancialsRequest } from "../form/po-financials";
import type { PoFinancialsFormValues } from "../form/po.form.schema";
import { useConflictReload } from "./use-conflict-reload";

type PoFinancialsSheetProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
    /** `submit`: opened by "Ajukan Persetujuan"; the save button continues to the recap. `edit`: opened from the draft menu. */
    mode: "submit" | "edit";
    /** Called with the draft the save returned (or the refetch that proved the save), so the next step reads its version. */
    onSaved?: (saved: ResponsePurchaseOrderDTO) => void;
};

/**
 * Charges, payment terms, and the two charge flags of a DRAFT PO (BR3, BR5). Every field may stay empty. It saves through
 * `PATCH /financials`, which sets absolute values, so a repeat with the same values is safe (BR8).
 */
export function PoFinancialsSheet({ open, onOpenChange, po, mode, onSaved }: PoFinancialsSheetProps) {
    const { updateFinancials } = useFormPurchaseOrder();
    const { refreshAfterConflict } = useActionPurchaseOrder();
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const chargeCategories = useChargeCategorySelector();
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: po.version, refreshAfterConflict });
    const [reloadFailed, setReloadFailed] = useState(false);
    const [uncertainNote, setUncertainNote] = useState<string | null>(null);
    const form = useForm<PoFinancialsFormValues>({ resolver: zodResolver(PoFinancialsFormSchema), defaultValues: financialsDefaults(po) });
    // A new draft version (a reload after a conflict) starts the form again from what the server holds.
    useEffect(() => {
        if (!open) return;
        form.reset(financialsDefaults(po));
        setUncertainNote(null);
        setReloadFailed(false);
    }, [open, po.slug, po.version]);

    const watchedCharges = useWatch({ control: form.control, name: "charges" }) ?? [];
    const subtotal = Number.isFinite(Number(po.subtotal_amount)) ? Number(po.subtotal_amount) : 0;
    const rate = po.currency !== "IDR" && Number(po.exchange_rate) > 0 ? Number(po.exchange_rate) : 1;
    // Preview only (FD09): the server computes the saved payable.
    const supplierPayable = summarizeChargeScopes(subtotal, previewChargesFromForm(watchedCharges, chargeCategories.bySlug), rate).supplierPayable;

    const finish = (saved: ResponsePurchaseOrderDTO) => {
        setNotification({ title: "Pesanan Pembelian (PO)", message: "Biaya dan termin tersimpan" });
        onOpenChange(false);
        onSaved?.(saved);
    };

    const save = form.handleSubmit(async (values) => {
        setUncertainNote(null);
        let body;
        try {
            body = toFinancialsRequest(values, currentVersion, { noAdditionalCharges: po.no_additional_charges ?? false, vatExempt: po.vat_exempt ?? false });
        } catch (error) {
            if (error instanceof Error) setError({ message: error.message });
            return;
        }
        try {
            finish(await updateFinancials.mutateAsync({ slug: po.slug, body }));
        } catch (error) {
            if (error instanceof ApiOutcomeUnknownError) {
                // BR8: the answer was lost. The refetched draft proves whether the save happened.
                try {
                    const fresh = await refreshAfterConflict(po.slug);
                    if (isFinancialsSaved(fresh, body)) {
                        finish(fresh);
                        return;
                    }
                    setUncertainNote("Simpan belum berhasil. Data draf sudah dimuat ulang. Periksa isian lalu simpan lagi.");
                } catch {
                    setUncertainNote("Status penyimpanan belum pasti dan data draf gagal dimuat ulang. Muat ulang halaman, lalu periksa draf.");
                }
                return;
            }
            if (error instanceof ApiClientError && error.status === 409) {
                markStale();
                return;
            }
            if (isDiscountExceedsError(error)) {
                form.setError("charges", { type: "server", message: DISCOUNT_EXCEEDS_MESSAGE });
                return;
            }
            const handled = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => setError({ message }) });
            if (!handled) setError({ message: error instanceof Error && error.message ? error.message : "Gagal menyimpan biaya dan termin" });
        }
    });

    const reloadDraft = () => {
        setReloadFailed(false);
        void reload().catch(() => setReloadFailed(true));
    };
    const pending = updateFinancials.isPending;

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-xl">
                <SheetHeader>
                    <SheetTitle>Biaya dan Termin</SheetTitle>
                    <SheetDescription>
                        {mode === "submit"
                            ? "Isi biaya dan termin sebelum mengajukan PO. Semua isian boleh dikosongkan."
                            : "Ubah biaya dan termin draf ini. Semua isian boleh dikosongkan."}
                    </SheetDescription>
                </SheetHeader>
                <Form methods={form} onSubmit={save} className="flex flex-1 flex-col gap-5 px-4 pb-4">
                    <POChargesEditor subtotal={subtotal} currency={po.currency} />
                    <div className="border-t border-border pt-4">
                        <POPaymentTermsEditor payableTotal={supplierPayable} currency={po.currency} />
                    </div>
                    {isStale && <PoConflictNotice reloading={isReloading} failed={reloadFailed} onReload={reloadDraft} />}
                    {uncertainNote && <Alert variant="destructive"><AlertDescription>{uncertainNote}</AlertDescription></Alert>}
                    <SheetFooter className="mt-auto flex-row justify-end gap-2 p-0">
                        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" size="sm" disabled={pending || isStale}>
                            {pending ? "Menyimpan..." : mode === "submit" ? "Simpan dan Lanjut" : "Simpan"}
                        </Button>
                    </SheetFooter>
                </Form>
            </SheetContent>
        </Sheet>
    );
}
