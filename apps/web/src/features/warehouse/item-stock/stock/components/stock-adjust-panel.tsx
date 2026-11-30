import { useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useBlocker } from "@tanstack/react-router";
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
import { useSingleFlight } from "@/hooks/use-single-flight";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { handleApiFormError } from "@/lib/utils/error";
import { useFormItemStockAdjust, useItemStockLocations } from "../use.stock";
import type { ItemStockType } from "../stock.service";
import { itemStockAdjustFormSchemas, type ItemStockAdjustFormValues } from "../stock.schema";
import { ADJUST_MODE_OPTIONS, adjustPeriodOptions, nextAdjustAttempt, type AdjustAttempt } from "./stock-adjust-form";
import { currentPeriodMonth, periodMonthLabel } from "./stock-state";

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
}

/**
 * The Adjust side panel of one item (ui.md → Adjust side panel). One body per save: a double click sends one request,
 * and a changed payload gets a new key (FS10). A lost answer keeps the form read-only until "Kirim Ulang" or a close (FS12).
 */
export function StockAdjustPanel({ type, row, onClose }: StockAdjustPanelProps) {
    const [now] = useState(() => new Date());
    const adjust = useFormItemStockAdjust(type);
    const locations = useItemStockLocations(type);
    const periods = adjustPeriodOptions(now);
    const currentPeriod = currentPeriodMonth(now);
    const form = useForm<ItemStockAdjustFormValues>({
        resolver: zodResolver(itemStockAdjustFormSchemas[type]),
        defaultValues: { item_id: row.item_id, location_slug: "", period_month: currentPeriod, mode: "IN", qty: "", reason: "" },
    });
    const period = form.watch("period_month");

    const [uncertain, setUncertain] = useState(false);
    const [pageMessage, setPageMessage] = useState<string | null>(null);
    const [askDiscard, setAskDiscard] = useState(false);
    const [askUncertainClose, setAskUncertainClose] = useState(false);
    const attemptRef = useRef<AdjustAttempt | null>(null);
    const allowLeaveRef = useRef(false);
    const dirty = form.formState.isDirty || uncertain;
    const dirtyRef = useRef(dirty);
    dirtyRef.current = dirty;

    // In-app navigation and a tab close ask as well (DS-O05). A saved adjust lifts the guard for that leave.
    const blocker = useBlocker({
        shouldBlockFn: () => dirtyRef.current && !allowLeaveRef.current,
        enableBeforeUnload: () => dirtyRef.current && !allowLeaveRef.current,
        withResolver: true,
    });

    const closeNow = () => {
        allowLeaveRef.current = true;
        onClose();
    };
    const requestClose = () => {
        if (uncertain) setAskUncertainClose(true);
        else if (dirty) setAskDiscard(true);
        else onClose();
    };

    const showFailure = (error: unknown) => {
        // A lost answer is not a failure: the save may have committed (DS-M07, FS12).
        if (classifyMutationOutcome(error) === "uncertain") {
            setUncertain(true);
            return;
        }
        setUncertain(false);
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
            closeNow();
        } catch (error) {
            showFailure(error);
        }
    });

    const onSubmit = (values: ItemStockAdjustFormValues) => send(nextAdjustAttempt(attemptRef.current, values));
    const onResend = () => {
        if (attemptRef.current) void send(attemptRef.current);
    };

    const busy = adjust.isPending;
    const fieldsDisabled = busy || uncertain;
    const locationOptions = (locations.data?.locations ?? []).map((location) => ({ value: location.slug, label: location.name }));
    const title = type === "fg" ? "Adjust Stok FG" : "Adjust Stok RM";

    return (
        <>
            <Sheet open onOpenChange={(open) => { if (!open && !busy) requestClose(); }}>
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
                                options={periods.map((value) => ({ value, label: periodMonthLabel(value) }))}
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
                            <Button type="button" variant="outline" disabled={busy} onClick={requestClose}>Batal</Button>
                            {uncertain ? (
                                <Button type="button" variant="success" disabled={busy} onClick={onResend}>
                                    {busy ? "Menyimpan..." : "Kirim Ulang"}
                                </Button>
                            ) : (
                                <Button type="submit" variant="success" disabled={busy}>{busy ? "Menyimpan..." : "Simpan"}</Button>
                            )}
                        </SheetFooter>
                    </Form>
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={askDiscard}
                onOpenChange={setAskDiscard}
                title={DISCARD_TITLE}
                description={DISCARD_DESCRIPTION}
                confirmLabel="Buang"
                cancelLabel="Batal"
                variant="destructive"
                onConfirm={() => {
                    setAskDiscard(false);
                    closeNow();
                }}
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
                    closeNow();
                }}
            />
            <ConfirmDialog
                open={blocker.status === "blocked"}
                onOpenChange={(open) => { if (!open) blocker.reset?.(); }}
                title={DISCARD_TITLE}
                description={DISCARD_DESCRIPTION}
                confirmLabel="Buang"
                cancelLabel="Batal"
                variant="destructive"
                onConfirm={() => {
                    allowLeaveRef.current = true;
                    blocker.proceed?.();
                }}
            />
        </>
    );
}
