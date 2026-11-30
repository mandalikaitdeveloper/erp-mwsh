import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type Path } from "react-hook-form";
import { useSetAtom } from "jotai";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { InputForm } from "@/components/ui/form/input";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { usePermissions } from "@/features/auth/use.permissions";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { formatPeriodMonthLabel } from "@/shared/period-month-options";
import { notificationAtom } from "@/shared/store";
import { useFormItemStockAdjust, useItemStockLocations, type ItemStockAdjustSlot } from "../use.stock";
import type { ItemStockType } from "../stock.service";
import {
    itemStockAdjustFormSchemas,
    toItemStockAdjustCommand,
    type ItemStockAdjustCommand,
    type ItemStockAdjustFormValues,
} from "../stock.schema";
import { itemStockObjectOf, itemStockRowKeyOf, itemStockWriteKeyOf } from "../stock-state";
import { ADJUST_MODE_OPTIONS, adjustOutcomeDescription, adjustPeriodOptions, attemptFormValues } from "./stock-adjust-form";

// Texts of the Adjust panel (ui.md → Adjust side panel and Messages).
const PAST_MONTH_WARNING = "Bulan ini sudah lewat. Adjust mengubah saldo bulan itu dan semua bulan sesudahnya.";
const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";
const DISCARD_TITLE = "Buang perubahan?";
const DISCARD_DESCRIPTION = "Isian yang belum disimpan akan hilang.";
const CLOSE_UNCERTAIN_TITLE = "Tutup tanpa memastikan status?";
const CLOSE_UNCERTAIN_DESCRIPTION = "Periksa daftar stok sebelum mengadjust lagi agar tidak ganda.";
const FAILED_SAVE_MESSAGE = "Adjust belum tersimpan. Periksa isian lalu coba lagi.";
const RENDERED_FIELDS: readonly string[] = ["location_slug", "period_month", "mode", "qty", "reason"];

/**
 * The form field of a server issue. A field the panel does not show goes to the form root, which the panel shows as a
 * message (FF06). An issue without a path goes to the message line through `onUnmappedIssue`.
 */
function mapAdjustPath(path: string | Array<string | number>): Path<ItemStockAdjustFormValues> | null {
    const name = Array.isArray(path) ? path.join(".") : path;
    if (name === "") return null;
    return (RENDERED_FIELDS.includes(name) ? name : "root") as Path<ItemStockAdjustFormValues>;
}

export interface StockAdjustPanelProps {
    type: ItemStockType;
    /** The row the panel opened from. The item is read-only in the panel. */
    row: ResponseItemStockItemDTO;
    /** The attempt slot of the list screen. The panel reads its own attempt from it and never owns one. */
    slot: ItemStockAdjustSlot;
    /** Closes the panel: after a saved adjust, a close without changes, "Buang", and "Periksa Data" with a fresh read. */
    onClose: () => void;
    /** Reports the refresh after a saved adjust. `false` shows the saved-but-stale notice on the list (DS-M07). */
    onRefreshResult: (fresh: boolean) => void;
}

/**
 * The Adjust side panel of one item (ui.md → Adjust side panel). One body per save: a double click sends one request,
 * and a changed payload gets a new key (FS10). A lost answer keeps the form read-only until "Kirim Ulang" or a close (FS12).
 */
