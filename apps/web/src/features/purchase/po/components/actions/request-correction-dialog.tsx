import { useEffect, useState } from "react";
import { XCircle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useActionPurchaseOrder } from "../../use.po";
import { buildCorrectionRequest, getPreviousOutcomes, type SuggestionDraft, type SuggestionDrafts } from "../../po-corrections";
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
    const [reason, setReason] = useState("");
    const [drafts, setDrafts] = useState<SuggestionDrafts>({});
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [reasonError, setReasonError] = useState<string | null>(null);
    const [rootError, setRootError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        setReason("");
        setDrafts({});
        setErrors({});
        setReasonError(null);
        setRootError(null);
    }, [open, po.slug]);

    const updateDraft = (key: string, next: SuggestionDraft) => {
        setDrafts((current) => ({ ...current, [key]: next }));
        setErrors((current) => {
            if (!(key in current)) return current;
            const { [key]: _removed, ...rest } = current;
            return rest;
        });
    };

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        const result = buildCorrectionRequest(po, drafts, reason, currentVersion);
        setErrors(result.errors);
        setReasonError(result.reasonError ?? null);
        if (!result.body) return;
        setRootError(null);
        requestCorrection.mutate(
            { slug: po.slug, body: result.body },
            {
                onSuccess: () => onOpenChange(false),
                onError: (error) => {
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

                <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
                    <PoCorrectionOutcomes outcomes={getPreviousOutcomes(po)} currency={po.currency} />

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="correction-reason" className="text-[10px] font-extrabold uppercase text-muted-foreground">
                            Alasan umum <span className="text-destructive">*</span>
                        </Label>
                        <Textarea
                            id="correction-reason"
                            maxLength={500}
                            placeholder="Jelaskan kenapa PO ini perlu dikoreksi"
                            value={reason}
                            onChange={(event) => { setReason(event.target.value); setReasonError(null); }}
                            aria-invalid={reasonError ? true : undefined}
                            className={reasonError ? "border-destructive" : undefined}
                        />
                        {reasonError && <p className="text-[11px] text-destructive">{reasonError}</p>}
                    </div>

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
                </form>
            </DialogContent>
        </Dialog>
    );
}
