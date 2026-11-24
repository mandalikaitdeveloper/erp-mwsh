import { useEffect, useRef, type FormEvent } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useSetAtom } from "jotai";
import { AlertCircle, ClipboardList, History, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { Form } from "@/components/ui/form/main";
import { Can } from "@/components/auth/can";
import { UnitLockHint } from "@/components/signature/unit-lock-hint";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { anchorPackSuggestion, formatRmQuantity } from "../recommendation-state";
import { stockUnitLabel } from "../anchor-role.labels";
import { stockLineText } from "../paired-fg-stock.labels";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { useActionForecastRmWorkOrder } from "../use.rm";
import { WorkOrderFormSchema, type WorkOrderFormInput, type WorkOrderFormValues } from "../work-order-form.schema";

export function WorkOrderDialog({
    row,
    month,
    year,
    onOpenChange,
    onOpenHistory,
    locked = false,
}: {
    row: ResponseForecastRmDTO | null;
    month: number;
    year: number;
    onOpenChange: (open: boolean) => void;
    onOpenHistory?: () => void;
    /** The unit is submitted or released: save and delete are disabled (BR22; the server 409 is the authority). */
    locked?: boolean;
}) {
    const actions = useActionForecastRmWorkOrder();
    const { has } = usePermissions();
    const canSave = has(PERMISSIONS.forecastRm.workOrderWrite) && !locked;
    const setErrorToast = useSetAtom(errorAtom);
    const submitting = useRef(false);
    const form = useForm<WorkOrderFormInput, unknown, WorkOrderFormValues>({
        resolver: zodResolver(WorkOrderFormSchema, { error: () => "Masukkan kuantitas yang valid dan tidak negatif." }),
        defaultValues: { work_order_quantity: "" },
    });
    const { reset: resetForm, formState: { errors, isSubmitting } } = form;
    const quantity = form.watch("work_order_quantity");

    useEffect(() => {
        if (row) {
            const initialQuantity = row.work_order_quantity ?? row.recommendation_quantity;
            resetForm({ work_order_quantity: String(Number(initialQuantity.toFixed(2))) });
        }
    }, [row, resetForm]);

    if (!row) return null;
    const parsedQuantity = quantity === "" ? Number.NaN : Number(quantity);
    const validQuantity = Number.isFinite(parsedQuantity) && parsedQuantity >= 0;
    const anchor = row.planning?.anchor;
    const packSuggestion = anchor?.role === "ANCHOR" && validQuantity ? anchorPackSuggestion(parsedQuantity, anchor.stock_per_pack) : null;
    const key = { rm_slug: row.rm_slug, month, year };

    const workOrderId = row.work_order_id ?? null;
    const workOrderVersion = row.work_order_version ?? 0;
    const isApproved = row.work_order_status === "APPROVED";
    const correction = row.recommendation_correction;
    const saving = isSubmitting || actions.save.isPending;
    const saveError = "Gagal menyimpan draft Work Order.";

    const save = form.handleSubmit(async ({ work_order_quantity }) => {
        try {
            await actions.save.mutateAsync({
                ...key,
                work_order_quantity,
                expected_work_order_id: workOrderId,
                expected_version: workOrderVersion,
            });
            onOpenChange(false);
        } catch (error) {
            const handled = handleApiFormError<WorkOrderFormInput>(error, (name, issue) => {
                if (name === "work_order_quantity") {
                    form.setError(name, issue, { shouldFocus: true });
                } else {
                    setErrorToast({ message: issue.message || saveError });
                }
            }, { onUnmappedIssue: (message) => setErrorToast({ message }) });
            if (!handled) setErrorToast({ message: error instanceof ApiClientError ? error.message || saveError : saveError });
        }
    });
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (!canSave || submitting.current || saving || actions.reset.isPending) return;
        submitting.current = true;
        try {
            await save(event);
        } finally {
            submitting.current = false;
        }
    };
    const reset = () => {
        if (!row.work_order_id) return;
        actions.reset.mutate(
            {
                ...key,
                work_order_id: row.work_order_id,
                expected_version: row.work_order_version ?? 1,
            },
            { onSuccess: () => onOpenChange(false) },
        );
    };

    return (
        <Dialog open onOpenChange={(open) => { if (!submitting.current) onOpenChange(open); }}>
            <DialogContent
                className="max-w-lg"
                onOpenAutoFocus={(event) => {
                    event.preventDefault();
                    form.setFocus("work_order_quantity", { shouldSelect: canSave });
                }}
            >
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <ClipboardList className="size-5 text-primary" />
                    </div>
                    <div className="flex-1">
                        <DialogTitle className="text-base font-bold text-foreground">Workorder RM</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            {row.rm_name} · {formatForecastPeriod(month, year)}
                        </DialogDescription>
                        <p className="mt-1 text-[9px] text-muted-foreground">
                            {row.rm_code ?? "Tanpa kode"} · {row.work_order_status ?? "Belum ada Work Order"}
                            {row.work_order_version ? ` (v${row.work_order_version})` : ""}
                        </p>
                    </div>
                    {onOpenHistory && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground"
                            onClick={onOpenHistory}
                            disabled={saving}
                        >
                            <History className="size-3.5" /> Riwayat
                        </Button>
                    )}
                </DialogHeader>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-md border border-border bg-muted/50 p-3">
                        <p className="text-[9px] font-black uppercase text-muted-foreground">Rekomendasi</p>
                        <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                            {formatRmQuantity(row.recommendation_quantity)}
                        </p>
                    </div>
                    <div className="rounded-md border border-border bg-muted/50 p-3">
                        <p className="text-[9px] font-black uppercase text-muted-foreground">Net Stock</p>
                        <p className="font-mono text-sm font-bold tabular-nums text-foreground">{formatRmQuantity(row.net_stock)}</p>
                        <p className="mt-0.5 text-[9px] font-semibold uppercase text-muted-foreground">{stockLineText(row)}</p>
                    </div>
                    <div className="rounded-md border border-border bg-muted/50 p-3">
                        <p className="text-[9px] font-black uppercase text-muted-foreground">MOQ / Lead Time</p>
                        <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                            {formatRmQuantity(row.moq)} / {row.lead_time ?? 0} hari
                        </p>
                    </div>
                </div>

                {correction?.quantity != null && (
                    <div className="rounded-md border border-info/25 bg-info/10 p-2.5 text-xs">
                        <p className="font-bold text-info">Usulan Koreksi (Purchasing): {formatRmQuantity(correction.quantity)}</p>
                        {correction.reason && <p className="mt-0.5 text-muted-foreground">Alasan: {correction.reason}</p>}
                    </div>
                )}

                <Form methods={form} noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
                    <div className="space-y-2">
                        <InputForm
                            name="work_order_quantity"
                            label="Quantity Workorder"
                            type="number"
                            numberAsString
                            required
                            min={0}
                            step="0.01"
                            aria-invalid={Boolean(errors.work_order_quantity)}
                            aria-describedby="work-order-help"
                            readOnly={!canSave || saving}
                            className="h-10 text-end"
                        />
                        <p id="work-order-help" className="text-xs text-muted-foreground">
                            Nilai awal mengikuti rekomendasi atau Work Order tersimpan. Quantity dapat disesuaikan sebelum draft disimpan.
                            {canSave && " Tekan Enter untuk menyimpan draft."}
                        </p>
                        {!errors.work_order_quantity && validQuantity && parsedQuantity > 0 && parsedQuantity < row.moq && (
                            <p className="text-xs text-warning">Quantity di bawah MOQ {formatRmQuantity(row.moq)}.</p>
                        )}
                        {packSuggestion && (
                            <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/50 p-2 text-xs">
                                <span className="text-muted-foreground">
                                    = {formatRmQuantity(packSuggestion.packs)} pack. Anchor dibeli per pack utuh: {packSuggestion.wholePacks} pack = {formatRmQuantity(packSuggestion.quantity)} {stockUnitLabel(row.uom)}.
                                </span>
                                {packSuggestion.quantity !== parsedQuantity && (
                                    <Button type="button" size="sm" variant="outline" className="h-7 text-xs" disabled={!canSave || saving} onClick={() => form.setValue("work_order_quantity", String(packSuggestion.quantity), { shouldValidate: true })}>
                                        Bulatkan ke {packSuggestion.wholePacks} pack
                                    </Button>
                                )}
                            </div>
                        )}
                        {isApproved && (
                            <div className="flex items-start gap-2 rounded-md border border-warning/25 bg-warning/10 p-2 text-xs text-warning">
                                <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" />
                                <span>
                                    Mengubah kuantitas Work Order yang sudah disetujui akan membuat status kembali ke DRAFT dan memerlukan persetujuan ulang dari Purchasing (Candidates).
                                </span>
                            </div>
                        )}
                    </div>

                    <UnitLockHint locked={locked} />
                    <p className="text-xs text-muted-foreground">
                        Hapus Work Order hanya menghapus pesanan kerja periode ini; forecast tetap tersimpan. Work Order yang digunakan PO, termasuk draft, tidak dapat dihapus atau diubah kuantitasnya.
                    </p>
                    <DialogFooter className="border-t border-border pt-4 sm:justify-between">
                        {row.work_order_status && (
                            <Can perm={PERMISSIONS.forecastRm.workOrderWrite}>
                                <Button type="button" variant="destructive" onClick={reset} disabled={locked || saving || actions.reset.isPending}>
                                    <Trash2 className="size-4" /> Hapus Work Order
                                </Button>
                            </Can>
                        )}
                        <div className="flex flex-wrap justify-end gap-2 sm:ml-auto">
                            <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Batal</Button>
                            <Can perm={PERMISSIONS.forecastRm.workOrderWrite}>
                                <Button type="submit" variant="success" disabled={locked || saving || actions.reset.isPending}>
                                    {saving ? "Menyimpan…" : "Simpan Draft"}
                                </Button>
                            </Can>
                        </div>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
