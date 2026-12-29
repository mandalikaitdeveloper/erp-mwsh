import { useEffect, useState } from "react";
import { useSetAtom } from "jotai";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, ClipboardList, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Can } from "@/components/auth/can";
import { ApiClientError } from "@/lib/api";
import { workOrderLinkedMessage } from "@/features/forecast/recommendation/recommendation.errors";
import { cn, formatQuantity } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom, setNotificationAtom } from "@/shared/store";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponsePurchaseRmCandidateCorrectionDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { poPermission } from "@/features/purchase/po/po-permissions";
import {
    EMPTY_CORRECTION_FORM,
    RecommendationCorrectionFormSchema,
    toRecommendationCorrectionFormValues,
    toRecommendationCorrectionRequest,
    type RecommendationCorrectionFormValues,
} from "../recommendation-correction-form.schema";
import { isLegacyClosed, LEGACY_CLOSED_MESSAGE } from "../sign-off/sign-off.errors";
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

const failureMessage = (error: unknown, fallback: string) =>
    isLegacyClosed(error) ? LEGACY_CLOSED_MESSAGE
        : workOrderLinkedMessage(error) ?? (error instanceof ApiClientError
            ? error.status === 409 ? "Data berubah oleh proses lain. Muat ulang Rekomendasi lalu coba lagi" : error.message
            : fallback);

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
    const [confirmDelete, setConfirmDelete] = useState(false);
    const form = useForm<RecommendationCorrectionFormValues>({
        resolver: zodResolver(RecommendationCorrectionFormSchema),
        defaultValues: EMPTY_CORRECTION_FORM,
    });

    useEffect(() => {
        form.reset(correction ? toRecommendationCorrectionFormValues(correction) : EMPTY_CORRECTION_FORM);
    }, [correction, itemId, form]);

    // A correction is open with no Work Order or a DRAFT one; APPROVED closes it.
    const isDraft = workOrder === null || workOrder.status === "DRAFT";
    const hasCorrection = correction?.quantity != null;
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

    const submitCorrection = async (values: RecommendationCorrectionFormValues) => {
        try {
            await saveCorrection.mutateAsync({
                item_id: itemId,
                body: toRecommendationCorrectionRequest(values, { month, year, expected_version: expectedVersion }),
            });
            setNotification({ title: "Usulan koreksi", message: "Usulan koreksi disimpan" });
        } catch (error) {
            // 400/422 details land on the fields; a 409 and other errors keep the toast (FF06).
            const handled = error instanceof ApiClientError && error.status !== 409
                && handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => setError({ message }) });
            if (!handled) setError({ message: failureMessage(error, "Gagal menyimpan usulan koreksi") });
        }
    };

    // Rethrow after the toast so ConfirmDialog stays open on a failure (FF08).
    const handleDelete = async () => {
        try {
            await deleteCorrection.mutateAsync({ item_id: itemId, body: { month, year, expected_version: expectedVersion } });
            setNotification({ title: "Usulan koreksi", message: "Usulan koreksi dihapus" });
        } catch (error) {
            setError({ message: failureMessage(error, "Gagal menghapus usulan koreksi") });
            throw error;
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
                                <span className="font-mono text-sm font-bold tabular-nums text-foreground">{formatQuantity(workOrder.quantity)} {uom ?? ""}</span>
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
                            ? <>Saat ini <strong className="text-foreground">{formatQuantity(correction.quantity ?? 0)} {uom ?? ""}</strong>{correction.reason ? ` · ${correction.reason}` : ""}</>
                            : "Belum ada usulan koreksi. Usulan tidak mengubah kuantitas atau status Work Order."}
                    </p>
                    <Can perm={poPermission(scope, "candidate-correction")}>
                        <Form methods={form} noValidate onSubmit={form.handleSubmit(submitCorrection)} className="flex flex-col gap-3">
                            <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
                                <InputForm name="quantity" control={form.control} label="Kuantitas koreksi" type="number" min={0} step="0.01" numberAsString />
                                <TextareaForm name="reason" control={form.control} label="Catatan (opsional)" rows={2} maxLength={500} className="min-h-9 text-sm" />
                            </div>
                            <div className="flex flex-wrap justify-end gap-2">
                                {hasCorrection && (
                                    <Button type="button" variant="outline" size="sm" className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmDelete(true)} disabled={busy}>
                                        <Trash2 className="size-4" aria-hidden /> Hapus koreksi
                                    </Button>
                                )}
                                <Button type="submit" variant="outline" size="sm" disabled={busy}>
                                    {saveCorrection.isPending ? "Menyimpan..." : "Simpan koreksi"}
                                </Button>
                            </div>
                        </Form>
                        <ConfirmDialog
                            open={confirmDelete}
                            onOpenChange={setConfirmDelete}
                            variant="destructive"
                            title="Hapus Usulan Koreksi"
                            description={`${sku} · ${month}/${year}. Usulan koreksi${correction?.quantity != null ? ` ${formatQuantity(correction.quantity)} ${uom ?? ""}`.trimEnd() : ""} akan dihapus dari rekomendasi. Kuantitas dan status Work Order tidak berubah. Tindakan ini tidak bisa dibatalkan.`}
                            confirmLabel="Hapus"
                            isPending={deleteCorrection.isPending}
                            onConfirm={handleDelete}
                        />
                    </Can>
                </div>
            )}
        </section>
    );
}
