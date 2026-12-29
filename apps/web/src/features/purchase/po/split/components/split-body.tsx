import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import type { PoSplitKindDTO, ResponseSplitDTO } from "@erp/shared/purchase/po/split/split.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { notificationAtom } from "@/shared/store";
import { DraftActionFooter, DraftActionPreviewRegion } from "@/features/purchase/po/draft-action/components/draft-action-footer";
import { draftActionAlertOf, type DraftActionAlert } from "@/features/purchase/po/draft-action/draft-action-errors";
import { poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import type { SplitKind } from "../split-search";
import {
    SPLIT_MAX_PARTS,
    SplitFormSchema,
    buildSplitFormDefaults,
    sentCellPath,
    sentKeepPath,
    toSplitPreviewRequest,
    toSplitRequest,
    unallocatedText,
    type SplitFormValues,
} from "../split-form.schema";
import { useActionSplitDraft, useSplitPreview } from "../use.split";
import { SplitLineTable } from "./split-line-table";
import { SplitPriorityResult, SplitResultList } from "./split-result";

const refusalOf = (text: string): DraftActionAlert => ({ kind: "message", text, reload: false, blockers: [] });

/** The Pisah Draft body (ui.md): the table (`kind=lines`) or the read-only Priority result, the preview, the reason, and "Pisahkan". */
export function SplitBody({ po, kind }: { po: ResponsePurchaseOrderDTO; kind: SplitKind }) {
    if ((po.items ?? []).length === 0) return <p className="text-sm text-muted-foreground">Draft ini belum memiliki baris</p>;
    return <SplitForm po={po} kind={kind === "priority" ? "PRIORITY" : "LINES"} />;
}

function SplitForm({ po, kind }: { po: ResponsePurchaseOrderDTO; kind: PoSplitKindDTO }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const notify = useSetAtom(notificationAtom);
    const [refusal, setRefusal] = useState<DraftActionAlert | null>(null);
    const form = useForm<SplitFormValues>({ resolver: zodResolver(SplitFormSchema), mode: "onChange", defaultValues: buildSplitFormDefaults(po, kind) });
    const values = form.watch();
    const valid = SplitFormSchema.safeParse(values).success;
    const unallocated = kind === "LINES" ? unallocatedText(values) : null;
    // The preview waits while an input is wrong or a "Sisa" is open: the cause shows beside "Pisahkan" instead.
    const input = valid && unallocated === null ? toSplitPreviewRequest(values) : null;
    const preview = useSplitPreview(po.slug, input);
    const outcome = useActionSplitDraft(po.slug, {
        // The page that stays after the save is the detail of the origin: a failed refresh shows the notice there (FQ08).
        onRefreshResult: (fresh) => {
            if (!fresh) notify({ title: "Purchase Order", message: "Draft dipisah, tetapi data terbaru belum termuat. Muat ulang halaman." });
        },
    });
    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const busy = outcome.isSaving || uncertain;

    // A changed input clears the last refusal; the input itself always stays (PU1 BR8).
    useEffect(() => {
        const subscription = form.watch(() => setRefusal(null));
        return () => subscription.unsubscribe();
    }, [form]);

    const rejection = outcome.postReplayRejection ?? outcome.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        const error = rejection.error;
        const alert = error instanceof ApiClientError ? draftActionAlertOf(error, { category: po.category }) : null;
        if (alert) setRefusal(alert);
        else {
            const handled = handleApiFormError<SplitFormValues>(error, form.setError, {
                // The request dropped the empty columns and the unnamed lines: map its index back to the cell (AC18).
                mapPath: (path) => {
                    if (!Array.isArray(path)) return null;
                    if (path[0] === "parts" && path[2] === "lines" && typeof path[1] === "number" && typeof path[3] === "number") {
                        return sentCellPath(form.getValues(), path[1], path[3]);
                    }
                    if (path[0] === "keep" && typeof path[1] === "number") return sentKeepPath(form.getValues(), path[1]);
                    return null;
                },
                onUnmappedIssue: (message) => setRefusal(refusalOf(message)),
            });
            if (!handled) setRefusal(refusalOf(error.message));
        }
        outcome.acknowledge(rejection.key);
    }, [rejection?.key]);

    const finish = (response: ResponseSplitDTO) => {
        notify({ title: "Purchase Order", message: `Draft dipisah menjadi ${response.created.length + 1} draft` });
        void navigate({ to: "/purchase/po/$slug", params: { slug: response.origin.slug } });
    };
    const submit = async () => {
        if (busy) return;
        const current = form.getValues();
        if (!SplitFormSchema.safeParse(current).success) return;
        try {
            const result = await outcome.submit(toSplitRequest(current));
            if (result.sent) finish(result.response);
        } catch { /* The outcome layer holds the failure; the effect above shows it. */ }
    };
    const resend = async () => {
        try {
            const result = await outcome.resend();
            if (result.sent) finish(result.response);
        } catch { /* The outcome layer holds the outcome. */ }
    };

    const setParts = (change: (parts: number[]) => number[]) =>
        form.setValue("lines", values.lines.map((line) => ({ ...line, parts: change(line.parts) })), { shouldValidate: true });

    let disabledReason: string | null = null;
    if (kind === "LINES") {
        if (!valid) disabledReason = "Periksa jumlah yang salah";
        else disabledReason = unallocated ?? (toSplitPreviewRequest(values) === null ? "Isi jumlah di minimal satu bagian" : null);
    }
    const blockers = refusal?.kind === "blockers" ? refusal.blockers : preview.data?.blockers ?? [];

    return (
        <Form methods={form} onSubmit={(event) => { event.preventDefault(); void submit(); }} noValidate className="flex flex-col gap-5">
            {uncertain && (
                <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={poOutcomeDescription(outcome.reloadError, outcome.error)}
                    actionLabel={outcome.canResend ? "Kirim Ulang" : undefined} onAction={outcome.canResend ? () => void resend() : undefined} disabled={outcome.isSaving} />
            )}
            {refusal?.kind === "message" && refusal.text && (
                <Alert variant="destructive">
                    <AlertDescription className="flex flex-wrap items-center gap-3">
                        {refusal.text}
                        {refusal.reload && <Button type="button" size="sm" variant="outline" onClick={() => void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(po.slug) })}>Muat Ulang</Button>}
                    </AlertDescription>
                </Alert>
            )}
            <fieldset disabled={busy} className="flex min-w-0 flex-col gap-5 border-0 p-0">
                {kind === "LINES" ? (
                    <SplitLineTable form={form} lines={values.lines} disabled={busy}
                        onAddPart={() => setParts((parts) => (parts.length >= SPLIT_MAX_PARTS ? parts : [...parts, 0]))}
                        onRemovePart={(index) => setParts((parts) => parts.filter((_, at) => at !== index))} />
                ) : <SplitPriorityResult po={po} />}
                <DraftActionPreviewRegion isLoading={preview.isLoading} label="Hasil">
                    {preview.error ? (
                        <Alert variant="destructive">
                            <AlertDescription className="flex flex-wrap items-center gap-3">
                                Hasil belum dapat dimuat
                                <Button type="button" size="sm" variant="outline" onClick={() => void preview.refetch()}>Coba Lagi</Button>
                            </AlertDescription>
                        </Alert>
                    ) : preview.data ? <SplitResultList drafts={preview.data.drafts} currency={po.currency} />
                        : <p className="text-sm text-muted-foreground">Isi jumlah sampai Sisa 0 untuk melihat hasil.</p>}
                </DraftActionPreviewRegion>
            </fieldset>
            <DraftActionFooter blockers={uncertain ? [] : blockers} warnings={[]} previewLoading={preview.isLoading} disabledReason={disabledReason}
                reasonSlot={uncertain ? undefined : <TextareaForm name="reason" control={form.control} label="Alasan (opsional)" placeholder="Alasan pemisahan..." maxLength={500} error={form.formState.errors.reason} />}
                primary={{ label: "Pisahkan", pendingLabel: "Memisahkan...", pending: outcome.isSaving, hidden: uncertain, onClick: () => void submit() }}
                cancel={{ dirty: form.formState.isDirty, uncertain, onLeave: () => void navigate({ to: "/purchase/po/$slug", params: { slug: po.slug } }), onDiscardKey: outcome.discard, disabled: outcome.isSaving }} />
        </Form>
    );
}
