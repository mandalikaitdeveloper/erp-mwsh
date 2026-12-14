import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Form } from "@/components/ui/form/main";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom, notificationAtom } from "@/shared/store";
import { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";
import type { RequestPurchaseOrderFinancialsDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PoChargeFlags } from "@/features/purchase/po/po-flags";
import { useActionPurchaseOrder, useFormPurchaseOrder } from "@/features/purchase/po/use.po";
import { previewChargesFromForm } from "@/features/purchase/po/po-charge-preview";
import { summarizeChargeScopes } from "@/features/purchase/po/po-charge-scope";
import { DISCOUNT_EXCEEDS_MESSAGE, isDiscountExceedsError } from "@/features/purchase/po/po-discount";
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
    // BR8: set while a lost PATCH answer is not yet proven. The sheet stays locked until a refetch shows the save or its absence.
    const [pendingCheck, setPendingCheck] = useState<{ body: RequestPurchaseOrderFinancialsDTO; flags: PoChargeFlags } | null>(null);
    const [checking, setChecking] = useState(false);
    const [notSavedNote, setNotSavedNote] = useState<string | null>(null);
    const [closeConfirm, setCloseConfirm] = useState(false);
    const form = useForm<PoFinancialsFormValues>({ resolver: zodResolver(PoFinancialsFormSchema), defaultValues: financialsDefaults(po) });
    // A new draft version (a reload after a conflict) starts the form again from what the server holds.
    useEffect(() => {
        if (!open) return;
        form.reset(financialsDefaults(po));
        setNotSavedNote(null);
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

    /** BR8: read the draft again. The save counts as done only when the draft shows it; a failed read keeps the state unknown. */
    const verify = async (body: RequestPurchaseOrderFinancialsDTO, flags: PoChargeFlags) => {
        setChecking(true);
        try {
            const fresh = await refreshAfterConflict(po.slug);
            setPendingCheck(null);
            if (isFinancialsSaved(fresh, body, flags)) {
                finish(fresh);
                return;
            }
            setNotSavedNote("Perubahan belum terlihat di draf. Data draf sudah dimuat ulang. Periksa isian lalu simpan lagi.");
        } catch {
            setPendingCheck({ body, flags });
        } finally {
            setChecking(false);
        }
    };

    const save = form.handleSubmit(async (values) => {
        setNotSavedNote(null);
        const flags = { noAdditionalCharges: values.no_additional_charges === true, vatExempt: values.vat_exempt === true };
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
                setPendingCheck({ body, flags });
                await verify(body, flags);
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
    const locked = pending || checking || pendingCheck !== null;
    const requestClose = (next: boolean) => {
        if (next) return onOpenChange(true);
        if (pending || checking) return;
        if (pendingCheck !== null) return setCloseConfirm(true);
        onOpenChange(false);
    };

    return (
        <><Sheet open={open} onOpenChange={requestClose}>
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
                    <fieldset disabled={locked} className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0">
                        <POChargesEditor subtotal={subtotal} currency={po.currency} />
                        <div className="border-t border-border pt-4">
                            <POPaymentTermsEditor payableTotal={supplierPayable} currency={po.currency} />
                        </div>
                    </fieldset>
                    {isStale && <PoConflictNotice reloading={isReloading} failed={reloadFailed} onReload={reloadDraft} />}
                    {pendingCheck !== null && (
                        <MutationOutcomeNotice
                            title="Status penyimpanan belum pasti"
                            description="Jawaban simpan tidak diterima dan data draf belum bisa dimuat ulang. Periksa data sebelum menyimpan lagi."
                            actionLabel={checking ? "Memeriksa..." : "Periksa Data"}
                            onAction={() => void verify(pendingCheck.body, pendingCheck.flags)}
                            disabled={checking}
                        />
                    )}
                    {notSavedNote && <Alert variant="destructive"><AlertDescription>{notSavedNote}</AlertDescription></Alert>}
                    <SheetFooter className="mt-auto flex-row justify-end gap-2 p-0">
                        <Button type="button" variant="outline" size="sm" disabled={pending || checking} onClick={() => requestClose(false)}>Batal</Button>
                        <Button type="submit" size="sm" disabled={locked || isStale}>
                            {pending ? "Menyimpan..." : mode === "submit" ? "Simpan dan Lanjut" : "Simpan"}
                        </Button>
                    </SheetFooter>
                </Form>
            </SheetContent>
        </Sheet>
        <ConfirmDialog
            open={closeConfirm}
            onOpenChange={setCloseConfirm}
            title="Tutup tanpa memastikan status?"
            description="Status penyimpanan belum pasti. Periksa data draf setelah sheet ditutup."
            confirmLabel="Tutup"
            onConfirm={() => { setPendingCheck(null); setCloseConfirm(false); onOpenChange(false); }}
        /></>
    );
}
