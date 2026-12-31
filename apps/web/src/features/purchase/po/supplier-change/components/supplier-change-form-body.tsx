import { useEffect, useRef, useState } from "react";
import { useForm, type Path } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponseSupplierChangeDTO, ResponseSupplierChangePreviewDTO } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { notificationAtom } from "@/shared/store";
import { DraftActionPreviewRegion } from "@/features/purchase/po/draft-action/components/draft-action-footer";
import { DraftActionPanelForm } from "@/features/purchase/po/draft-action/components/draft-action-panel";
import { draftActionAlertOf, type DraftActionAlert } from "@/features/purchase/po/draft-action/draft-action-errors";
import { formatPoNumberLabel } from "@/features/purchase/po/po-number-label";
import { usePurchaseOrderDetail } from "@/features/purchase/po/use.po";
import { draftRowLabel } from "../draft-row-label";
import {
    SUPPLIER_CHANGE_TARGET_EXISTING,
    SUPPLIER_CHANGE_TARGET_NEW,
    alignMoveRows,
    checkedLineSlugs,
    isWholeDraftChange,
    keepsSupplier,
    moveFieldPath,
    startMoveRows,
    supplierChangeFormSchema,
    toSupplierChangePreviewRequest,
    toSupplierChangeRequest,
    type SupplierChangeFormValues,
} from "../supplier-change-form.schema";
import { useActionSupplierChange, useSupplierChangePreview, useSupplierOptions, type SupplierChangeOptions } from "../use.supplier-change";
import { SupplierChangeImpactSection, SupplierChangeSummarySection } from "./supplier-change-impact-section";
import { SupplierChangeLinesSection } from "./supplier-change-lines-section";
import { SupplierChangeAlert, SupplierChangeUncertainNotice } from "./supplier-change-outcome";
import { SupplierChangeSupplierSection, type ChosenSupplier } from "./supplier-change-supplier-section";
import { SupplierChangeTargetSection } from "./supplier-change-target-section";

type PreviewTarget = ResponseSupplierChangePreviewDTO["targets"][number];

interface SupplierChangeFormBodyProps extends Pick<SupplierChangeOptions, "refreshQueryKeys" | "onRefreshResult"> {
    po: ResponsePurchaseOrderDTO;
    /** The lines that start checked; `undefined` = every line. */
    initialLines: readonly string[] | undefined;
    onClose: () => void;
}

const messageAlert = (text: string): DraftActionAlert => ({ kind: "message", text, reload: false, blockers: [] });

