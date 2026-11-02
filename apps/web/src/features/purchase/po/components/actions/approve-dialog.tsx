import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionPurchaseOrder, useDecisionIdempotencyKey, usePurchaseOrderApprovalPreview } from "../../use.po";
import { getPreviousOutcomes } from "../../po-corrections";
import { PoCorrectionOutcomes } from "../po-correction-outcomes";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import { useExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatCurrencyAmount, formatIdr, formatExchangeRate } from "@/lib/utils";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";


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
    // Approve locks the negotiated draft rate; the master (BI) rate is shown only for comparison (2026-10-23).
    const { rates, isLoading: ratesLoading } = useExchangeRates();
    const foreign = preview.data !== undefined && preview.data.currency !== "IDR" ? preview.data : undefined;
    const masterCandidate = foreign && foreign.currency !== "IDR" ? rates?.rates[foreign.currency] : undefined;
    const masterRate = typeof masterCandidate === "number" && masterCandidate > 0 ? masterCandidate : undefined;
    const masterDiffIdr = foreign && masterRate !== undefined
        ? Math.round(foreign.total_amount * (foreign.exchange_rate - masterRate))
        : undefined;
    
    useEffect(() => {
        if (open) setErrorMessage(null);
    }, [open, po.slug, po.version]);

    const decisionKey = useDecisionIdempotencyKey(open);

    const submit = () => {
        approve.mutate(
            { slug: po.slug, body: { expected_version: currentVersion, idempotency_key: decisionKey.keyFor(`${po.slug}:${currentVersion}`) } },
            {
                onSuccess: (data) => {
                    decisionKey.reset();
                    onOpenChange(false);
                    notify({
                        title: "PO Disetujui",
                        message: `Nomor PO ${data.po_number} berhasil diterbitkan.`,
                    });
                },
                onError: (error) => {
                    setErrorMessage(error.message);
                    if (error.status === 409) markStale();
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
                    {preview.isPending && <p className="text-xs text-muted-foreground">Memuat kurs…</p>}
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
                            {preview.data.currency === "IDR" ? (
                                <p className="font-bold tabular-nums text-foreground">IDR · kurs 1</p>
                            ) : (
                                <div className="grid grid-cols-2 gap-x-2 gap-y-1 tabular-nums">
                                    <span className="text-muted-foreground">Kurs kesepakatan:</span>
                                    <span className="font-bold text-foreground">{`${preview.data.currency} ${formatExchangeRate(preview.data.exchange_rate)}`}</span>
                                    {masterRate !== undefined && <>
                                        <span className="text-muted-foreground">Kurs master:</span>
                                        <span className="text-foreground">{`${preview.data.currency} ${formatExchangeRate(masterRate)}`}</span>
                                    </>}
                                    {masterDiffIdr !== undefined && masterDiffIdr !== 0 && <>
                                        <span className="text-muted-foreground">Selisih vs master:</span>
                                        <span className="font-semibold text-warning">{`${masterDiffIdr > 0 ? "+" : "-"}${formatIdr(Math.abs(masterDiffIdr))}`}</span>
                                    </>}
                                </div>
                            )}
                            {preview.data.currency !== "IDR" && masterRate === undefined && !ratesLoading && (
                                <p className="text-xs text-muted-foreground">Kurs master {preview.data.currency} tidak tersedia untuk pembanding.</p>
                            )}
                            {preview.data.stale && preview.data.fetched_at && (
                                <p className="text-xs font-semibold text-warning">Kurs master per {preview.data.fetched_at.toLocaleDateString("id-ID")}, belum diperbarui.</p>
                            )}
                            <p className="tabular-nums text-foreground">
                                Total IDR: <span className="font-bold">{formatIdr(preview.data.total_amount_idr)}</span>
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
