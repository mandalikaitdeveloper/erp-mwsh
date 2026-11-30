import { useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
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
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { handleApiFormError } from "@/lib/utils/error";
import { useFormItemStockAdjust, useItemStockLocations } from "../use.stock";
import type { ItemStockType } from "../stock.service";
import { itemStockAdjustFormSchemas, type ItemStockAdjustFormValues } from "../stock.schema";
import {
    ADJUST_MODE_OPTIONS,
    adjustPeriodOptions,
    attemptFormValues,
    nextAdjustAttempt,
    type AdjustAttempt,
} from "./stock-adjust-form";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { formatPeriodMonthLabel } from "@/shared/period-month-options";
import { itemStockWriteKeyOf } from "../stock-state";

// Texts of the Adjust panel (ui.md → Adjust side panel and Messages).
const PAST_MONTH_WARNING = "Bulan ini sudah lewat. Adjust mengubah saldo bulan itu dan semua bulan sesudahnya.";
const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";
const UNCERTAIN_MESSAGE = "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";
const DISCARD_TITLE = "Buang perubahan?";
const DISCARD_DESCRIPTION = "Isian yang belum disimpan akan hilang.";
const CLOSE_UNCERTAIN_TITLE = "Tutup tanpa memastikan status?";
const CLOSE_UNCERTAIN_DESCRIPTION = "Periksa daftar stok sebelum mengadjust lagi agar tidak ganda.";
const FAILED_SAVE_MESSAGE = "Adjust belum tersimpan. Periksa isian lalu coba lagi.";

export interface StockAdjustPanelProps {
    type: ItemStockType;
    /** The row the panel opened from. The item is read-only in the panel. */
    row: ResponseItemStockItemDTO;
    /** Closes the panel. The panel calls it after a saved adjust, a close without changes, and "Buang". */
    onClose: () => void;
    /** The attempt of an earlier lost answer for this row, held by the list screen. The panel opens uncertain with it. */
    lostAttempt: AdjustAttempt | null;
    /** Keeps the attempt of a lost answer, so a reopened panel resends the same key and body (FS10, FS12). */
    onLostAnswer: (attempt: AdjustAttempt) => void;
    /** Drops the held attempt after a confirmed answer: a saved adjust or a refused one. */
    onAttemptSettled: () => void;
}

/**
 * The Adjust side panel of one item (ui.md → Adjust side panel). One body per save: a double click sends one request,
 * and a changed payload gets a new key (FS10). A lost answer keeps the form read-only until "Kirim Ulang" or a close (FS12).
 */
export function StockAdjustPanel({ type, row, onClose, lostAttempt, onLostAnswer, onAttemptSettled }: StockAdjustPanelProps) {
    const [now] = useState(() => new Date());
    const adjust = useFormItemStockAdjust(type);
    const { has } = usePermissions();
    const canWrite = has(itemStockWriteKeyOf(type));
    const locations = useItemStockLocations(type);
    const periods = adjustPeriodOptions(now);
    const currentPeriod = currentPeriodMonth(now);
    const form = useForm<ItemStockAdjustFormValues>({
        resolver: zodResolver(itemStockAdjustFormSchemas[type]),
        defaultValues: lostAttempt
            ? attemptFormValues(lostAttempt.body)
            : { item_id: row.item_id, location_slug: "", period_month: currentPeriod, mode: "IN", qty: "", reason: "" },
    });
    const period = form.watch("period_month");

    // A reopened panel after a lost answer starts uncertain: the values and the key are the ones that were sent.
    const [uncertain, setUncertain] = useState(lostAttempt !== null);
    const [pageMessage, setPageMessage] = useState<string | null>(null);
    const [askUncertainClose, setAskUncertainClose] = useState(false);
    const attemptRef = useRef<AdjustAttempt | null>(lostAttempt);
    // The close and the navigation questions (DS-O05). A lost answer adds its own question on top (DS-M07).
    const guard = usePanelGuard({ dirty: form.formState.isDirty || uncertain, onClose });
    const closePanel = () => (uncertain ? setAskUncertainClose(true) : guard.requestClose());

    const showFailure = (error: unknown, attempt: AdjustAttempt) => {
        // A lost answer is not a failure: the save may have committed (DS-M07, FS12). The list screen keeps the attempt.
        if (classifyMutationOutcome(error) === "uncertain") {
            setUncertain(true);
            onLostAnswer(attempt);
            return;
        }
        // A confirmed refusal ends the lost answer: a resend that failed for sure keeps no key of its own.
        setUncertain(false);
        onAttemptSettled();
        // The server refused the key: the next submit sends a new key.
        if (apiErrorCode(error) === "IDEMPOTENCY_CONFLICT") attemptRef.current = null;
        if (apiErrorCode(error) === "STOCK_INSUFFICIENT" && error instanceof ApiClientError) {
            form.setError("qty", { type: "server", message: error.message });
            return;
        }
        const handled = handleApiFormError(error, form.setError);
        if (!handled) setPageMessage(error instanceof ApiClientError && error.message ? error.message : FAILED_SAVE_MESSAGE);
    };

    // A second click before the next render sends nothing. A resend sends the body of the attempt that was lost.
    const send = useSingleFlight(async (attempt: AdjustAttempt) => {
        setPageMessage(null);
        attemptRef.current = attempt;
        try {
            await adjust.mutateAsync(attempt.body);
            // The save is ours: the guard must not ask about the data it just saved.
            guard.allowLeave();
            onAttemptSettled();
            onClose();
        } catch (error) {
            showFailure(error, attempt);
        }
    });

    const onSubmit = (values: ItemStockAdjustFormValues) => {
        // The write key is a UX gate. The API refuses a save without it (FS01).
        if (!canWrite) return;
        return send(nextAdjustAttempt(attemptRef.current, values));
    };
    const onResend = () => {
        if (canWrite && attemptRef.current) void send(attemptRef.current);
    };

    const busy = adjust.isPending;
    const fieldsDisabled = busy || uncertain;
    const locationOptions = (locations.data?.locations ?? []).map((location) => ({ value: location.slug, label: location.name }));
    const title = type === "fg" ? "Adjust Stok FG" : "Adjust Stok RM";

    return (
        <>
            <Sheet open onOpenChange={(open) => { if (!open && !busy) closePanel(); }}>
                <SheetContent className="sm:max-w-md">
                    <SheetHeader>
                        <SheetTitle>{title}</SheetTitle>
                    </SheetHeader>

                    <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col">
                        <div className="flex flex-col gap-5 overflow-auto px-4">
                            {uncertain && <MutationOutcomeNotice title={UNCERTAIN_TITLE} description={UNCERTAIN_MESSAGE} />}
                            {pageMessage && (
                                <Alert variant="destructive" className="rounded-md">
                                    <AlertDescription>{pageMessage}</AlertDescription>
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
                            />
                            <SelectForm
                                name="period_month"
                                label="Bulan"
                                required
                                options={periods.map((value) => ({ value, label: formatPeriodMonthLabel(value) }))}
                                disabled={fieldsDisabled}
                            />
                            {period < currentPeriod && (
                                <Alert role="status" className="rounded-md">
                                    <AlertDescription>{PAST_MONTH_WARNING}</AlertDescription>
                                </Alert>
                            )}
                            <SelectForm name="mode" label="Mode" required options={ADJUST_MODE_OPTIONS} disabled={fieldsDisabled} />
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
                            <Button type="button" variant="outline" disabled={busy} onClick={closePanel}>Batal</Button>
                            {canWrite && (uncertain ? (
                                <Button type="button" variant="success" disabled={busy} onClick={onResend}>
                                    {busy ? "Menyimpan..." : "Kirim Ulang"}
                                </Button>
                            ) : (
                                <Button type="submit" variant="success" disabled={busy}>{busy ? "Menyimpan..." : "Simpan"}</Button>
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
                title={DISCARD_TITLE}
                description={DISCARD_DESCRIPTION}
                confirmLabel="Buang"
                cancelLabel="Batal"
                variant="destructive"
                onConfirm={guard.leave.onConfirm}
            />
        </>
    );
}
