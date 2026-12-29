import { useEffect, useRef, useState } from "react";
import { Info } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom, notificationAtom } from "@/shared/store";
import { formatQuantityWithUnit } from "@/lib/utils";
import { lineSku } from "@/features/purchase/po/po-item-display";
import { poFailureMessage, poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import {
    useActionPurchaseOrderCommand,
    type PurchaseOrderCommand,
    type PurchaseOrderCommandSlot,
    type PurchaseOrderCommandTarget,
} from "@/features/purchase/po/use.po-command";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PoConflictNotice, PoConflictReloadedNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import { CancelDialogLine, cancelRowBlocked } from "./cancel-dialog-line";
import {
    CancelFormSchema,
    cancelBuckets,
    distributeAllocationFirst,
    sumQuantities,
    toCancelRequest,
    toCents,
    type CancelFormValues,
} from "./cancel-dialog.schema";

type PurchaseOrderLine = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];
type SavedForm = { view: ResponsePurchaseOrderDTO; values: CancelFormValues; sent: readonly string[] };

// The view state of each sent cancel, keyed by its command object: the slot keeps the same object, so a restored dialog
// (DS-M07 "Buka Form") reads back the lines it sent without adding a field to the wire body.
const savedForms = new WeakMap<PurchaseOrderCommand, SavedForm>();

/** The rows of the form: every open line, and each sent line also when its open quantity is now 0 (AC23). */
const linesOf = (view: ResponsePurchaseOrderDTO, sent: ReadonlySet<string>): PurchaseOrderLine[] =>
    (view.items ?? []).filter((line) => line.open_qty > 0 || sent.has(line.slug));

const buildDefaults = (view: ResponsePurchaseOrderDTO, sent: ReadonlySet<string>): CancelFormValues => ({
    expected_version: view.version,
    reason: "",
    cancellations: linesOf(view, sent).map((line) => ({
        item_slug: line.slug,
        cancel_qty: 0,
        allocation_cancellations: cancelBuckets(view, line).map((bucket) => ({ work_order_id: bucket.work_order_id, cancel_qty: 0 })),
        manual_cancel_qty: 0,
    })),
});

