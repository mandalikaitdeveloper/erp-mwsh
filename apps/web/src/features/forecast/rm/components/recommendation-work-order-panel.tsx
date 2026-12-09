import { useEffect, useState } from "react";
import { useSetAtom } from "jotai";
import { CheckCircle2, ClipboardList, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Can } from "@/components/auth/can";
import { ApiClientError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { errorAtom, setNotificationAtom } from "@/shared/store";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponsePurchaseRmCandidateCorrectionDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { useActionApproveRmWorkOrder, useActionDeleteRmCorrection, useFormRmCorrection } from "../use.recommendation-work-order";

type Props = {
    scope: PurchaseOrderCategoryDTO;
    itemId: string;
    sku: string;
    month: number;
    year: number;
    /** `null`: the period has no Work Order yet. Only the correction step shows. */
    workOrder: { id: number; version: number; status: "DRAFT" | "APPROVED"; quantity: number } | null;
    correction: ResponsePurchaseRmCandidateCorrectionDTO;
    uom?: string | null;
};

const formatQty = (value: number) => value.toLocaleString("id-ID", { maximumFractionDigits: 2 });

const failureMessage = (error: unknown, fallback: string) =>
    error instanceof ApiClientError
        ? error.status === 409 ? "Data berubah oleh proses lain. Muat ulang Rekomendasi lalu coba lagi" : error.message
        : fallback;

/**
 * Approval and correction of one item Work Order from the Recommendation table. It calls the item endpoints of
 * Forecast RM; the permission keys are those of the Purchase bucket of the item (BR21).
 */
export function RecommendationWorkOrderPanel({ scope, itemId, sku, month, year, workOrder, correction, uom }: Props) {
    const approve = useActionApproveRmWorkOrder();
    const saveCorrection = useFormRmCorrection();
    const deleteCorrection = useActionDeleteRmCorrection();
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(setNotificationAtom);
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
    const busy = approve.isPending || saveCorrection.isPending || deleteCorrection.isPending;

    const handleApprove = async () => {
        if (!workOrder) return;
        try {
            await approve.mutateAsync({ item_id: itemId, body: { work_order_id: workOrder.id, expected_version: workOrder.version, month, year } });
            setNotification({ title: "Work Order disetujui", message: "Supplier dapat dipilih untuk item ini." });
        } catch (error) {
            setError({ message: failureMessage(error, "Gagal menyetujui Work Order") });
        }
    };

    const submitCorrection = async () => {
        try {
            await saveCorrection.mutateAsync({
                item_id: itemId,
                body: { month, year, quantity: parsedQty, reason: reason.trim() === "" ? null : reason.trim(), expected_version: expectedVersion },
            });
            setNotification({ title: "Usulan koreksi", message: "Usulan koreksi disimpan" });
        } catch (error) {
            setError({ message: failureMessage(error, "Gagal menyimpan usulan koreksi") });
        }
    };

    const handleDelete = async () => {
        try {
            await deleteCorrection.mutateAsync({ item_id: itemId, body: { month, year, expected_version: expectedVersion } });
            setNotification({ title: "Usulan koreksi", message: "Usulan koreksi dihapus" });
        } catch (error) {
            setError({ message: failureMessage(error, "Gagal menghapus usulan koreksi") });
        } finally {
            setConfirmDelete(false);
        }
    };

    return (
        <section aria-label="Work Order rekomendasi" className="flex flex-col gap-4 rounded-md border border-border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2 ring-1 ring-primary/20">
                        <ClipboardList className="size-4 text-primary" aria-hidden />
                    </div>
                    <div>
                        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Work Order</p>
                        {workOrder === null ? (
                            <p className="text-sm font-semibold text-muted-foreground">Belum ada Work Order</p>
                        ) : (
                            <div className="flex items-center gap-2">
                                <span className="font-mono text-sm font-bold tabular-nums text-foreground">{formatQty(workOrder.quantity)} {uom ?? ""}</span>
                                <span className={cn("rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest", isDraft ? "border-warning/25 bg-warning/10 text-warning" : "border-success/25 bg-success/10 text-success")}>
                                    {workOrder.status}
                                </span>
                                <span className="text-[10px] text-muted-foreground">v{workOrder.version}</span>
                            </div>
                        )}
                    </div>
                </div>
                {workOrder?.status === "DRAFT" && (
                    <Can perm={poPermission(scope, "candidate-approve")}>
                        <Button type="button" size="sm" onClick={() => void handleApprove()} disabled={busy}>
                            <CheckCircle2 className="size-4" aria-hidden /> {approve.isPending ? "Menyetujui..." : "Setujui WO"}
                        </Button>
                    </Can>
                )}
            </div>

            {isDraft && (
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
                                <Label htmlFor="rm-correction-quantity" className="text-[10px] font-extrabold uppercase text-muted-foreground">Kuantitas koreksi</Label>
                                <Input id="rm-correction-quantity" type="number" min={0} step="0.01" value={quantity} onChange={(event) => setQuantity(event.target.value)} className="h-9 text-sm" />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="rm-correction-reason" className="text-[10px] font-extrabold uppercase text-muted-foreground">Catatan (opsional)</Label>
                                <Textarea id="rm-correction-reason" rows={2} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} className="min-h-9 text-sm" />
                            </div>
                        </div>
                        <div className="flex flex-wrap justify-end gap-2">
                            {hasCorrection && (
                                <Button type="button" variant="outline" size="sm" className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmDelete(true)} disabled={busy}>
                                    <Trash2 className="size-4" aria-hidden /> Hapus koreksi
                                </Button>
                            )}
                            <Button type="button" variant="outline" size="sm" onClick={() => void submitCorrection()} disabled={!validQty || busy}>
                                {saveCorrection.isPending ? "Menyimpan..." : "Simpan koreksi"}
                            </Button>
                        </div>
                        <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
                            <DialogContent className="max-w-sm">
                                <DialogHeader className="flex flex-row items-center gap-3">
                                    <div className="rounded-md bg-destructive/10 p-2.5"><Trash2 className="size-5 text-destructive" aria-hidden /></div>
                                    <div>
                                        <DialogTitle className="text-base font-bold text-foreground">Hapus Usulan Koreksi</DialogTitle>
                                        <p className="text-[11px] text-muted-foreground">{sku} · {month}/{year}</p>
                                    </div>
                                </DialogHeader>
                                <p className="text-sm text-muted-foreground">
                                    Usulan koreksi {correction?.quantity != null ? <strong className="text-foreground">{formatQty(correction.quantity)} {uom ?? ""}</strong> : null} akan dihapus dari rekomendasi. Kuantitas dan status Work Order tidak berubah. Tindakan ini tidak bisa dibatalkan.
                                </p>
                                <div className="flex justify-end gap-2 pt-2">
                                    <Button type="button" variant="ghost" size="sm" className="font-bold text-muted-foreground" onClick={() => setConfirmDelete(false)} disabled={deleteCorrection.isPending}>Batal</Button>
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
