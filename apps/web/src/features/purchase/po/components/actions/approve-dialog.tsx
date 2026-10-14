import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { z } from "zod";
import type { ApiClientError } from "@/lib/api";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionPurchaseOrder, usePurchaseOrderApprovalPreview } from "../../use.po";
import { getPreviousOutcomes } from "../../po-corrections";
import { PoCorrectionOutcomes } from "../po-correction-outcomes";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";

const ApiErrorCodeSchema = z.object({ code: z.string() });
const apiErrorCode = (error: ApiClientError): string | null => {
    const parsed = ApiErrorCodeSchema.safeParse(error.body);
    return parsed.success ? parsed.data.code : null;
};

export function ApproveDialog({
    open,
    onOpenChange,
    po,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
}) {
    const { approve, refreshAfterConflict } = useActionPurchaseOrder();
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: po.version, refreshAfterConflict });
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const notify = useSetAtom(notificationAtom);
    const preview = usePurchaseOrderApprovalPreview(po.slug, currentVersion, open);
    // Approve only what is on screen: a settled preview computed for the version being confirmed.
    const previewMatchesVersion = preview.data?.version === currentVersion;
    const canApprove = preview.isSuccess && !preview.isFetching && previewMatchesVersion;
    // The server already moved past the version this tab holds (e.g. corrected and resubmitted):
    // offer the same reload as a version conflict so the dialog can catch up.
    const serverVersionAhead = preview.data !== undefined && !previewMatchesVersion && !preview.isFetching;
    
    useEffect(() => {
        if (open) setErrorMessage(null);
    }, [open, po.slug, po.version]);

    const submit = () => {
        approve.mutate(
            { slug: po.slug, body: { expected_version: currentVersion, expected_exchange_rate_history_id: preview.data?.exchange_rate_history_id ?? null } },
            {
                onSuccess: (data) => {
                    onOpenChange(false);
                    notify({
                        title: "PO Disetujui",
                        message: `Nomor PO ${data.po_number} berhasil diterbitkan.`,
                    });
                },
                onError: (error) => {
                    setErrorMessage(error.message);
                    // A moved rate is not a version conflict: the approve mutation already invalidates the
                    // preview, so the dialog just waits for the new rate; only a real 409 marks the PO stale.
                    if (error.status === 409 && apiErrorCode(error) !== "PURCHASE_EXCHANGE_RATE_CHANGED") markStale();
                },
            },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-success/10 p-2.5">
                        <CheckCircle2 className="size-5 text-success" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Setujui PO
                        </DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            Setujui draft PO ini. Nomor PO resmi akan diterbitkan.
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {(isStale || serverVersionAhead) && <PoConflictNotice reloading={isReloading} onReload={() => void reload().catch(() => undefined)} />}
                
                <div className="rounded-md border border-border p-3 text-sm">
                    <div className="grid grid-cols-2 gap-2">
                        <span className="text-muted-foreground">Supplier:</span>
                        <span className="font-medium">{po.supplier.name}</span>
                        <span className="text-muted-foreground">Total ({po.currency}):</span>
                        <span className="font-medium tabular-nums">{formatCurrencyAmount(preview.data?.total_amount ?? po.total_amount, po.currency)}</span>
                        <span className="text-muted-foreground">Tagihan supplier:</span>
                        <span className="font-medium tabular-nums">{formatCurrencyAmount(preview.data?.supplier_payable_amount ?? po.supplier_payable_amount, po.currency)}</span>
                        {(preview.data?.third_party_amount ?? 0) > 0 && <><span className="text-muted-foreground">Pihak ketiga:</span><span className="font-medium tabular-nums">{formatCurrencyAmount(preview.data?.third_party_amount ?? 0, po.currency)}</span></>}
                        <span className="text-muted-foreground">Item:</span>
                        <span className="font-medium">{po.item_count} baris</span>
                    </div>
                </div>

                <div className="flex flex-col gap-1.5 rounded-md border border-primary/25 bg-primary/5 p-3 text-sm">
                    <p className="text-[10px] font-black uppercase tracking-widest text-primary">Kurs yang akan dikunci</p>
                    {preview.isPending && <p className="text-xs text-muted-foreground">Memuat kurs master…</p>}
                    {preview.isError && (
                        <div className="flex flex-wrap items-center gap-2">
                            <p role="alert" className="text-xs text-destructive">{preview.error.message}</p>
                            <Button type="button" variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => void preview.refetch()}>Coba lagi</Button>
                        </div>
                    )}
                    {serverVersionAhead && (
                        <p role="alert" className="text-xs font-semibold text-warning">Pratinjau dibuat untuk versi PO lain. Muat ulang data PO sebelum menyetujui.</p>
                    )}
                    {preview.data && (
                        <>
                            <p className="font-bold tabular-nums text-foreground">
                                {preview.data.currency === "IDR"
                                    ? "IDR · kurs 1"
                                    : `${preview.data.currency} ${preview.data.exchange_rate.toLocaleString("id-ID")}${preview.data.fetched_at ? ` · per ${preview.data.fetched_at.toLocaleString("id-ID")}` : ""}`}
                            </p>
                            {preview.data.stale && preview.data.fetched_at && (
                                <p className="text-xs font-semibold text-warning">Kurs per {preview.data.fetched_at.toLocaleDateString("id-ID")}, belum diperbarui.</p>
                            )}
                            <p className="tabular-nums text-foreground">
                                Total IDR: <span className="font-bold">{formatIdr(preview.data.total_amount_idr)}</span>
                                <span className="text-xs text-muted-foreground"> (estimasi draft {formatIdr(preview.data.draft_total_amount_idr)}{preview.data.draft_total_amount_idr > 0
                                    ? `, ${preview.data.total_amount_idr >= preview.data.draft_total_amount_idr ? "+" : ""}${(((preview.data.total_amount_idr - preview.data.draft_total_amount_idr) / preview.data.draft_total_amount_idr) * 100).toFixed(2).replace(".", ",")}%`
                                    : ""})</span>
                            </p>
                        </>
                    )}
                </div>
                <PoCorrectionOutcomes outcomes={getPreviousOutcomes(po)} currency={po.currency} />

                {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
                <div className="flex items-center justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button size="sm" variant="default" disabled={approve.isPending || isReloading || !canApprove} onClick={submit}>
                        {approve.isPending ? "Memproses..." : "Setujui"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
