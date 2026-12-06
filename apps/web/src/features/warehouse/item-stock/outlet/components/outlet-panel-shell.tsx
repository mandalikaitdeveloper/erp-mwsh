import { useEffect, useState, type ReactNode } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { useSingleFlight } from "@/hooks/use-single-flight";

const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";
const DISCARD_TITLE = "Buang perubahan?";
const DISCARD_DESCRIPTION = "Isian yang belum disimpan akan hilang.";
const CLOSE_UNCERTAIN_TITLE = "Tutup tanpa memastikan status?";
const CLOSE_UNCERTAIN_DESCRIPTION = "Periksa Kartu Stok sebelum menyimpan lagi agar tidak ganda.";

interface RejectionSource {
    firstSendFailure: { key: string; error: unknown } | null;
    postReplayRejection: { key: string; error: unknown } | null;
    acknowledge: (key: string) => void;
}

/**
 * Shows a confirmed refusal once, then frees its key: the slot of the outcome keeps the rejection until a mounted panel has
 * shown it (FS12). `show` maps the error onto a field or the message line.
 */
export function useOutletRejection(outcome: RejectionSource, active: boolean, show: (error: unknown) => void) {
    const rejection = outcome.postReplayRejection ?? outcome.firstSendFailure;
    const key = rejection?.key;
    useEffect(() => {
        if (!active || !rejection) return;
        show(rejection.error);
        outcome.acknowledge(rejection.key);
        // The key names the rejection; `show` and `outcome` change on every render.
    }, [key, active]);
}

interface OutletPanelShellProps<Values extends FieldValues> {
    title: string;
    form: UseFormReturn<Values>;
    /** True after a lost answer: the form is read-only until "Kirim Ulang" or a close. */
    uncertain: boolean;
    saving: boolean;
    /** The write key is held. Without it the panel shows no "Simpan". */
    canSave: boolean;
    canResend: boolean;
    /** Another command holds the slot: the panel only explains it. */
    blockedNotice?: string;
    /** A confirmed refusal that no field shows, and the generic failure text. */
    message: string | null;
    uncertainDescription: string;
    onCheckData: () => void;
    onSave: (values: Values, allowLeave: () => void) => Promise<void>;
    onResend: (allowLeave: () => void) => Promise<void>;
    onClose: () => void;
    children: ReactNode;
}

/**
 * The side panel of the outlet writes (DS-F04, DS-O05): the sheet, the message lines, "Batal" and "Simpan" in the footer,
 * and the questions for a close or a navigation with unsaved or unconfirmed input. The body is the fields of the caller.
 */
export function OutletPanelShell<Values extends FieldValues>({
    title, form, uncertain, saving, canSave, canResend, blockedNotice, message, uncertainDescription, onCheckData, onSave, onResend, onClose, children,
}: OutletPanelShellProps<Values>) {
    const [askUncertainClose, setAskUncertainClose] = useState(false);
    const guard = usePanelGuard({ dirty: form.formState.isDirty || uncertain, onClose });
    const closePanel = () => (uncertain ? setAskUncertainClose(true) : guard.requestClose());
    const save = useSingleFlight(async (values: Values) => { await onSave(values, guard.allowLeave); });
    const resend = useSingleFlight(async () => { await onResend(guard.allowLeave); });
    const blocked = Boolean(blockedNotice);
    const rootMessage = form.formState.errors.root?.message;

    return (
        <>
            <Sheet open onOpenChange={(open) => { if (!open && !saving) closePanel(); }}>
                <SheetContent className="sm:max-w-md">
                    <SheetHeader>
                        <SheetTitle>{title}</SheetTitle>
                    </SheetHeader>
                    <Form
                        methods={form}
                        // The write key is a UX gate. The API refuses a save without it (FS01).
                        onSubmit={form.handleSubmit((values) => (canSave && !uncertain && !saving && !blocked ? save(values) : undefined))}
                        noValidate
                        className="flex min-h-0 flex-1 flex-col"
                    >
                        <div className="flex flex-col gap-5 overflow-auto px-4">
                            {uncertain && <MutationOutcomeNotice title={UNCERTAIN_TITLE} description={uncertainDescription} actionLabel="Periksa Data" onAction={onCheckData} />}
                            {blockedNotice && <MutationOutcomeNotice title={UNCERTAIN_TITLE} description={blockedNotice} />}
                            {(message || rootMessage) && (
                                <Alert variant="destructive" className="rounded-md">
                                    <AlertDescription>{message ?? rootMessage}</AlertDescription>
                                </Alert>
                            )}
                            {children}
                        </div>
                        <SheetFooter className="flex-row justify-end">
                            <Button type="button" variant="outline" disabled={saving} onClick={closePanel}>Batal</Button>
                            {canSave && !blocked && (uncertain ? (
                                canResend && <Button type="button" variant="success" disabled={saving} onClick={() => void resend()}>{saving ? "Menyimpan..." : "Kirim Ulang"}</Button>
                            ) : (
                                <Button type="submit" variant="success" disabled={saving}>{saving ? "Menyimpan..." : "Simpan"}</Button>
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

/** A read-only line of the panel: a small label and its text (the item, the outlet, the fixed move). */
export function OutletPanelFact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="grid gap-1.5">
            <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">{label}</span>
            <p className="text-sm font-medium text-foreground">{children}</p>
        </div>
    );
}
