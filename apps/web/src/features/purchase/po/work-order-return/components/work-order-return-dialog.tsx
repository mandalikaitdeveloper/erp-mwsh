import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponsePurchaseOrderWorkOrderReturnPreviewDTO } from "@erp/shared/purchase/po/work-order-return/work-order-return.schema";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { normalizedTextLength } from "@erp/shared/lib/control-text";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { apiErrorCode } from "@/lib/api";
import { formatQuantityWithUnit } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import { notificationAtom } from "@/shared/store";
import { DraftActionPreviewRegion } from "@/features/purchase/po/draft-action/components/draft-action-footer";
import { STALE_DRAFT_TEXT } from "@/features/purchase/po/draft-action/draft-action-errors";
import { lineItemName } from "@/features/purchase/po/po-item-display";
import { poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import { poQueries } from "@/features/purchase/po/po.queries";
import { useActionWorkOrderReturn, useWorkOrderReturnPreview } from "../use.work-order-return";
import {
    toWorkOrderReturnPreviewInput,
    toWorkOrderReturnRequest,
    WORK_ORDER_RETURN_REASON_MAX_LENGTH,
    WorkOrderReturnFormSchema,
    type WorkOrderReturnFormValues,
} from "../work-order-return-form.schema";

type PurchaseOrderLine = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];
type ChecklistRow = { workOrderId: number; itemName: string; quantity: string; unitLabel: string };
type ManualRow = { lineSlug: string; itemName: string; quantity: string };
type DialogAlert = { text: string; reload: boolean };

export const INVALID_STATUS_TEXT = "Hanya draft yang dapat dikembalikan ke PPIC";
const woLabel = (workOrderId: number): string => `WO #${workOrderId}`;

/** One row per WO that holds a Recommendation allocation on the draft, and the manual quantity of each line (BR9, ui.md U10). */
function readChecklist(po: ResponsePurchaseOrderDTO): { rows: ChecklistRow[]; manual: ManualRow[] } {
    const rows: ChecklistRow[] = [];
    const manual: ManualRow[] = [];
    const seen = new Set<number>();
    for (const line of po.items ?? ([] as PurchaseOrderLine[])) {
        const unit = line.unit?.name;
        for (const source of po.recommendation_lines?.[line.slug]?.source_units ?? []) {
            for (const allocation of source.allocations ?? []) {
                if (seen.has(allocation.work_order_id)) continue;
                seen.add(allocation.work_order_id);
                rows.push({
                    workOrderId: allocation.work_order_id,
                    itemName: lineItemName(line),
                    quantity: formatQuantityWithUnit(Number(allocation.allocated_qty), unit),
                    unitLabel: source.label,
                });
            }
        }
        if (line.manual_qty > 0 && po.recommendation_lines?.[line.slug] !== undefined) {
            manual.push({ lineSlug: line.slug, itemName: lineItemName(line), quantity: `Manual ${formatQuantityWithUnit(line.manual_qty, unit)}` });
        }
    }
    return { rows, manual };
}

/** The text of one WO in the impact: "dikembalikan ke PPIC" with its line, or "tetap" (BR10, AC16). */
function impactText(order: ResponsePurchaseOrderWorkOrderReturnPreviewDTO["work_orders"][number], lines: ResponsePurchaseOrderWorkOrderReturnPreviewDTO["lines"]): string {
    if (order.outcome === "KEPT") return `${woLabel(order.work_order_id)} tetap`;
    const line = lines.find((candidate) => candidate.item_name === order.item_name);
    if (line === undefined) return `${woLabel(order.work_order_id)} dikembalikan ke PPIC`;
    const change = line.removed
        ? `baris ${line.item_name} dihapus`
        : `${line.item_name}: ${formatQuantityWithUnit(Number(line.ordered_qty_before), order.unit)} → ${formatQuantityWithUnit(Number(line.ordered_qty_after), order.unit)}`;
    return `${woLabel(order.work_order_id)} dikembalikan ke PPIC (${change})`;
}

interface WorkOrderReturnDialogProps {
    po: ResponsePurchaseOrderDTO;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

/**
 * Kembalikan WO ke PPIC (BR9, BR10, ui.md U10, U16; DS-M07, FS12). The checkboxes pick the WOs, the impact reads 300 ms after each
 * change, and the one destructive action waits for the impact. A lost answer keeps the dialog open as an uncertain outcome
 * ("Periksa Data", "Kirim Ulang" with the first body and key); a close asks first and ends the attempt.
 */
export function WorkOrderReturnDialog({ po, open, onOpenChange }: WorkOrderReturnDialogProps) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const notify = useSetAtom(notificationAtom);
    const outcome = useActionWorkOrderReturn(po.slug);
    const form = useForm<WorkOrderReturnFormValues>({ resolver: zodResolver(WorkOrderReturnFormSchema), defaultValues: { work_order_ids: [], reason: "" } });
    const { rows, manual } = useMemo(() => readChecklist(po), [po]);
    const checked = form.watch("work_order_ids");
    const preview = useWorkOrderReturnPreview(po.slug, toWorkOrderReturnPreviewInput(checked, po.version));
    const [alert, setAlert] = useState<DialogAlert | null>(null);
    const [closeConfirm, setCloseConfirm] = useState(false);
    const [checking, setChecking] = useState(false);
    const [reloading, setReloading] = useState(false);
    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const busy = outcome.isSaving || checking || reloading;
    const draftLabel = po.po_number ?? po.slug;
    const deletesDraft = (rows.length > 0 && checked.length === rows.length) || preview.data?.draft_deleted === true;