export function StockAdjustPanel({ type, row, slot, onClose, onRefreshResult }: StockAdjustPanelProps) {
    const rowKey = itemStockRowKeyOf(type, row.item_id);
    const outcome = useFormItemStockAdjust(type, { slot, rowKey, sku: row.sku, onRefreshResult });
    const [now] = useState(() => new Date());
    const { has } = usePermissions();
    const canWrite = has(itemStockWriteKeyOf(type));
    const locations = useItemStockLocations(type);
    const setNotif = useSetAtom(notificationAtom);
    const periods = adjustPeriodOptions(now);
    const currentPeriod = currentPeriodMonth(now);
    // The attempt of this row when the panel reopens after a lost answer: the form shows the values that were sent.
    const [restored] = useState(() => outcome.attempt);
    const form = useForm<ItemStockAdjustFormValues>({
        resolver: zodResolver(itemStockAdjustFormSchemas[type]),
        defaultValues: restored
            ? attemptFormValues(restored.payload)
            : { item_id: row.item_id, location_slug: "", period_month: currentPeriod, mode: "IN", qty: "", reason: "" },
    });
    const period = form.watch("period_month");

    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const saving = outcome.isSaving;
    // Another row's attempt holds the slot: this panel is read-only until that attempt is confirmed (FS12).
    const otherAttempt = slot.attempt !== null && slot.attempt.target.rowKey !== rowKey ? slot.attempt : null;
    const fieldsDisabled = saving || uncertain || otherAttempt !== null;
    const canSave = canWrite && otherAttempt === null;

    const [pageMessage, setPageMessage] = useState<string | null>(null);
    const [askUncertainClose, setAskUncertainClose] = useState(false);
    const [checking, setChecking] = useState(false);
    // The close and the navigation questions (DS-O05). A lost answer adds its own question on top (DS-M07).
    const guard = usePanelGuard({ dirty: form.formState.isDirty || uncertain, onClose });
    const closePanel = () => (uncertain ? setAskUncertainClose(true) : guard.requestClose());

    // The save is ours: the guard must not ask about it, and the user sees the result as a toast (DS-W03).
    const finish = () => {
        guard.allowLeave();
        setNotif({ title: type === "fg" ? "Adjust Stok FG Item" : "Adjust Stok RM Item", message: `${itemStockObjectOf(type)} diadjust` });
        onClose();
    };

    // A confirmed refusal: a listed code of the service, or a first send refused for sure. Validation details go to the
    // fields; other issues and messages go to the message line.
    const showRejection = (error: unknown) => {
        if (error instanceof ApiClientError && apiErrorCode(error) === "STOCK_INSUFFICIENT") {
            form.setError("qty", { type: "server", message: error.message });
            return;
        }
        const handled = handleApiFormError(error, form.setError, { mapPath: mapAdjustPath, onUnmappedIssue: setPageMessage });
        if (!handled) setPageMessage(error instanceof ApiClientError && error.message ? error.message : FAILED_SAVE_MESSAGE);
    };

    // The rejection stays in the slot until this sheet has shown it. Then the slot frees the key (or keeps it, see acknowledge).
    const rejection = outcome.postReplayRejection ?? outcome.firstSendFailure;
    const rejectionKey = rejection?.key;
    const [shownRejectionKey, setShownRejectionKey] = useState<string | null>(null);
    useEffect(() => {
        if (rejection === null) return;
        showRejection(rejection.error);
        setShownRejectionKey(rejection.key);
    }, [rejectionKey]);
    useEffect(() => {
        if (shownRejectionKey === null) return;
        outcome.acknowledge(shownRejectionKey);
        setShownRejectionKey(null);
    }, [shownRejectionKey]);

    // A second submit before the next render sends nothing. The outcome layer also refuses a second send in flight.
    const sendCommand = useSingleFlight(async (command: ItemStockAdjustCommand) => {
        setPageMessage(null);
        form.clearErrors("root");
        try {
            const sent = await outcome.submit(command);
            if (sent.sent) finish();
        } catch {
            // The slot holds the answer: a refusal is shown above, an uncertain answer by the notice.
        }
    });

    const onSubmit = (values: ItemStockAdjustFormValues) => {
        // The write key is a UX gate. The API refuses a save without it (FS01).
        if (!canSave || uncertain || saving) return;
        return sendCommand(toItemStockAdjustCommand(values));
    };

    const resend = async () => {
        if (!canSave || !outcome.canResend || checking) return;
        setPageMessage(null);
        try {
            const sent = await outcome.resend();
            if (sent.sent) finish();
        } catch {
            // The slot holds the answer: a refusal is shown above, an uncertain answer by the notice.
        }
    };

    // "Periksa Data" reads the Daftar again. A fresh read closes the panel, so the row shows its current stock in the list.
    // The attempt stays in the slot: the list keeps the notice until the user sends it again or confirms the stock.
    const checkData = async () => {
        setChecking(true);
        try {
            if (await outcome.checkData()) onClose();
        } finally {
            setChecking(false);
        }
    };

    const outcomeDescription = adjustOutcomeDescription(outcome.reloadError, outcome.error);
    const failureMessage = outcome.status === "failure" && outcome.error !== null && !(outcome.error instanceof ApiClientError)
        ? FAILED_SAVE_MESSAGE
        : null;
    const locationOptions = (locations.data?.locations ?? []).map((location) => ({ value: location.slug, label: location.name }));
    const title = type === "fg" ? "Adjust Stok FG" : "Adjust Stok RM";

    return (
        <>
            <Sheet open onOpenChange={(open) => { if (!open && !saving && !checking) closePanel(); }}>
                <SheetContent className="sm:max-w-md">
                    <SheetHeader>
                        <SheetTitle>{title}</SheetTitle>
                    </SheetHeader>

                    <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex min-h-0 flex-1 flex-col">
                        <div className="flex flex-col gap-5 overflow-auto px-4">
                            {uncertain && (
                                <MutationOutcomeNotice
                                    title={UNCERTAIN_TITLE}
                                    description={outcomeDescription}
                                    actionLabel="Periksa Data"
                                    onAction={() => void checkData()}
                                    disabled={checking}
                                />
                            )}
                            {otherAttempt && (
                                <MutationOutcomeNotice
                                    title={UNCERTAIN_TITLE}
                                    description={`Adjust ${otherAttempt.target.sku} belum dipastikan. Buka Adjust item itu untuk memastikan lebih dulu.`}
                                />
                            )}
                            {pageMessage && (
                                <Alert variant="destructive" className="rounded-md">
                                    <AlertDescription>{pageMessage}</AlertDescription>
                                </Alert>
                            )}
                            {form.formState.errors.root?.message && (
                                <Alert variant="destructive" className="rounded-md">
                                    <AlertDescription>{form.formState.errors.root.message}</AlertDescription>
                                </Alert>
                            )}
                            {failureMessage && (
                                <Alert variant="destructive" className="rounded-md">
                                    <AlertDescription>{failureMessage}</AlertDescription>
                                </Alert>
                            )}

                            <div className="grid gap-1.5">
                                <span className="block uppercase text-[10px] font-extrabold text-muted-foreground">Item</span>
                                <p className="text-sm font-medium text-foreground">{row.sku} — {row.name}</p>
                            </div>

                            <SelectForm
                                name="location_slug"
                                label="Lokasi"
                                required
                                placeholder="Pilih Lokasi"
                                options={locationOptions}
                                canSearching
                                disabled={fieldsDisabled}
                                isLoading={locations.isLoading}
                                error={form.formState.errors.location_slug}
                            />
                            {locations.isError && (
                                <Alert variant="destructive" className="rounded-md">
                                    <AlertDescription className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                                        <span>Daftar lokasi gagal dimuat.</span>
                                        <Button type="button" variant="outline" size="sm" onClick={() => void locations.refetch()}>Coba Lagi</Button>
                                    </AlertDescription>
                                </Alert>
                            )}
                            <SelectForm
                                name="period_month"
                                label="Bulan"
                                required
                                options={periods.map((value) => ({ value, label: formatPeriodMonthLabel(value) }))}
                                disabled={fieldsDisabled}
                                error={form.formState.errors.period_month}
                            />
                            {period < currentPeriod && (
                                <Alert role="status" variant="warning" className="rounded-md">
                                    <AlertDescription>{PAST_MONTH_WARNING}</AlertDescription>
                                </Alert>
                            )}
                            <SelectForm
                                name="mode"
                                label="Mode"
                                required
                                options={ADJUST_MODE_OPTIONS}
                                disabled={fieldsDisabled}
                                error={form.formState.errors.mode}
                            />
                            <InputForm
                                name="qty"
                                label="Qty"
                                required
                                inputMode="decimal"
                                autoFocus
                                disabled={fieldsDisabled}
                            />
                            <InputForm
                                name="reason"
                                label="Alasan"
                                required
                                maxLength={500}
                                disabled={fieldsDisabled}
                            />
                        </div>

                        <SheetFooter className="flex-row justify-end">
                            <Button type="button" variant="outline" disabled={saving || checking} onClick={closePanel}>Batal</Button>
                            {canSave && (uncertain ? (
                                outcome.canResend && (
                                    <Button type="button" variant="success" disabled={saving || checking} onClick={() => void resend()}>
                                        {saving ? "Menyimpan..." : "Kirim Ulang"}
                                    </Button>
                                )
                            ) : (
                                <Button type="submit" variant="success" disabled={saving || locations.isLoading}>
                                    {saving ? "Menyimpan..." : "Simpan"}
                                </Button>
                            ))}
                        </SheetFooter>
                    </Form>
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={guard.discard.open}
                onOpenChange={guard.discard.onOpenChange}
                title={DISCARD_TITLE}
                description={DISCARD_DESCRIPTION}
                confirmLabel="Buang"
                cancelLabel="Batal"
                variant="destructive"
                onConfirm={guard.discard.onConfirm}
            />
            <ConfirmDialog
                open={askUncertainClose}
                onOpenChange={setAskUncertainClose}
                title={CLOSE_UNCERTAIN_TITLE}
                description={CLOSE_UNCERTAIN_DESCRIPTION}
                confirmLabel="Tutup"
                cancelLabel="Batal"
                onConfirm={() => {
                    setAskUncertainClose(false);
                    guard.allowLeave();
                    onClose();
                }}
            />
            <ConfirmDialog
                open={guard.leave.open}
                onOpenChange={guard.leave.onOpenChange}
                title={uncertain ? CLOSE_UNCERTAIN_TITLE : DISCARD_TITLE}
                description={uncertain ? CLOSE_UNCERTAIN_DESCRIPTION : DISCARD_DESCRIPTION}
                confirmLabel={uncertain ? "Tutup" : "Buang"}
                cancelLabel="Batal"
                variant={uncertain ? "default" : "destructive"}
                onConfirm={guard.leave.onConfirm}
            />
        </>
    );
}
