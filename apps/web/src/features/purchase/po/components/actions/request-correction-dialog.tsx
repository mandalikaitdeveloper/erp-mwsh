import { useEffect, useState } from "react";
import { XCircle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useForm } from "react-hook-form";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { apiErrorCode } from "@/lib/api";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { useActionPurchaseOrder, useDecisionIdempotencyKey } from "@/features/purchase/po/use.po";
import { buildCorrectionRequest, getPreviousOutcomes, type SuggestionDraft, type SuggestionDrafts } from "@/features/purchase/po/po-corrections";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { PoCorrectionOutcomes } from "../po-correction-outcomes";
import { RequestCorrectionRows } from "./request-correction-rows";
import { useConflictReload } from "./use-conflict-reload";

export function RequestCorrectionDialog({
    open,
    onOpenChange,
    po,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
}) {
    const { requestCorrection, refreshAfterConflict } = useActionPurchaseOrder();
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: po.version, refreshAfterConflict });
    // The general reason lives in the form; per-row drafts stay in state because their keys
    // (`PO_ITEM:<slug>:<field>`) are not react-hook-form paths. Validation runs through the shared
    // request schema inside buildCorrectionRequest.
    const decisionKey = useDecisionIdempotencyKey(open);
    const form = useForm<{ reason: string }>({ defaultValues: { reason: "" } });
    const [drafts, setDrafts] = useState<SuggestionDrafts>({});
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [rootError, setRootError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        form.reset({ reason: "" });
        setDrafts({});
        setErrors({});
        setRootError(null);
    }, [open, po.slug, form]);

    const updateDraft = (key: string, next: SuggestionDraft) => {
        setDrafts((current) => ({ ...current, [key]: next }));
        setErrors((current) => {
            if (!(key in current)) return current;
            const { [key]: _removed, ...rest } = current;
            return rest;
        });
    };

    const submit = ({ reason }: { reason: string }) => {
        const result = buildCorrectionRequest(po, drafts, reason, currentVersion);
        setErrors(result.errors);
        if (result.reasonError) form.setError("reason", { message: result.reasonError });
        else form.clearErrors("reason");
        setRootError(result.formError ?? null);
        if (!result.body) return;
        requestCorrection.mutate(
            { slug: po.slug, body: { ...result.body, idempotency_key: decisionKey.keyFor(JSON.stringify([po.slug, result.body])) } },
            {
                onSuccess: () => {
                    decisionKey.reset();
                    onOpenChange(false);
                },
                onError: (error) => {
                    // The server holds the key for another payload: release it so the next send is a new command.
                    if (error.status === 409 && apiErrorCode(error) === PURCHASE_ORDER_ERROR_CODE.IDEMPOTENCY_CONFLICT) decisionKey.reset();
                    if (error.status === 409) markStale();
                    else setRootError(error.message);
                },
            },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-destructive/10 p-2.5">
                        <XCircle className="size-5 text-destructive" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Minta Koreksi PO</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            PO kembali ke DRAFT. Usulan tidak mengubah PO; pembuat yang memutuskan.
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().catch(() => undefined)} />}

                <Form methods={form} onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4">
                    <PoCorrectionOutcomes outcomes={getPreviousOutcomes(po)} currency={po.currency} />

                    <TextareaForm
                        name="reason"
                        control={form.control}
                        // No native `required`: it would block submit before the shared-schema message shows.
                        label="Catatan umum *"
                        maxLength={500}
                        placeholder="Jelaskan kenapa PO ini perlu dikoreksi"
                        error={form.formState.errors.reason}
                    />

                    <div className="flex flex-col gap-1 border-t border-border pt-4">
                        <p className="text-sm font-semibold text-foreground">Usulan per baris (opsional)</p>
                        <p className="text-[11px] text-muted-foreground">Pilih baris yang perlu diubah lalu isi nilai usulannya.</p>
                    </div>
                    <RequestCorrectionRows po={po} value={drafts} errors={errors} onChange={updateDraft} />

                    {rootError && <p role="alert" className="text-sm text-destructive">{rootError}</p>}
                    <div className="flex items-center justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" size="sm" variant="destructive" disabled={requestCorrection.isPending || isReloading}>
                            {requestCorrection.isPending ? "Memproses..." : "Minta Koreksi"}
                        </Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