/** The form of the panel "Ubah Supplier" (ui.md): sections in order, the preview of the whole input, and the one primary action. */
export function SupplierChangeFormBody({ po, initialLines, onClose, refreshQueryKeys, onRefreshResult }: SupplierChangeFormBodyProps) {
    const notify = useSetAtom(notificationAtom);
    const detail = usePurchaseOrderDetail(po.slug);
    const lines = po.items ?? [];
    const ruleScope = { currentSupplierSlug: po.supplier.slug, lines };
    const form = useForm<SupplierChangeFormValues>({
        resolver: zodResolver(supplierChangeFormSchema(ruleScope)),
        mode: "onChange",
        defaultValues: { supplier_slug: "", lines: startMoveRows(lines, initialLines), target_choice: SUPPLIER_CHANGE_TARGET_NEW, note: "" },
    });
    // Read in render: react-hook-form tracks `isDirty` only for a state that a render subscribes to.
    const { isDirty, errors, isSubmitted } = form.formState;
    const [supplierSlug, rows, targetChoice] = form.watch(["supplier_slug", "lines", "target_choice"]);
    const [chosen, setChosen] = useState<ChosenSupplier | null>(null);
    // The version of the chosen draft, as the preview showed it when the user chose it.
    const [picked, setPicked] = useState<PreviewTarget | null>(null);
    const [serverAlert, setServerAlert] = useState<DraftActionAlert | null>(null);
    const savedText = useRef<(response: ResponseSupplierChangeDTO) => string>(() => "");

    const scope = { ...ruleScope, expectedVersion: po.version, targets: picked ? [picked] : [] };
    const values = { supplier_slug: supplierSlug, lines: rows, target_choice: targetChoice };
    const checkedCount = rows.filter((row) => row.checked).length;
    const whole = isWholeDraftChange(values, ruleScope);
    const options = useSupplierOptions(po.slug, checkedLineSlugs(rows), checkedCount > 0);
    const previewInput = toSupplierChangePreviewRequest(values, scope);
    const preview = useSupplierChangePreview(po.slug, previewInput);
    const change = useActionSupplierChange(po.slug, { refreshQueryKeys, onRefreshResult });
    const uncertain = change.status === "uncertain" || change.resending;
    const locked = uncertain || change.isSaving;
    const guard = usePanelGuard({ dirty: isDirty || uncertain, onClose });
    const itemNameOf = (lineSlug: string): string => lines.find((line) => line.slug === lineSlug)?.item?.name ?? lineSlug;

    const clearServerErrors = () => {
        setServerAlert(null);
        form.clearErrors("root");
    };
    useEffect(() => {
        const subscription = form.watch((_values, info) => { if (info.type === "change") clearServerErrors(); });
        return () => subscription.unsubscribe();
    }, [form]);

    // Another version of the draft can hold other lines or quantities ("Muat Ulang", or a refresh in the background).
    const shownLines = useRef(lines);
    useEffect(() => {
        const before = shownLines.current;
        shownLines.current = lines;
        if (before === lines) return;
        if (form.formState.isDirty) form.setValue("lines", alignMoveRows(form.getValues("lines"), before, lines));
        else form.reset({ ...form.getValues(), lines: startMoveRows(lines, initialLines) });
    }, [po.version]);

    const failWith = (error: ApiClientError) => {
        const alert = draftActionAlertOf(error, { category: chosen?.category });
        if (alert) return setServerAlert(alert);
        const handled = handleApiFormError<SupplierChangeFormValues>(error, form.setError, {
            mapPath: (path) => moveFieldPath(path, form.getValues("lines")) ?? ("root" as Path<SupplierChangeFormValues>),
        });
        if (!handled) setServerAlert(messageAlert(error.message));
    };
    const rejection = change.postReplayRejection ?? change.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        failWith(rejection.error);
        change.acknowledge(rejection.key);
    }, [rejection?.key]);

    const finish = (response: ResponseSupplierChangeDTO) => {
        notify({ title: "Purchase Order", message: savedText.current(response) });
        guard.allowLeave();
        onClose();
    };

    // Another set of lines or another supplier has other destinations: the choice goes back to "Draft baru" (ui.md → Messages).
    const resetTarget = () => {
        form.setValue("target_choice", SUPPLIER_CHANGE_TARGET_NEW);
        form.clearErrors("target_choice");
        setPicked(null);
        clearServerErrors();
    };
    const checkLines = (slugs: string[]) => {
        form.setValue("lines", form.getValues("lines").map((row) => ({ ...row, checked: slugs.includes(row.line_slug) })), { shouldDirty: true, shouldValidate: isSubmitted });
        resetTarget();
    };
    const chooseSupplier = (supplier: ChosenSupplier) => {
        setChosen(supplier);
        form.setValue("supplier_slug", supplier.slug, { shouldDirty: true, shouldValidate: true });
        // The note rule follows the supplier (BR11): an error of the other rule must not stay.
        if (isSubmitted) void form.trigger("note");
        resetTarget();
    };
    const chooseTarget = (choice: string, target: PreviewTarget | null) => {
        setPicked(target);
        form.setValue("target_choice", choice, { shouldDirty: true });
        form.clearErrors("target_choice");
        clearServerErrors();
    };

    /** The toast names what this send did, so a resend after another edit still tells the first body (ui.md → Toasts). */
    const savedTextOf = (body: ReturnType<typeof toSupplierChangeRequest>) => (response: ResponseSupplierChangeDTO): string => {
        if (response.target === null) return `Supplier ${formatPoNumberLabel(po)} diubah ke ${chosen?.name ?? body.supplier_slug}`;
        const count = `${body.lines?.length ?? 0} item dipindah ke`;
        if (response.target.created) return `${count} ${formatPoNumberLabel({ po_number: null, slug: response.target.slug })} (draft baru)`;
        return `${count} ${picked ? draftRowLabel(picked) : formatPoNumberLabel({ po_number: null, slug: response.target.slug })}`;
    };
    const submit = form.handleSubmit(async (formValues) => {
        if (locked) return;
        const body = toSupplierChangeRequest(formValues, scope);
        savedText.current = savedTextOf(body);
        clearServerErrors();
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
        clearServerErrors();
        void detail.refetch();
    };
    const previewData = previewInput === null ? undefined : preview.data;
    const receiving = whole ? previewData?.drafts[0] : previewData?.drafts.find((draft) => draft.slug !== po.slug) ?? previewData?.drafts[0];
    const blockers = [...(previewData?.blockers ?? []), ...(serverAlert?.kind === "blockers" ? serverAlert.blockers : [])];
    // A refused input (a quantity that the item unit cannot hold) says why; a second read gives the same answer.
    const previewRefusal = preview.error instanceof ApiClientError && preview.error.status === 400 ? preview.error.message : null;
    const optionalNote = keepsSupplier(values, scope);
    const disabledReason = uncertain ? "Status belum pasti. Pilih Periksa Data atau Kirim Ulang."
        : !whole && targetChoice === SUPPLIER_CHANGE_TARGET_EXISTING ? "Pilih draft tujuan" : null;

    const note = (
        <div className="flex flex-col gap-2">
            <h3 id="supplier-change-note" className="text-sm font-semibold">
                Catatan perubahan{optionalNote ? <span className="ml-1 font-normal text-muted-foreground">(opsional)</span> : <span className="ml-1 text-destructive">*</span>}
            </h3>
            <TextareaForm name="note" control={form.control} aria-labelledby="supplier-change-note" placeholder="Alasan perubahan..."
                error={errors.note} maxLength={500} disabled={locked} />
        </div>
    );

    const outcome = (
        <>
            {uncertain && (
                <SupplierChangeUncertainNotice
                    reloadError={change.reloadError} error={change.error} canResend={change.canResend} busy={change.isSaving}
                    onCheck={() => void change.checkData()} onResend={() => void resend()}
                />
            )}
            {serverAlert && <SupplierChangeAlert alert={serverAlert} onReload={reload} />}
            {errors.root?.message && <Alert variant="destructive"><AlertDescription>{errors.root.message}</AlertDescription></Alert>}
        </>
    );

    return (
        <Form methods={form} onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
            <DraftActionPanelForm
                guard={guard} uncertain={uncertain} saving={change.isSaving} onDiscardKey={change.discard} onClose={onClose}
                blockers={blockers} warnings={previewData?.warnings ?? []} disabledReason={disabledReason} previewLoading={preview.isLoading}
                primary={{ label: "Simpan", pendingLabel: "Menyimpan...", variant: "success" }} outcome={outcome} noteSlot={note}
            >
                <SupplierChangeLinesSection
                    po={po} lines={lines} rows={rows} control={form.control} disabled={locked}
                    error={errors.lines?.root?.message ?? errors.lines?.message} onCheck={checkLines}
                />
                <SupplierChangeSupplierSection
                    current={{ slug: po.supplier.slug, name: po.supplier.name, category: po.category, currency: po.currency }} chosen={chosen}
                    options={options.data} isLoading={options.isLoading} error={options.error} onRetry={() => void options.refetch()}
                    itemNameOf={itemNameOf} disabled={locked} fieldError={errors.supplier_slug?.message} onChange={chooseSupplier}
                />
                {supplierSlug !== "" && !whole && (
                    <SupplierChangeTargetSection
                        targets={previewData?.targets} picked={picked} value={targetChoice} disabled={locked}
                        fieldError={errors.target_choice?.message} onChange={chooseTarget}
                    />
                )}
                {previewInput !== null && (preview.error !== null && !preview.isLoading ? (
                    <Alert variant="destructive">
                        <AlertDescription className="flex flex-wrap items-center gap-3">
                            {previewRefusal ?? "Dampak perubahan gagal dimuat."}
                            {previewRefusal === null && <Button type="button" size="sm" variant="outline" onClick={() => void preview.refetch()}>Coba Lagi</Button>}
                        </AlertDescription>
                    </Alert>
                ) : (
                    <>
                        <div className="flex flex-col gap-3">
                            <h3 className="text-sm font-semibold">Dampak</h3>
                            <DraftActionPreviewRegion isLoading={preview.isLoading} label="Dampak">
                                {previewData && receiving && <SupplierChangeImpactSection lines={previewData.lines} currency={receiving.currency_after} beforeCurrency={po.currency} />}
                            </DraftActionPreviewRegion>
                        </div>
                        <div className="flex flex-col gap-3">
                            <h3 className="text-sm font-semibold">Ringkasan</h3>
                            <DraftActionPreviewRegion isLoading={preview.isLoading} label="Ringkasan">
                                {previewData && <SupplierChangeSummarySection drafts={previewData.drafts} originSlug={po.slug} originCurrency={po.currency} />}
                            </DraftActionPreviewRegion>
                        </div>
                    </>
                ))}
            </DraftActionPanelForm>
        </Form>
    );
}