export function CancelDialog({ open, onOpenChange, po, slot: suppliedSlot, onRefreshResult, readFailure }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
    slot?: PurchaseOrderCommandSlot;
    onRefreshResult?: (fresh: boolean) => void;
    /** A background read of the PO failed while the dialog is open; the page keeps the dialog, and "Coba lagi" reads again (R3-F1, R4-F1). */
    readFailure?: boolean;
}) {
    const localSlot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
    const slot = suppliedSlot ?? localSlot;
    const cancel = useActionPurchaseOrderCommand({ slug: po.slug, kind: "cancel", slot, onRefreshResult });
    const notify = useSetAtom(notificationAtom);
    const showError = useSetAtom(errorAtom);
    // L512: a restored attempt seeds the form once, at mount.
    const saved = useRef(cancel.attempt ? savedForms.get(cancel.attempt.payload) : undefined).current;
    const restoredKey = useRef(cancel.attempt?.key ?? null);
    const [view, setView] = useState(saved?.view ?? po);
    const [sent, setSent] = useState<ReadonlySet<string>>(() => new Set(saved?.sent ?? []));
    // True once the PO was read again after the send: the sent lines then show what the server saved (AC23).
    const [reloaded, setReloaded] = useState(false);
    const [closeConfirm, setCloseConfirm] = useState(false);
    // The first reload after a 409 is the GET that the cancel command already started; a retry starts its own (F2-R1-F1).
    const { isStale, isReloading, markStale, reload } = useConflictReload({
        open, slug: po.slug, version: view.version,
        refreshAfterConflict: () => cancel.takeConflictRefresh() ?? cancel.refreshDetail(),
    });
    const form = useForm<CancelFormValues>({ resolver: zodResolver(CancelFormSchema), defaultValues: saved?.values ?? buildDefaults(po, new Set()) });
    const rows = form.watch("cancellations");
    const uncertain = cancel.status === "uncertain" || cancel.resending;
    const lineOf = (slug: string) => (view.items ?? []).find((line) => line.slug === slug);

    useEffect(() => {
        if (restoredKey.current !== null && slot.committedKey === restoredKey.current) {
            restoredKey.current = null;
            onOpenChange(false);
        }
    }, [slot.committedKey, onOpenChange]);

    /** The reloaded PO becomes the view: the sent lines stay, the open lines get new buckets (AC23). */
    const adopt = (latest: ResponsePurchaseOrderDTO) => {
        setView(latest);
        setReloaded(true);
        form.reset(buildDefaults(latest, sent));
    };
    // "Coba lagi" after a failed background read: a good read becomes the view like the 409 recovery does (new bounds, new
    // version, inputs reset), so the dialog never offers a stale bound (R4-F1). A failed read keeps the message.
    // A retry read and a save never overlap (R5-F1): the read resets the inputs, so a save that started meanwhile would
    // send quantities that the dialog no longer shows. The ref guards the handlers, the state locks the controls.
    const [retryingRead, setRetryingRead] = useState(false);
    const retrying = useRef(false);
    const retryRead = async () => {
        // The slot is claimed at once when a save starts; the saving state renders later. Read the slot, not the last render (R6-F1).
        if (retrying.current || slot.get() !== null || cancel.isSaving || uncertain) return;
        retrying.current = true;
        setRetryingRead(true);
        try {
            adopt(await cancel.refreshDetail());
        } catch { /* The page still reports the failed read. */ } finally {
            retrying.current = false;
            setRetryingRead(false);
        }
    };
    // LQ-F1: a reload after a conflict resets the inputs. The message below stays until the user edits an input or closes the dialog.
    const [conflictReloaded, setConflictReloaded] = useState(false);
    // BR21: a 409 PO_REVISION_PENDING. The Alert stays until the user edits an input or closes the dialog.
    const [revisionPending, setRevisionPending] = useState(false);
    useEffect(() => {
        if (!open) {
            setConflictReloaded(false);
            setRevisionPending(false);
        }
    }, [open]);
    useEffect(() => {
        const subscription = form.watch((_values, info) => {
            if (info.type === "change") {
                setConflictReloaded(false);
                setRevisionPending(false);
            }
        });
        return () => subscription.unsubscribe();
    }, [form]);
    const reloadAndAdopt = () => reload().then((latest) => {
        if (!latest) return;
        adopt(latest);
        setConflictReloaded(true);
    }).catch(() => undefined);

    const handleFailure = (error: ApiClientError, command: PurchaseOrderCommand) => {
        // BR21: another revision waits. The PO did not change, so the dialog keeps its inputs and shows the Alert; no reload.
        if (apiErrorCode(error) === "PO_REVISION_PENDING") return setRevisionPending(true);
        if (error.status === 409|| apiErrorCode(error) === "STALE_PURCHASE_ORDER_VERSION") {
            // The notice stays when the GET fails; its button retries (AC23).
            markStale();
            void reloadAndAdopt();
            return;
        }
        const body = command.kind === "cancel" ? command.body : null;
        const handled = handleApiFormError<CancelFormValues>(error, form.setError, {
            // A server index points into the sent body, which leaves out the rows at 0: map it back by item slug.
            mapPath: (path) => {
                if (!Array.isArray(path) || path[0] !== "cancellations" || typeof path[1] !== "number") return null;
                const slug = body?.cancellations[path[1]]?.item_slug;
                const index = form.getValues("cancellations").findIndex((row) => row.item_slug === slug);
                return index < 0 ? null : `cancellations.${index}.cancel_qty` as const;
            },
            onUnmappedIssue: (message) => showError({ message }),
        });
        if (!handled) form.setError("root", { type: "server", message: error.message });
    };
    const rejection = cancel.postReplayRejection ?? cancel.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        handleFailure(rejection.error, rejection.attempt.payload);
        cancel.acknowledge(rejection.key);
    }, [rejection?.key]);

    const setRow = (index: number, allocations: number[], manual: number) => {
        allocations.forEach((value, bucketIndex) => form.setValue(`cancellations.${index}.allocation_cancellations.${bucketIndex}.cancel_qty`, value));
        form.setValue(`cancellations.${index}.manual_cancel_qty`, manual);
        form.setValue(`cancellations.${index}.cancel_qty`, sumQuantities([...allocations, manual]));
        form.clearErrors(`cancellations.${index}`);
        form.clearErrors("root");
    };
    const row = (index: number) => form.getValues(`cancellations.${index}`);
    const bucketValues = (index: number) => row(index).allocation_cancellations.map((entry) => entry.cancel_qty);
    const setRemainder = (index: number, line: PurchaseOrderLine, checked: boolean) => {
        setConflictReloaded(false);
        if (!checked) return setRow(index, bucketValues(index).map(() => 0), 0);
        const split = distributeAllocationFirst(line.open_qty, cancelBuckets(view, line));
        setRow(index, split.allocation_cancellations.map((entry) => entry.cancel_qty), split.manual_cancel_qty);
    };

    const finish = () => {
        // BR23: the cancel only asks; the Approver PO decides.
        notify({ title: "Purchase Order", message: "Pembatalan diajukan untuk persetujuan" });
        onOpenChange(false);
    };
    const submit = form.handleSubmit(async (values) => {
        if (cancel.isSaving || uncertain || isStale || isReloading || retrying.current) return;
        if (values.cancellations.every((entry) => toCents(entry.cancel_qty) === 0)) {
            return form.setError("root", { type: "validation", message: "Pilih minimal satu baris untuk dibatalkan" });
        }
        // A total above its bound shows its field message and sends nothing (BR13, AC26, AC33).
        // A bucket above its WO room is blocked the same way (F1-R1-F2).
        if (values.cancellations.some((entry) => { const line = lineOf(entry.item_slug); return line !== undefined && cancelRowBlocked(view, line, entry); })) return;
        let body;
        try {
            body = toCancelRequest(values, view.items ?? []);
        } catch {
            return form.setError("root", { type: "validation", message: "Periksa data pembatalan" });
        }
        const command: PurchaseOrderCommand = { kind: "cancel", body };
        const nextSent = new Set(body.cancellations.map((entry) => entry.item_slug));
        setSent(nextSent);
        savedForms.set(command, { view, values, sent: [...nextSent] });
        try {
            const result = await cancel.submit(command);
            if (result.sent) finish();
        } catch { /* The slot holds the outcome. */ }
    });
    // "Periksa Data" and "Kirim Ulang" never overlap (X1-R1-F1): the read resets the inputs, so a resend that started meanwhile
    // would carry a quantity that the dialog no longer shows. The ref guards the handlers, the state locks the buttons.
    const [checkingData, setCheckingData] = useState(false);
    const checking = useRef(false);
    const resend = async () => {
        if (checking.current) return;
        try {
            const result = await cancel.resend();
            if (result.sent) finish();
        } catch { /* The slot holds the outcome. */ }
    };
    const checkData = async () => {
        if (checking.current || cancel.isSaving) return;
        checking.current = true;
        setCheckingData(true);
        try {
            const latest = (await cancel.checkData()) ? cancel.cachedDetail() : undefined;
            if (latest) adopt(latest);
        } catch { /* The notice shows the failed read through reloadError. */ } finally {
            checking.current = false;
            setCheckingData(false);
        }
    };
    const requestClose = (next: boolean) => {
        if (next) return onOpenChange(true);
        if (cancel.isSaving) return;
        if (uncertain) return setCloseConfirm(true);
        cancel.discard();
        onOpenChange(false);
    };
    const failureMessage = cancel.status === "failure" ? poFailureMessage(cancel.error) : null;
    // "Periksa Data" resets the inputs, but "Kirim Ulang" still sends the saved payload: name its quantities (R2-F1, DS-M07).
    const resendPayload = uncertain && cancel.canResend && cancel.attempt?.payload.kind === "cancel" ? cancel.attempt.payload.body : null;
    // The list names the line as it was when the payload was built: "Periksa Data" adopts a newer view, and an amend may have
    // changed the unit since (QA2-F3). The stored view of the payload is that snapshot.
    const sentView = cancel.attempt ? savedForms.get(cancel.attempt.payload)?.view ?? view : view;
    const sentLineOf = (slug: string) => (sentView.items ?? []).find((line) => line.slug === slug);

    return (
        <><Dialog open={open} onOpenChange={requestClose}>
            <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Batalkan Sisa PO</DialogTitle>
                    <DialogDescription>
                        Batalkan sisa komitmen per baris dalam satuan baris PO. Total alokasi + manual harus sama dengan qty batal.
                    </DialogDescription>
                </DialogHeader>
                <Alert role="note" className="rounded-md border-info/25 bg-info/10 text-info">
                    <Info aria-hidden="true" />
                    <AlertDescription className="text-xs text-info">
                        Pembatalan menunggu persetujuan Approver PO. Sampai disetujui, PO berjalan seperti sekarang.
                    </AlertDescription>
                </Alert>
                {revisionPending && <Alert variant="destructive"><AlertDescription>Revisi lain masih menunggu persetujuan</AlertDescription></Alert>}
                {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={poOutcomeDescription(cancel.reloadError, cancel.error)}
                    actionLabel="Periksa Data" onAction={() => void checkData()} disabled={cancel.isSaving || checkingData} />}
                {resendPayload && (
                    <div className="rounded-md border border-border p-3 text-xs">
                        <p className="font-semibold">Akan dikirim ulang</p>
                        <ul className="mt-1 flex flex-col gap-0.5 text-muted-foreground">
                            {resendPayload.cancellations.map((entry) => {
                                // `cancel_unit` is a contract marker ("LINE"); the screen names the unit of the PO line.
                                const line = sentLineOf(entry.item_slug);
                                return <li key={entry.item_slug}>{`${lineSku(line ?? {})} · ${formatQuantityWithUnit(entry.cancel_qty, line?.unit.name)}`}</li>;
                            })}
                        </ul>
                    </div>
                )}
                {!uncertain && isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reloadAndAdopt()} />}
                {!uncertain && !isStale && conflictReloaded && (
                    <PoConflictReloadedNotice noOpenQuantity={(view.items ?? []).every((line) => toCents(line.open_qty) === 0)} />
                )}
                {/* The conflict and the uncertain notices are the dialog's own recovery messages; without one, the read failure shows here. */}
                {readFailure && !uncertain && !isStale && (
                    <Alert variant="destructive">
                        <AlertDescription className="flex items-center justify-between gap-2">
                            <span>Gagal memuat PO.</span>
                            <Button type="button" size="sm" variant="outline" disabled={retryingRead || cancel.isSaving} onClick={() => void retryRead()}>Coba lagi</Button>
                        </AlertDescription>
                    </Alert>
                )}
                <Form methods={form} onSubmit={submit} noValidate className="flex flex-col gap-4">
                    <fieldset disabled={uncertain || cancel.isSaving || retryingRead} className="flex min-w-0 flex-col gap-4 border-0 p-0">
                        <TextareaForm name="reason" control={form.control} label="Catatan pembatalan" placeholder="Catatan pembatalan..."
                            error={form.formState.errors.reason} maxLength={500} />
                        {form.formState.errors.root && <p role="alert" className="text-xs text-destructive">{form.formState.errors.root.message}</p>}
                        {rows.map((entry, index) => {
                            const line = lineOf(entry.item_slug);
                            if (!line) return null;
                            return (
                                <CancelDialogLine key={entry.item_slug} po={view} line={line} index={index} row={entry}
                                    control={form.control} saved={reloaded && sent.has(entry.item_slug)}
                                    onRemainder={(checked) => setRemainder(index, line, checked)}
                                    onBucket={(bucketIndex, value) => setRow(index, bucketValues(index).map((current, at) => at === bucketIndex ? value : current), row(index).manual_cancel_qty)}
                                    onManual={(value) => setRow(index, bucketValues(index), value)} />
                            );
                        })}
                    </fieldset>
                    {!uncertain && failureMessage && <Alert variant="destructive"><AlertDescription>{failureMessage}</AlertDescription></Alert>}
                    <div className="flex items-center justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" disabled={cancel.isSaving} onClick={() => requestClose(false)}>
                            {uncertain ? "Tutup" : "Batal"}
                        </Button>
                        {uncertain ? cancel.canResend && <Button type="button" size="sm" disabled={cancel.isSaving || checkingData} onClick={() => void resend()}>Kirim Ulang</Button> : (
                            <Button type="submit" size="sm" variant="destructive" disabled={cancel.isSaving || isReloading || isStale || retryingRead}>
                                {cancel.isSaving ? "Memproses..." : "Ajukan Pembatalan"}
                            </Button>
                        )}
                    </div>
                </Form>
            </DialogContent>
        </Dialog><ConfirmDialog open={closeConfirm} onOpenChange={setCloseConfirm} title="Tutup tanpa memastikan status?" description="Status penyimpanan belum pasti."
            confirmLabel="Tutup" onConfirm={() => { if (cancel.discard()) onOpenChange(false); }} /></>
    );
}
