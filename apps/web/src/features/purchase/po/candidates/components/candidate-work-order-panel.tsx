import { useEffect, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { isActAsAtom } from "@/features/auth/auth.store";
import { CheckCircle2, ClipboardList, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Can } from "@/components/auth/can";
import { cn, formatIdr, formatUnitPrice } from "@/lib/utils";
import { errorAtom, setNotificationAtom } from "@/shared/store";
import type { PurchaseOrderCategoryDTO, SupplierCurrencyDTO } from "@erp/shared";
import type { ResponsePurchaseRmCandidateCorrectionDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { CANDIDATE_RATE_ESTIMATE_NOTE, formatCandidateAmount, formatCandidateUnitPrice, formatRateSourceLabel, type CandidateRowRate } from "../candidates.totals";
import { candidateActionErrorMessage } from "../candidates.errors";
import { ACT_AS_APPROVE_REASON, useActionApproveCandidateWorkOrder, useActionDeleteCandidateCorrection, useFormCandidateCorrection } from "../use.candidates";

export type CandidateWorkOrderPanelProps = {
    scope: PurchaseOrderCategoryDTO;
    itemId: string;
    /** SKU of the item, shown in the delete-correction dialog. */
    itemLabel?: string | undefined;
    month: number;
    year: number;
    /** `null`: the period has no Work Order yet. Only the correction step shows (Recommendation). */
    workOrder: { id: number; version: number; status: "DRAFT" | "APPROVED"; quantity: number } | null;
    correction: ResponsePurchaseRmCandidateCorrectionDTO;
    /** False for a Prodev bucket: no correction control, because the server refuses one (BR21). */
    canCorrect?: boolean;
    /** "General" or "Prodev · …"; set only when the RM has a Prodev bucket (BR11). */
    sourceLabel?: string | null;
    uom?: string | null;
    /**
     * Preferred supplier price for the estimate. `rate` is the row's IDR rate (locked at approval or live) or null;
     * `lockStatus` ("kurs terkunci <tanggal>" / "belum terkunci" / null) is shown when no rate number is available.
     */
    estimate?: { unit_price: number; currency: SupplierCurrencyDTO; supplier_name: string; rate: CandidateRowRate | null; lockStatus: string | null };
};

const formatQty = (value: number) => value.toLocaleString("id-ID", { maximumFractionDigits: 2 });

const conflictMessage = candidateActionErrorMessage;

/**
 * Approval and correction for one candidate Work Order. Both live here, not in
 * Forecast RM, because a Work Order is only acted on by Purchasing before it
 * enters a Draft PO. Once APPROVED the correction step is over and the sheet
 * moves straight to supplier selection.
 */
export function CandidateWorkOrderPanel({ scope, itemId, itemLabel, month, year, workOrder, correction, canCorrect = true, sourceLabel = null, uom, estimate }: CandidateWorkOrderPanelProps) {
    const approve = useActionApproveCandidateWorkOrder(scope);
    const saveCorrection = useFormCandidateCorrection(scope);
    const deleteCorrection = useActionDeleteCandidateCorrection(scope);
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(setNotificationAtom);
    // The WO approve is `forbidActAs` (api.md:252): an act-as session has the action disabled and sends nothing (P1-R1-F6).
    const actAs = useAtomValue(isActAsAtom);
    const [quantity, setQuantity] = useState("");
    const [reason, setReason] = useState("");
    const [confirmDelete, setConfirmDelete] = useState(false);

    useEffect(() => {
        setQuantity(correction?.quantity != null ? String(correction.quantity) : "");
        setReason(correction?.reason ?? "");
    }, [correction?.quantity, correction?.reason, correction?.version, itemId]);

    // A correction is open with no Work Order or a DRAFT one; APPROVED closes it.
    const isDraft = workOrder === null || workOrder.status === "DRAFT";
    const hasCorrection = correction?.quantity != null;
    const trimmedQty = quantity.trim();
    const parsedQty = Number(trimmedQty);
    const validQty = trimmedQty !== "" && Number.isFinite(parsedQty) && parsedQty >= 0;
    const expectedVersion = correction?.version ?? 0;

    const handleApprove = async () => {
        if (!workOrder || actAs) return;
        try {
            await approve.mutateAsync({ itemId, body: { work_order_id: workOrder.id, expected_version: workOrder.version, month, year } });
            setNotification({ title: "Work Order disetujui", message: "Supplier dapat dipilih untuk bahan baku ini." });
        } catch (error) {
            setError({ message: conflictMessage(error, "Gagal menyetujui Work Order") });
        }
    };

    const submitCorrection = async (nextQuantity: number) => {
        try {
            await saveCorrection.mutateAsync({
                itemId,
                body: { month, year, quantity: nextQuantity, reason: reason.trim() === "" ? null : reason.trim(), expected_version: expectedVersion },
            });
            setNotification({ title: "Usulan koreksi", message: "Usulan koreksi disimpan" });
        } catch (error) {
            setError({ message: conflictMessage(error, "Gagal menyimpan usulan koreksi") });
        }
    };

    const handleDelete = async () => {
        try {
            await deleteCorrection.mutateAsync({ itemId, body: { month, year, expected_version: expectedVersion } });
            setNotification({ title: "Usulan koreksi", message: "Usulan koreksi dihapus" });
            setConfirmDelete(false);
        } catch (error) {
            setConfirmDelete(false);
            setError({ message: conflictMessage(error, "Gagal menghapus usulan koreksi") });
        }
    };

    return (
        <section aria-label="Work Order kandidat" className="flex flex-col gap-4 rounded-md border border-border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2 ring-1 ring-primary/20">
                        <ClipboardList className="size-4 text-primary" aria-hidden />
                    </div>
                    <div>
                        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Work Order</p>
                        {sourceLabel !== null && <p className="text-[10px] text-muted-foreground">{sourceLabel}</p>}
                        {workOrder === null ? (
                            <p className="text-sm font-semibold text-muted-foreground">Belum ada Work Order</p>
                        ) : (
                        <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                                {formatQty(workOrder.quantity)} {uom ?? ""}
                            </span>
                            <span
                                className={cn(
                                    "rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                                    isDraft ? "border-warning/25 bg-warning/10 text-warning" : "border-success/25 bg-success/10 text-success",
                                )}
                            >
                                {workOrder.status}
                            </span>
                            <span className="text-[10px] text-muted-foreground">v{workOrder.version}</span>
                        </div>
                        )}
                    </div>
                    {estimate && workOrder && (
                        <div className="border-l border-border pl-3">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Estimasi Harga</p>
                            <div className="flex flex-wrap items-baseline gap-x-2">
                                <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                                    {formatCandidateAmount(workOrder.quantity * estimate.unit_price, estimate.currency)}
                                </span>
                                {estimate.currency !== "IDR" && (
                                    estimate.rate !== null ? (
                                        <span className="font-mono text-xs font-semibold tabular-nums text-muted-foreground">
                                            {`≈ ${formatIdr(workOrder.quantity * estimate.unit_price * estimate.rate.rate)}`}
                                        </span>
                                    ) : (
                                        <span className="text-[10px] font-semibold text-warning">Kurs {estimate.currency} belum tersedia</span>
                                    )
                                )}
                            </div>
                            <p className="text-[10px] text-muted-foreground">
                                {estimate.supplier_name} · {formatCandidateUnitPrice(estimate.unit_price, estimate.currency)}/{uom ?? "unit"}
                                {estimate.currency !== "IDR" && estimate.rate !== null
                                    ? ` (≈ ${formatUnitPrice(estimate.unit_price * estimate.rate.rate, "IDR")}) · ${formatRateSourceLabel(estimate.rate)} ${estimate.currency} 1 = ${formatIdr(estimate.rate.rate)}`
                                    : estimate.currency !== "IDR" && estimate.lockStatus !== null
                                        ? ` · ${estimate.lockStatus}`
                                    : ""}
                            </p>
                            {estimate.currency !== "IDR" && <p className="text-[10px] text-muted-foreground">{CANDIDATE_RATE_ESTIMATE_NOTE}</p>}
                        </div>
                    )}
                </div>
                {workOrder?.status === "DRAFT" && (
                    <Can perm={poPermission(scope, "candidate-approve")}>
                        <div className="flex flex-col items-end gap-1">
                            <Button type="button" size="sm" onClick={() => void handleApprove()} disabled={approve.isPending || actAs}>
                                <CheckCircle2 className="size-4" aria-hidden /> {approve.isPending ? "Menyetujui..." : "Setujui WO"}
                            </Button>
                            {actAs && <p className="text-[10px] text-muted-foreground">{ACT_AS_APPROVE_REASON}</p>}
                        </div>
                    </Can>
                )}
            </div>

            {isDraft && canCorrect && (
            <div className="flex flex-col gap-2 border-t border-border pt-3">
                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Usulan Koreksi</p>
                <p className="text-xs text-muted-foreground">
                    {hasCorrection && correction
                        ? <>Saat ini <strong className="text-foreground">{formatQty(correction.quantity ?? 0)} {uom ?? ""}</strong>{correction.reason ? ` · ${correction.reason}` : ""}</>
                        : "Belum ada usulan koreksi. Usulan tidak mengubah kuantitas atau status Work Order."}
                </p>
                <Can perm={poPermission(scope, "candidate-correction")}>
                    <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="candidate-correction-quantity" className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                Kuantitas koreksi
                            </Label>
                            <Input
                                id="candidate-correction-quantity"
                                type="number"
                                min={0}
                                step="0.01"
                                value={quantity}
                                onChange={(event) => setQuantity(event.target.value)}
                                className="h-9 text-sm"
                            />
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="candidate-correction-reason" className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                Catatan (opsional)
                            </Label>
                            <Textarea
                                id="candidate-correction-reason"
                                rows={2}
                                maxLength={500}
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                className="min-h-9 text-sm"
                            />
                        </div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                        {hasCorrection && (
                            <Button type="button" variant="outline" size="sm" className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmDelete(true)} disabled={deleteCorrection.isPending || saveCorrection.isPending}>
                                <Trash2 className="size-4" aria-hidden /> Hapus koreksi
                            </Button>
                        )}
                        <Button type="button" variant="outline" size="sm" onClick={() => void submitCorrection(parsedQty)} disabled={!validQty || saveCorrection.isPending || deleteCorrection.isPending}>
                            {saveCorrection.isPending ? "Menyimpan..." : "Simpan koreksi"}
                        </Button>
                    </div>
                    <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
                        <DialogContent className="max-w-sm">
                            <DialogHeader className="flex flex-row items-center gap-3">
                                <div className="rounded-md bg-destructive/10 p-2.5">
                                    <Trash2 className="size-5 text-destructive" aria-hidden />
                                </div>
                                <div>
                                    <DialogTitle className="text-base font-bold text-foreground">Hapus Usulan Koreksi</DialogTitle>
                                    <p className="text-[11px] text-muted-foreground">{itemLabel ?? itemId} · {month}/{year}</p>
                                </div>
                            </DialogHeader>
                            <p className="text-sm text-muted-foreground">
                                Usulan koreksi {correction?.quantity != null ? <strong className="text-foreground">{formatQty(correction.quantity)} {uom ?? ""}</strong> : null} akan dihapus dari Rekomendasi. Kuantitas dan status Work Order tidak berubah. Tindakan ini tidak bisa dibatalkan.
                            </p>
                            <div className="flex justify-end gap-2 pt-2">
                                <Button type="button" variant="ghost" size="sm" className="font-bold text-muted-foreground" onClick={() => setConfirmDelete(false)} disabled={deleteCorrection.isPending}>
                                    Batal
                                </Button>
                                <Button type="button" variant="destructive" size="sm" className="font-bold" disabled={deleteCorrection.isPending} onClick={() => void handleDelete()}>
                                    {deleteCorrection.isPending ? "Menghapus..." : "Hapus"}
                                </Button>
                            </div>
                        </DialogContent>
                    </Dialog>
                </Can>
            </div>
            )}
        </section>
    );
}
