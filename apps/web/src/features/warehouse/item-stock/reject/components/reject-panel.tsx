import { useEffect, useState } from "react";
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
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { useItemStockLocations } from "../../stock/use.stock";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import type { ResponseItemStockRejectDTO } from "@erp/shared/warehouse/item-stock/reject/reject.schema";
import { RejectFormSchema, toRejectCommand, type RejectFormValues } from "../reject-form.schema";
import type { useActionRejectFG } from "../use.reject";
import { RejectForm } from "./reject-form";

type Outcome = Pick<ReturnType<typeof useActionRejectFG>, "status" | "isSaving" | "resending" | "attempt" | "canResend" | "submit" | "resend" | "acknowledge" | "firstSendFailure" | "postReplayRejection">;
interface Props {
    row: ResponseItemStockItemDTO;
    outcome: Outcome;
    onClose: () => void;
    file?: File | null;
    pendingUpload?: boolean;
    targetSku?: string;
    onFileChange?: (file: File | null) => void;
    onSaved: (response: ResponseItemStockRejectDTO, file: File | null) => void;
}
export function RejectPanel({ row, outcome, onClose, onSaved, file = null, onFileChange = () => undefined, pendingUpload = false, targetSku }: Props) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const restored = outcome.attempt?.payload.item_id === row.item_id ? outcome.attempt.payload : null;
    const form = useForm<RejectFormValues>({ resolver: zodResolver(RejectFormSchema), defaultValues: {
        item_id: row.item_id, location_slug: restored?.location_slug ?? "", occurred_on: restored?.occurred_on ?? today,
        qty: restored ? String(restored.qty) : "", reason: restored?.reason ?? "", notes: restored?.notes ?? "", file,
    } });
    const locations = useItemStockLocations("fg");
    const { has } = usePermissions();
    const setError = useSetAtom(errorAtom);
    const [invalidFile, setInvalidFile] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [askClose, setAskClose] = useState(false);
    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const other = outcome.attempt && outcome.attempt.payload.item_id !== row.item_id;
    const guard = usePanelGuard({ dirty: form.formState.isDirty || uncertain, onClose });
    const rejection = outcome.firstSendFailure ?? outcome.postReplayRejection;
    useEffect(() => {
        if (!rejection) return;
        const error = rejection.error;
        const code = apiErrorCode(error);
        const field = code === "STOCK_DATE_INVALID" ? "occurred_on" : code === "STOCK_INSUFFICIENT" ? "qty" : code === "STOCK_LOCATION_INVALID" ? "location_slug" : null;
        if (error instanceof ApiClientError && error.status === 429) {
            setError({ message: "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi." });
        } else if (field && error instanceof ApiClientError) form.setError(field, { type: "server", message: error.message });
        else if (!handleApiFormError(error, form.setError, {
            mapPath: (path) => {
                const name = Array.isArray(path) ? path.join(".") : path;
                if (!name) return null;
                return (["location_slug", "occurred_on", "qty", "reason", "notes"].includes(name) ? name : "root") as Path<RejectFormValues>;
            },
            onUnmappedIssue: setMessage,
        })) {
            setMessage(error instanceof Error ? error.message : "Reject belum tersimpan. Periksa isian lalu coba lagi.");
        }
        outcome.acknowledge(rejection.key);
    }, [rejection?.key]);
    const finish = (response: ResponseItemStockRejectDTO) => {
        guard.allowLeave();
        onSaved(response, form.getValues("file"));
    };
    const save = async (values: RejectFormValues) => {
        if (other || uncertain || outcome.isSaving || pendingUpload || invalidFile) return;
        try {
            const result = await outcome.submit(toRejectCommand(values));
            if (result.sent) finish(result.response);
        } catch {
            // The outcome layer holds the error.
        }
    };
    const resend = async () => {
        try {
            const result = await outcome.resend();
            if (result.sent) finish(result.response);
        } catch {
            // The outcome layer holds the error.
        }
    };
    const close = () => uncertain ? setAskClose(true) : guard.requestClose();
    const locationOptions = (locations.data?.locations ?? []).map((location) => ({
        value: location.slug,
        label: location.name,
    }));

    return (
        <>
            <Sheet open onOpenChange={(open) => { if (!open && !outcome.isSaving && !pendingUpload) close(); }}>
                <SheetContent className="sm:max-w-md">
                    <SheetHeader><SheetTitle>Reject Stok FG</SheetTitle></SheetHeader>
                    <Form methods={form} onSubmit={form.handleSubmit(save)} noValidate className="flex min-h-0 flex-1 flex-col">
                        <div className="flex flex-col gap-5 overflow-auto px-4">
                            {uncertain && !other && (
                                <MutationOutcomeNotice
                                    title="Status penyimpanan belum pasti"
                                    description="Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."
                                    actionLabel="Periksa Data"
                                    onAction={() => { window.open("/warehouse/item-stock/fg/reject", "_blank", "noopener,noreferrer"); }}
                                />
                            )}
                            {other && (
                                <MutationOutcomeNotice
                                    title="Status penyimpanan belum pasti"
                                    description={`Reject ${targetSku ?? "item lain"} belum dipastikan. Buka Reject item itu untuk memastikan lebih dulu.`}
                                />
                            )}
                            {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
                            {form.formState.errors.root?.message && (
                                <Alert variant="destructive"><AlertDescription>{form.formState.errors.root.message}</AlertDescription></Alert>
                            )}
                            {locations.isError && (
                                <Alert variant="destructive">
                                    <AlertDescription>
                                        Daftar lokasi gagal dimuat. Coba lagi.
                                        <Button type="button" variant="outline" size="sm" onClick={() => void locations.refetch()}>Coba Lagi</Button>
                                    </AlertDescription>
                                </Alert>
                            )}
                            {!locations.isLoading && !locations.isError && locations.data?.locations.length === 0 && (
                                <p className="text-sm text-muted-foreground">Belum ada gudang untuk stok</p>
                            )}
                            <RejectForm
                                form={form}
                                row={row}
                                today={today}
                                onFileChange={onFileChange}
                                onInvalidFile={setInvalidFile}
                                locations={locationOptions}
                                disabled={Boolean(other) || uncertain || outcome.isSaving || pendingUpload}
                            />
                        </div>
                        <SheetFooter className="flex-row justify-end">
                            <Button type="button" variant="outline" disabled={outcome.isSaving || pendingUpload} onClick={close}>Batal</Button>
                            {has(PERMISSIONS.warehouse.itemStockFgReject) && !other && (uncertain ? (
                                outcome.canResend && <Button type="button" variant="success" onClick={() => void resend()}>Kirim Ulang</Button>
                            ) : (
                                <Button type="submit" variant="success" disabled={outcome.isSaving || pendingUpload || locations.isLoading}>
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
                description="Periksa Riwayat Reject sebelum mencatat reject lagi agar tidak ganda."
                confirmLabel="Tutup" cancelLabel="Batal" onConfirm={() => { guard.allowLeave(); onClose(); }}
            />
            <ConfirmDialog
                open={guard.leave.open} onOpenChange={guard.leave.onOpenChange}
                title={uncertain ? "Tutup tanpa memastikan status?" : "Buang perubahan?"}
                description={uncertain ? "Periksa Riwayat Reject sebelum mencatat reject lagi agar tidak ganda." : "Isian yang belum disimpan akan hilang."}
                confirmLabel={uncertain ? "Tutup" : "Buang"} cancelLabel="Batal" onConfirm={guard.leave.onConfirm}
            />
        </>
    );
}
