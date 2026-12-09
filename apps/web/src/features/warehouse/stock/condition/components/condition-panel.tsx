import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type Path } from "react-hook-form";
import { useSetAtom } from "jotai";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { usePermissions } from "@/features/auth/use.permissions";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { adjustOutcomeDescription } from "@/features/warehouse/stock/stock/components/stock-adjust-form";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { stockInsufficientAvailable, stockInsufficientMessage, stockInsufficientRemainderMessage } from "@/features/warehouse/stock/stock/stock-insufficient";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { useItemStockLocations } from "@/features/warehouse/stock/stock/use.stock";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import type { ResponseItemStockConditionDTO } from "@erp/shared/warehouse/stock/condition/condition.schema";
import { ConditionFormSchema, toConditionCommand, type ConditionFormValues } from "../condition-form.schema";
import { allowedConditionMoves, CONDITION_LABELS, conditionMoveOf, conditionMoveValueOf, conditionSourceQty } from "../condition-moves";
import type { useActionConditionFG } from "../use.condition";
import { ConditionForm } from "./condition-form";

type Outcome = Pick<ReturnType<typeof useActionConditionFG>, "status" | "isSaving" | "resending" | "attempt" | "canResend" | "submit" | "resend" | "acknowledge" | "firstSendFailure" | "postReplayRejection" | "error">;
interface Props {
    row: ResponseItemStockItemDTO;
    outcome: Outcome;
    onClose: () => void;
    file?: File | null;
    pendingUpload?: boolean;
    targetSku?: string;
    onFileChange?: (file: File | null) => void;
    onSaved: (response: ResponseItemStockConditionDTO, file: File | null) => void;
}
/** The side panel "Ubah Kondisi FG" (ui.md, S7e): the Reject panel with the field "Perpindahan" first. */
export function ConditionPanel({ row, outcome, onClose, onSaved, file = null, onFileChange = () => undefined, pendingUpload = false, targetSku }: Props) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const other = outcome.attempt && outcome.attempt.payload.item_id !== row.item_id;
    const restored = outcome.attempt?.payload.item_id === row.item_id ? outcome.attempt.payload : null;
    const { has } = usePermissions();
    const moves = allowedConditionMoves(has);
    const restoredMove = restored ? conditionMoveValueOf(restored.from_condition, restored.to_condition) : undefined;
    const form = useForm<ConditionFormValues>({ resolver: zodResolver(ConditionFormSchema), defaultValues: {
        item_id: row.item_id, move: restoredMove ?? moves[0]?.value ?? "GOOD_REJECT", location_slug: restored?.location_slug ?? "", occurred_on: restored?.occurred_on ?? today,
        qty: restored ? String(restored.qty) : "", reason: restored?.reason ?? "", notes: restored?.notes ?? "", file: other ? null : file,
    } });
    const locations = useItemStockLocations("fg");
    const setError = useSetAtom(errorAtom);
    const [committed, setCommitted] = useState(false);
    const canWrite = moves.length > 0;
    const [message, setMessage] = useState<string | null>(null);
    const [askClose, setAskClose] = useState(false);
    const uncertain = !other && (outcome.status === "uncertain" || outcome.resending);
    const guard = usePanelGuard({ dirty: form.formState.isDirty || uncertain, onClose });
    const rejection = outcome.firstSendFailure ?? outcome.postReplayRejection;
    const initialError = useRef(outcome.error);
    useEffect(() => {
        if (!other && outcome.error !== initialError.current && outcome.error instanceof ApiClientError && outcome.error.status === 429) {
            setError({ message: "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi." });
        }
    }, [other, outcome.error, setError]);
    useEffect(() => {
        if (other || !rejection) return;
        const error = rejection.error;
        const code = apiErrorCode(error);
        const field = code === "STOCK_DATE_INVALID" ? "occurred_on" : code === "STOCK_INSUFFICIENT" ? "qty" : code === "STOCK_LOCATION_INVALID" ? "location_slug" : null;
        if (error instanceof ApiClientError && error.status === 429) {
            if (error !== outcome.error) setError({ message: "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi." });
        } else if (code === "STOCK_INSUFFICIENT" && error instanceof ApiClientError) {
            const from = conditionMoveOf(form.getValues("move")).from;
            const balance = row.balances.find((item) => item.location_slug === form.getValues("location_slug"));
            const remainder = stockInsufficientAvailable(error, conditionSourceQty(balance, from));
            form.setError("qty", { type: "server", message: from === "GOOD" ? stockInsufficientMessage(remainder) : stockInsufficientRemainderMessage(CONDITION_LABELS[from], remainder) });
        } else if (field && error instanceof ApiClientError) form.setError(field, { type: "server", message: error.message });
        else if (!handleApiFormError(error, form.setError, {
            mapPath: (path) => {
                const name = Array.isArray(path) ? path.join(".") : path;
                if (!name) return null;
                if (name === "to_condition" || name === "from_condition") return "move" as Path<ConditionFormValues>;
                return (["location_slug", "occurred_on", "qty", "reason", "notes"].includes(name) ? name : "root") as Path<ConditionFormValues>;
            },
            onUnmappedIssue: setMessage,
        })) {
            setMessage(error instanceof ApiClientError && error.message ? error.message : "Perubahan kondisi belum tersimpan. Periksa isian lalu coba lagi.");
        }
        outcome.acknowledge(rejection.key);
    }, [rejection?.key, other]);
    const finish = (response: ResponseItemStockConditionDTO) => {
        setCommitted(true);
        guard.allowLeave();
        onSaved(response, form.getValues("file"));
    };
    const saveFlight = useSingleFlight(async (values: ConditionFormValues) => {
        setMessage(null);
        form.clearErrors("root");
        try {
            const result = await outcome.submit(toConditionCommand(values));
            if (result.sent) finish(result.response);
        } catch {
            // The outcome layer holds the error.
        }
    });
    const save = (values: ConditionFormValues) => {
        if (!canWrite || other || uncertain || outcome.isSaving || pendingUpload || committed) return;
        return saveFlight(values);
    };
    const resendFlight = useSingleFlight(async () => {
        setMessage(null);
        form.clearErrors("root");
        try {
            const result = await outcome.resend();
            if (result.sent) finish(result.response);
        } catch {
            // The outcome layer holds the error.
        }
    });
    const resend = () => {
        if (!canWrite || other || !outcome.canResend || outcome.isSaving || pendingUpload || committed) return;
        return resendFlight();
    };
    const close = () => uncertain ? setAskClose(true) : guard.requestClose();
    const locationOptions = (locations.data?.locations ?? []).map((location) => ({
        value: location.slug,
        label: location.name,
    }));
    const moveOptions = moves.map((move) => ({ value: move.value, label: move.label }));

    return (
        <>
            <Sheet open onOpenChange={(open) => { if (!open && !outcome.isSaving && !pendingUpload) close(); }}>
                <SheetContent className="sm:max-w-md">
                    <SheetHeader><SheetTitle>Ubah Kondisi FG</SheetTitle></SheetHeader>
                    <Form methods={form} onSubmit={form.handleSubmit(save)} noValidate className="flex min-h-0 flex-1 flex-col">
                        <div className="flex flex-col gap-5 overflow-auto px-4">
                            {uncertain && !other && (
                                <MutationOutcomeNotice
                                    title="Status penyimpanan belum pasti"
                                    description={adjustOutcomeDescription(null, outcome.error instanceof ApiClientError && outcome.error.status === 429 ? null : outcome.error)}
                                    actionLabel="Periksa Data"
                                    onAction={() => { window.open("/warehouse/stock/fg/condition", "_blank", "noopener,noreferrer"); }}
                                />
                            )}
                            {other && (
                                <MutationOutcomeNotice
                                    title="Status penyimpanan belum pasti"
                                    description={`Ubah Kondisi ${targetSku ?? "item lain"} belum dipastikan. Buka Ubah Kondisi item itu untuk memastikan lebih dulu.`}
                                />
                            )}
                            {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
                            {form.formState.errors.root?.message && (
                                <Alert variant="destructive"><AlertDescription>{form.formState.errors.root.message}</AlertDescription></Alert>
                            )}
                            {outcome.status === "failure" && outcome.error !== null && !(outcome.error instanceof ApiClientError) && !other && (
                                <Alert variant="destructive"><AlertDescription>Perubahan kondisi belum tersimpan. Periksa isian lalu coba lagi.</AlertDescription></Alert>
                            )}
                            {locations.isError && (
                                <Alert variant="destructive">
                                    <AlertDescription>
                                        Daftar lokasi gagal dimuat. Coba lagi.
                                        <Button type="button" variant="outline" size="sm" onClick={() => void locations.refetch()}>Coba Lagi</Button>
                                    </AlertDescription>
                                </Alert>
                            )}
                            <ConditionForm
                                form={form}
                                row={row}
                                today={today}
                                moves={moveOptions}
                                onFileChange={onFileChange}
                                locationsLoading={locations.isLoading}
                                locationsEmpty={!locations.isLoading && !locations.isError && locations.data?.locations.length === 0}
                                locations={locationOptions}
                                disabled={Boolean(other) || uncertain || outcome.isSaving || pendingUpload || committed}
                            />
                        </div>
                        <SheetFooter className="flex-row justify-end">
                            <Button type="button" variant="outline" disabled={outcome.isSaving || pendingUpload} onClick={close}>Batal</Button>
                            {canWrite && !other && (uncertain ? (
                                outcome.canResend && <Button type="button" variant="success" disabled={outcome.isSaving || pendingUpload || committed} onClick={() => void resend()}>{outcome.isSaving || pendingUpload ? "Menyimpan..." : "Kirim Ulang"}</Button>
                            ) : (
                                <Button type="submit" variant="success" disabled={outcome.isSaving || pendingUpload || locations.isLoading || committed}>
                                    {outcome.isSaving || pendingUpload ? "Menyimpan..." : "Simpan"}
                                </Button>
                            ))}
                        </SheetFooter>
                    </Form>
                </SheetContent>
            </Sheet>
            <ConfirmDialog
                open={guard.discard.open} onOpenChange={guard.discard.onOpenChange}
                title="Buang perubahan?" description="Isian yang belum disimpan akan hilang."
                confirmLabel="Buang" cancelLabel="Batal" variant="destructive" onConfirm={guard.discard.onConfirm}
            />
            <ConfirmDialog
                open={askClose} onOpenChange={setAskClose} title="Tutup tanpa memastikan status?"
                description="Periksa Riwayat Kondisi sebelum mengubah kondisi lagi agar tidak ganda."
                confirmLabel="Tutup" cancelLabel="Batal" onConfirm={() => { guard.allowLeave(); onClose(); }}
            />
            <ConfirmDialog
                open={guard.leave.open} onOpenChange={guard.leave.onOpenChange}
                title={uncertain ? "Tutup tanpa memastikan status?" : "Buang perubahan?"}
                description={uncertain ? "Periksa Riwayat Kondisi sebelum mengubah kondisi lagi agar tidak ganda." : "Isian yang belum disimpan akan hilang."}
                confirmLabel={uncertain ? "Tutup" : "Buang"} cancelLabel="Batal" variant={uncertain ? "default" : "destructive"} onConfirm={guard.leave.onConfirm}
            />
        </>
    );
}
