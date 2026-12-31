import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import type { ResponseSplitDTO } from "@erp/shared/purchase/po/split/split.schema";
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
import { SplitFormSchema, toSplitPreviewRequest, toSplitRequest, type SplitFormValues } from "../split-form.schema";
import { useActionSplitDraft, useSplitPreview } from "../use.split";
import { SplitPriorityResult, SplitResultList } from "./split-result";

const refusalOf = (text: string): DraftActionAlert => ({ kind: "message", text, reload: false, blockers: [] });

/** The Pisah Priority body (PU2 ui.md): the read-only Priority result, the preview, the reason, and "Pisahkan". */
export function SplitBody({ po }: { po: ResponsePurchaseOrderDTO }) {
    if ((po.items ?? []).length === 0) return <p className="text-sm text-muted-foreground">Draft ini belum memiliki baris</p>;
    return <SplitForm po={po} />;
}

function SplitForm({ po }: { po: ResponsePurchaseOrderDTO }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const notify = useSetAtom(notificationAtom);
    const [refusal, setRefusal] = useState<DraftActionAlert | null>(null);
    const form = useForm<SplitFormValues>({ resolver: zodResolver(SplitFormSchema), mode: "onChange", defaultValues: { expected_version: po.version, reason: "" } });
    // The frame mounts a new form for a new draft version, so the version of the form is the version of the draft.
    const preview = useSplitPreview(po.slug, toSplitPreviewRequest(form.getValues()));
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
                <SplitPriorityResult po={po} />
                <DraftActionPreviewRegion isLoading={preview.isLoading} label="Hasil">
                    {preview.error ? (
                        <Alert variant="destructive">
                            <AlertDescription className="flex flex-wrap items-center gap-3">
                                Hasil belum dapat dimuat
                                <Button type="button" size="sm" variant="outline" onClick={() => void preview.refetch()}>Coba Lagi</Button>
                            </AlertDescription>
                        </Alert>
                    ) : preview.data && <SplitResultList drafts={preview.data.drafts} currency={po.currency} />}
                </DraftActionPreviewRegion>
            </fieldset>
            <DraftActionFooter blockers={uncertain ? [] : blockers} warnings={[]} previewLoading={preview.isLoading}
                reasonSlot={uncertain ? undefined : <TextareaForm name="reason" control={form.control} label="Alasan (opsional)" placeholder="Alasan pemisahan..." maxLength={500} error={form.formState.errors.reason} />}
                primary={{ label: "Pisahkan", pendingLabel: "Memisahkan...", pending: outcome.isSaving, hidden: uncertain, onClick: () => void submit() }}
                cancel={{ dirty: form.formState.isDirty, uncertain, onLeave: () => void navigate({ to: "/purchase/po/$slug", params: { slug: po.slug } }), onDiscardKey: outcome.discard, disabled: outcome.isSaving }} />
        </Form>
    );
}