    useEffect(() => {
        if (!open) return;
        form.reset({ work_order_ids: [], reason: "" });
        setAlert(null);
        setCloseConfirm(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one reset per open of this draft
    }, [open, po.slug, form]);

    // A confirmed refusal (the first send, or a resend with a listed code): shown once, then the slot is freed.
    const rejection = outcome.postReplayRejection ?? outcome.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        const error = rejection.error;
        const code = apiErrorCode(error);
        if (code === "STALE_PURCHASE_ORDER_VERSION") setAlert({ text: STALE_DRAFT_TEXT, reload: true });
        else if (code === PURCHASE_ORDER_ERROR_CODE.WORK_ORDER_RETURN_INVALID_STATUS) setAlert({ text: INVALID_STATUS_TEXT, reload: false });
        else {
            const mapped = handleApiFormError(error, form.setError, {
                mapPath: (path) => ((Array.isArray(path) ? path[0] : path) === "reason" ? "reason" : null),
                onUnmappedIssue: (message) => setAlert({ text: message, reload: false }),
            });
            if (!mapped) setAlert({ text: error instanceof Error && error.message ? error.message : "Gagal mengembalikan WO. Coba lagi.", reload: false });
        }
        outcome.acknowledge(rejection.key);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one reaction per rejected attempt (keyed)
    }, [rejection?.key]);

    const finish = (response: { po: { deleted: boolean }; returned_work_order_ids: readonly number[] }) => {
        if (response.po.deleted) {
            notify({ title: "Purchase Order", message: "Draft dihapus, WO dikembalikan ke PPIC" });
            onOpenChange(false);
            void navigate({ to: "/purchase/po", search: { tab: "draft" } });
            return;
        }
        notify({ title: "Purchase Order", message: `${response.returned_work_order_ids.length} WO dikembalikan ke PPIC` });
        onOpenChange(false);
    };

    const toggle = (workOrderId: number, on: boolean) => {
        const next = on ? [...checked, workOrderId] : checked.filter((id) => id !== workOrderId);
        form.setValue("work_order_ids", next, { shouldValidate: false });
        setAlert(null);
    };
    const submit = form.handleSubmit(async (values) => {
        if (busy || uncertain) return;
        setAlert(null);
        try {
            const sent = await outcome.submit(toWorkOrderReturnRequest(values, po.version));
            if (sent.sent) finish(sent.response);
        } catch {
            // The outcome layer holds the result: an unknown one shows as the notice, a refusal through the effect above.
        }
    });
    const resend = async () => {
        setAlert(null);
        try {
            const sent = await outcome.resend();
            if (sent.sent) finish(sent.response);
        } catch {
            // Same: the slot holds the answer.
        }
    };
    const checkData = async () => {
        setChecking(true);
        try {
            await outcome.checkData();
        } catch {
            // The notice shows the failed read through `reloadError`.
        } finally {
            setChecking(false);
        }
    };
    const reload = async () => {
        setReloading(true);
        try {
            await queryClient.query({ ...poQueries.detail(po.slug), staleTime: 0 });
            form.reset({ work_order_ids: [], reason: form.getValues("reason") });
            setAlert(null);
        } catch {
            setAlert({ text: "Draft belum bisa dimuat ulang. Coba lagi.", reload: true });
        } finally {
            setReloading(false);
        }
    };
    const requestClose = (next: boolean) => {
        if (next) return onOpenChange(true);
        if (busy) return;
        if (uncertain) return setCloseConfirm(true);
        outcome.discard();
        onOpenChange(false);
    };

    return (
        <>
            <Dialog open={open} onOpenChange={requestClose}>
                <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Kembalikan WO ke PPIC?</DialogTitle>
                        <DialogDescription>WO yang dipilih keluar dari draft ini dan kembali ke PPIC. WO lain tetap.</DialogDescription>
                    </DialogHeader>
                    {uncertain && (
                        <MutationOutcomeNotice
                            title="Status penyimpanan belum pasti"
                            description={poOutcomeDescription(outcome.reloadError, outcome.error)}
                            actionLabel={checking ? "Memeriksa..." : "Periksa Data"}
                            onAction={() => void checkData()}
                            disabled={busy}
                        />
                    )}
                    <Form methods={form} onSubmit={submit} noValidate className="flex flex-col gap-4">
                        <fieldset disabled={uncertain || busy} className="flex min-w-0 flex-col gap-4 border-0 p-0">
                            <div className="flex flex-col gap-2">
                                <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Pilih WO *</span>
                                {rows.length === 0 && <p className="text-sm text-muted-foreground">Draft ini tidak punya WO dari Rekomendasi.</p>}
                                {rows.map((row) => {
                                    const id = `wo-return-${row.workOrderId}`;
                                    return (
                                        <div key={row.workOrderId} className="flex items-start gap-2">
                                            <Checkbox id={id} checked={checked.includes(row.workOrderId)} onCheckedChange={(on) => toggle(row.workOrderId, on === true)} />
                                            <label htmlFor={id} className="flex flex-col text-sm">
                                                <span className="font-medium">{`${woLabel(row.workOrderId)} · ${row.itemName} · ${row.quantity}`}</span>
                                                <span className="text-xs text-muted-foreground">{row.unitLabel}</span>
                                            </label>
                                        </div>
                                    );
                                })}
                                {manual.map((row) => (
                                    <p key={row.lineSlug} className="text-xs text-muted-foreground"><span>{row.itemName}</span>{" · "}<span>{row.quantity}</span></p>
                                ))}
                                {form.formState.errors.work_order_ids?.message && (
                                    <p role="alert" className="text-xs text-destructive">{form.formState.errors.work_order_ids.message}</p>
                                )}
                            </div>
                            <DraftActionPreviewRegion isLoading={preview.isLoading} label="Dampak">
                                {checked.length === 0 && <p className="text-sm text-muted-foreground">Pilih WO untuk melihat dampaknya.</p>}
                                {checked.length > 0 && preview.error && (
                                    <Alert variant="destructive">
                                        <AlertDescription className="flex items-center justify-between gap-2">
                                            <span>Dampak belum dapat dimuat.</span>
                                            <Button type="button" size="sm" variant="outline" onClick={() => void preview.refetch()}>Coba Lagi</Button>
                                        </AlertDescription>
                                    </Alert>
                                )}
                                {preview.data && (
                                    <ul className="flex flex-col gap-1 text-sm">
                                        {preview.data.work_orders.map((order) => (
                                            <li key={order.work_order_id} className={order.outcome === "KEPT" ? "text-muted-foreground" : "font-medium"}>
                                                {impactText(order, preview.data?.lines ?? [])}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </DraftActionPreviewRegion>
                            {deletesDraft && (
                                <Alert variant="warning">
                                    <AlertDescription>{`Semua WO dipilih. Draft ${draftLabel} akan dihapus dan tercatat di Draft Logs.`}</AlertDescription>
                                </Alert>
                            )}
                            <TextareaForm
                                name="reason"
                                control={form.control}
                                label="Alasan *"
                                placeholder="Jelaskan kenapa WO dikembalikan"
                                {...(WORK_ORDER_RETURN_REASON_MAX_LENGTH === undefined ? {} : { maxLength: WORK_ORDER_RETURN_REASON_MAX_LENGTH })}
                                lengthOf={normalizedTextLength}
                                error={form.formState.errors.reason}
                            />
                        </fieldset>
                        {alert && (
                            <Alert variant="destructive">
                                <AlertDescription className="flex items-center justify-between gap-2">
                                    <span>{alert.text}</span>
                                    {alert.reload && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void reload()}>Muat Ulang</Button>}
                                </AlertDescription>
                            </Alert>
                        )}
                        <DialogFooter>
                            <Button type="button" variant="outline" size="sm" disabled={outcome.isSaving} onClick={() => requestClose(false)}>{uncertain ? "Tutup" : "Batal"}</Button>
                            {uncertain ? (
                                outcome.canResend && <Button type="button" size="sm" disabled={busy} onClick={() => void resend()}>Kirim Ulang</Button>
                            ) : (
                                <Button type="submit" size="sm" variant="destructive" disabled={busy || checked.length === 0 || preview.isLoading}>
                                    {outcome.isSaving ? "Mengembalikan..." : "Kembalikan"}
                                </Button>
                            )}
                        </DialogFooter>
                    </Form>
                </DialogContent>
            </Dialog>
            <ConfirmDialog
                open={closeConfirm}
                onOpenChange={setCloseConfirm}
                title="Tutup tanpa memastikan status?"
                description="Status pengembalian belum pasti. Periksa detail PO setelah dialog ditutup."
                confirmLabel="Tutup"
                onConfirm={() => {
                    // A send that is still running cannot be discarded: its key and payload stay.
                    if (!outcome.discard()) return;
                    setCloseConfirm(false);
                    onOpenChange(false);
                }}
            />
        </>
    );
}
