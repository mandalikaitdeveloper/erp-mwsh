import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponseSupplierChangeDTO, ResponseSupplierChangePreviewDTO } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { notificationAtom } from "@/shared/store";
import { DraftActionPreviewRegion, DraftActionFooter } from "@/features/purchase/po/draft-action/components/draft-action-footer";
import { draftActionAlertOf, type DraftActionAlert } from "@/features/purchase/po/draft-action/draft-action-errors";
import { usePurchaseOrderDetail } from "@/features/purchase/po/use.po";
import {
    SUPPLIER_CHANGE_TARGET_NEW,
    SupplierChangeFormSchema,
    toSupplierChangePreviewRequest,
    toSupplierChangeRequest,
    type SupplierChangeFormValues,
} from "../supplier-change-form.schema";
import { useActionSupplierChange, useSupplierChangePreview, useSupplierOptions } from "../use.supplier-change";
import { SupplierChangeImpactSection, SupplierChangeSummarySection } from "./supplier-change-impact-section";
import { SupplierChangeLinesSection } from "./supplier-change-lines-section";
import { SupplierChangeAlert, SupplierChangeUncertainNotice } from "./supplier-change-outcome";
import { SupplierChangeSupplierSection } from "./supplier-change-supplier-section";
import { SupplierChangeTargetSection } from "./supplier-change-target-section";

type PreviewTarget = ResponseSupplierChangePreviewDTO["targets"][number];

interface SupplierChangeFormBodyProps {
    po: ResponsePurchaseOrderDTO;
    /** The lines of the URL; `undefined` = every line. */
    initialLines: string[] | undefined;
}

const messageAlert = (text: string): DraftActionAlert => ({ kind: "message", text, reload: false, blockers: [] });

/** The body of the Ganti Supplier page (ui.md): sections in order, the preview of the whole input, and the one primary action. */
export function SupplierChangeFormBody({ po, initialLines }: SupplierChangeFormBodyProps) {
    const navigate = useNavigate();
    const notify = useSetAtom(notificationAtom);
    const detail = usePurchaseOrderDetail(po.slug);
    const lines = po.items ?? [];
    const allSlugs = lines.map((line) => line.slug);
    const startLines = (initialLines ?? []).filter((slug) => allSlugs.includes(slug));
    const form = useForm<SupplierChangeFormValues>({
        resolver: zodResolver(SupplierChangeFormSchema),
        defaultValues: { supplier_slug: "", line_slugs: startLines.length > 0 ? startLines : allSlugs, target_choice: SUPPLIER_CHANGE_TARGET_NEW, note: "" },
    });
    // Read in render: react-hook-form tracks `isDirty` only for a state that a render subscribes to.
    const { isDirty } = form.formState;
    const supplierSlug = form.watch("supplier_slug");
    const checked = form.watch("line_slugs");
    const targetChoice = form.watch("target_choice");
    // The version of the chosen draft, as the preview showed it when the user chose it.
    const [picked, setPicked] = useState<PreviewTarget | null>(null);
    const [serverAlert, setServerAlert] = useState<DraftActionAlert | null>(null);
    const [discardOpen, setDiscardOpen] = useState(false);
    const moved = useRef<{ count: number; label: string | null }>({ count: 0, label: null });

    const partial = checked.length < allSlugs.length;
    const scope = { expectedVersion: po.version, allLineSlugs: allSlugs, targets: picked ? [picked] : [] };
    const values = { supplier_slug: supplierSlug, line_slugs: checked, target_choice: targetChoice };
    const orderedChecked = allSlugs.filter((slug) => checked.includes(slug));
    const options = useSupplierOptions(po.slug, partial ? orderedChecked : undefined, checked.length > 0);
    const previewInput = toSupplierChangePreviewRequest(values, scope);
    const preview = useSupplierChangePreview(po.slug, previewInput);
    const change = useActionSupplierChange(po.slug);
    const uncertain = change.status === "uncertain" || change.resending;
    const locked = uncertain || change.isSaving;
    const selectedSupplier = options.data?.suppliers.find((supplier) => supplier.slug === supplierSlug);
    const itemNameOf = (lineSlug: string): string => lines.find((line) => line.slug === lineSlug)?.item?.name ?? lineSlug;

    useEffect(() => {
        const subscription = form.watch((_values, info) => { if (info.type === "change") setServerAlert(null); });
        return () => subscription.unsubscribe();
    }, [form]);

    const failWith = (error: ApiClientError) => {
        const alert = draftActionAlertOf(error, { category: selectedSupplier?.category });
        if (alert) return setServerAlert(alert);
        const handled = handleApiFormError<SupplierChangeFormValues>(error, form.setError, { onUnmappedIssue: (message) => setServerAlert(messageAlert(message)) });
        if (!handled) setServerAlert(messageAlert(error.message));
    };
    const rejection = change.postReplayRejection ?? change.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        failWith(rejection.error);
        change.acknowledge(rejection.key);
    }, [rejection?.key]);

    const openDetail = (slug: string) => void navigate({ to: "/purchase/po/$slug", params: { slug } });
    const finish = (response: ResponseSupplierChangeDTO) => {
        const { count, label } = moved.current;
        notify({ title: "Purchase Order", message: response.target ? `${count} baris dipindah ke ${label ?? "draft baru"}` : "Supplier diganti" });
        openDetail(response.target?.slug ?? response.origin.slug);
    };

    const chooseLines = (slugs: string[]) => {
        form.setValue("line_slugs", slugs, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
        form.setValue("target_choice", SUPPLIER_CHANGE_TARGET_NEW);
        setPicked(null);
        setServerAlert(null);
    };
    const chooseSupplier = (slug: string) => {
        form.setValue("supplier_slug", slug, { shouldDirty: true, shouldValidate: true });
        form.setValue("target_choice", SUPPLIER_CHANGE_TARGET_NEW);
        setPicked(null);
        setServerAlert(null);
    };
    const chooseTarget = (choice: string, target: PreviewTarget | null) => {
        form.setValue("target_choice", choice, { shouldDirty: true });
        setPicked(target);
        setServerAlert(null);
    };

    const submit = form.handleSubmit(async (formValues) => {
        if (locked) return;
        const body = toSupplierChangeRequest(formValues, scope);
        const newDraft = preview.data?.drafts.find((draft) => draft.slug === null);
        moved.current = {
            count: body.line_slugs?.length ?? allSlugs.length,
            label: body.target?.kind === "EXISTING" ? picked?.label ?? null : newDraft?.label ?? null,
        };
        setServerAlert(null);
        try {
            const result = await change.submit(body);
            if (result.sent) finish(result.response);
        } catch { /* The outcome layer holds the result. */ }
    });
    const resend = async () => {
        try {
            const result = await change.resend();
            if (result.sent) finish(result.response);
        } catch { /* The outcome layer holds the result. */ }
    };
    const reload = () => {
        setServerAlert(null);
        void detail.refetch();
    };
    // A lost answer keeps its key in this page only (FS12): leaving asks first, then drops the attempt. A send that runs cannot be dropped.
    const requestCancel = () => (isDirty || uncertain ? setDiscardOpen(true) : openDetail(po.slug));
    const confirmLeave = () => {
        if (uncertain && !change.discard()) return setDiscardOpen(false);
        openDetail(po.slug);
    };

    const previewData = preview.data;
    const receiving = partial ? previewData?.drafts.find((draft) => draft.slug !== po.slug) ?? previewData?.drafts[0] : previewData?.drafts[0];
    const blockers = [...(previewData?.blockers ?? []), ...(serverAlert?.kind === "blockers" ? serverAlert.blockers : [])];

    const note = (
        <div className="flex flex-col gap-2">
            <h2 id="supplier-change-note" className="text-sm font-semibold">Catatan perubahan<span className="ml-1 text-destructive">*</span></h2>
            <TextareaForm name="note" control={form.control} aria-labelledby="supplier-change-note" placeholder="Alasan mengganti supplier..."
                error={form.formState.errors.note} maxLength={500} disabled={locked} />
        </div>
    );

    return (
        <Form methods={form} onSubmit={submit} noValidate className="flex flex-col gap-5">
            <fieldset disabled={locked} className="flex min-w-0 flex-col gap-5 border-0 p-0">
                <SupplierChangeLinesSection po={po} lines={lines} checked={checked} disabled={locked} error={form.formState.errors.line_slugs?.message} onChange={chooseLines} />
                <SupplierChangeSupplierSection
                    options={options.data} isLoading={options.isLoading} error={options.error} onRetry={() => void options.refetch()}
                    itemNameOf={itemNameOf} value={supplierSlug} disabled={locked} fieldError={form.formState.errors.supplier_slug?.message} onChange={chooseSupplier}
                />
                {partial && <SupplierChangeTargetSection targets={previewData?.targets ?? (picked ? [picked] : [])} value={targetChoice} disabled={locked} onChange={chooseTarget} />}
                {previewInput !== null && (
                    <>
                        {preview.error !== null && !preview.isLoading ? (
                            <Alert variant="destructive">
                                <AlertDescription className="flex flex-wrap items-center gap-3">
                                    Dampak perubahan gagal dimuat.
                                    <Button type="button" size="sm" variant="outline" onClick={() => void preview.refetch()}>Coba Lagi</Button>
                                </AlertDescription>
                            </Alert>
                        ) : (
                            <>
                                <div className="flex flex-col gap-3">
                                    <h2 className="text-sm font-semibold">Dampak</h2>
                                    <DraftActionPreviewRegion isLoading={preview.isLoading} label="Dampak">
                                        {previewData && receiving && <SupplierChangeImpactSection lines={previewData.lines} currency={receiving.currency_after} beforeCurrency={po.currency} />}
                                    </DraftActionPreviewRegion>
                                </div>
                                <div className="flex flex-col gap-3">
                                    <h2 className="text-sm font-semibold">Ringkasan</h2>
                                    <DraftActionPreviewRegion isLoading={preview.isLoading} label="Ringkasan">
                                        {previewData && <SupplierChangeSummarySection drafts={previewData.drafts} originSlug={po.slug} originCurrency={po.currency} />}
                                    </DraftActionPreviewRegion>
                                </div>
                            </>
                        )}
                    </>
                )}
            </fieldset>
            {uncertain && (
                <SupplierChangeUncertainNotice
                    reloadError={change.reloadError} error={change.error} canResend={change.canResend} busy={change.isSaving}
                    onCheck={() => void change.checkData()} onResend={() => void resend()}
                />
            )}
            {serverAlert && <SupplierChangeAlert alert={serverAlert} onReload={reload} />}
            <DraftActionFooter
                blockers={blockers}
                warnings={previewData?.warnings ?? []}
                reasonSlot={note}
                disabledReason={uncertain ? "Status belum pasti. Pilih Periksa Data atau Kirim Ulang." : null}
                previewLoading={preview.isLoading}
                primary={{ label: "Ganti Supplier", pendingLabel: "Memproses...", onClick: () => void submit(), pending: change.isSaving && !uncertain }}
            />
            <div className="flex justify-end">
                <Button type="button" variant="ghost" size="sm" disabled={change.isSaving} onClick={requestCancel}>Batal</Button>
            </div>
            <ConfirmDialog
                open={discardOpen} onOpenChange={setDiscardOpen}
                title={uncertain ? "Tutup tanpa memastikan status?" : "Buang perubahan?"}
                description={uncertain ? "Periksa detail PO sebelum mengganti supplier lagi agar tidak ganda." : "Perubahan yang belum disimpan akan hilang."}
                confirmLabel={uncertain ? "Tutup" : "Buang"} onConfirm={confirmLeave}
            />
        </Form>
    );
}
