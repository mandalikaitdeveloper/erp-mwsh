import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { format } from "date-fns";
import { AlertTriangle, ClipboardList, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { SelectForm, type Option } from "@/components/ui/form/select";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { handleApiFormError } from "@/lib/utils/error";
import { formatQuantity } from "@/lib/utils";
import { errorAtom, notificationAtom } from "@/shared/store";
import { useOpnameWarehouses } from "@/features/warehouse/stock-opname/use.opname-warehouses";
import type { ResponseStockOpnameDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import {
    useActionCreateStockOpnamePlan,
    useActionUpdateStockOpnamePlan,
    useStockOpnamePicOptions,
    type StockOpnamePlanCreateSlot,
    type StockOpnamePlanUpdateSlot,
} from "@/features/warehouse/stock-opname/use.stock-opname";
import { StockOpnamePlanFormSchema, toUpdateStockOpnameRequest, type StockOpnamePlanFormValues } from "@/features/warehouse/stock-opname/stock-opname.schema";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    opname?: ResponseStockOpnameDTO | null;
    /** Warehouse of the Detail Gudang page: sets the Gudang and disables its select (N9). */
    fixedWarehouse?: { slug: string; name: string } | null;
    /** A page that owns the attempt slot keeps an uncertain attempt after this dialog unmounts (FS12). Default: the dialog owns it. */
    createSlot?: StockOpnamePlanCreateSlot;
    updateSlot?: StockOpnamePlanUpdateSlot;
}

function todayYmd(): string {
    return format(new Date(), "yyyy-MM-dd");
}

export function StockOpnamePlanDialog({ open, onOpenChange, opname = null, fixedWarehouse = null, createSlot, updateSlot }: Props) {
    const isEdit = opname !== null;
    const navigate = useNavigate();
    const setError = useSetAtom(errorAtom);
    const notify = useSetAtom(notificationAtom);
    const [picSearch, setPicSearch] = useState("");
    const [serverError, setServerError] = useState<string | null>(null);
    const [askClose, setAskClose] = useState(false);

    const createAction = useActionCreateStockOpnamePlan(createSlot);
    const updateAction = useActionUpdateStockOpnamePlan(opname?.slug ?? "", updateSlot);
    const action = isEdit ? updateAction : createAction;
    // STANDARD Warehouses plus "Gudang QC" (AC63).
    const { warehouses, isLoading: warehousesLoading, isError: warehousesError, refetch: refetchWarehouses } = useOpnameWarehouses(open);

    const initialDate = opname?.scheduled_on ?? todayYmd();

    const presetWarehouseSlug = opname?.warehouse.slug ?? fixedWarehouse?.slug ?? "";

    const form = useForm<StockOpnamePlanFormValues>({
        resolver: zodResolver(StockOpnamePlanFormSchema),
        defaultValues: {
            warehouse_slug: presetWarehouseSlug,
            scheduled_on: initialDate,
            pic_account_id: opname?.pic.id ?? "",
        },
    });

    const held = action.attempt?.payload;
    useEffect(() => {
        if (!open) return;
        setServerError(null);
        setPicSearch("");
        // A reopened dialog shows the held attempt, which only a resend may send again (FS10, FS12).
        form.reset({
            warehouse_slug: held && "warehouse_slug" in held ? held.warehouse_slug : presetWarehouseSlug,
            scheduled_on: held?.scheduled_on ?? opname?.scheduled_on ?? todayYmd(),
            pic_account_id: held?.pic_account_id ?? opname?.pic.id ?? "",
        });
    }, [open, opname, form, presetWarehouseSlug]);

    // The dialog shows a rejection by field or message, then lets the slot go (the next send gets a fresh key).
    useEffect(() => {
        const failure = action.firstSendFailure ?? action.postReplayRejection;
        if (failure) action.acknowledge(failure.key);
    }, [action.firstSendFailure, action.postReplayRejection, action.acknowledge]);

    const selectedWarehouseSlug = useWatch({ control: form.control, name: "warehouse_slug" });

    const picOptionsQuery = useStockOpnamePicOptions(
        open ? selectedWarehouseSlug : "",
        picSearch.trim() || undefined,
    );

    const standardWarehouses = warehouses;
    const warehouseOptions = useMemo<Option[]>(() => {
        const list = standardWarehouses.map((w) => ({
            value: w.slug,
            label: w.name,
            description: w.slug,
        }));
        if (opname && !list.some((opt) => opt.value === opname.warehouse.slug)) {
            list.unshift({
                value: opname.warehouse.slug,
                label: opname.warehouse.name,
                description: opname.warehouse.slug,
            });
        }
        if (fixedWarehouse && !list.some((opt) => opt.value === fixedWarehouse.slug)) {
            list.unshift({ value: fixedWarehouse.slug, label: fixedWarehouse.name, description: fixedWarehouse.slug });
        }
        return list;
    }, [standardWarehouses, opname, fixedWarehouse]);

    const picOptions = useMemo<Option[]>(() => {
        const list: Option[] = (picOptionsQuery.data ?? []).map((p) => ({
            value: p.id,
            label: p.name,
            description: p.email,
        }));
        if (opname && !list.some((opt) => opt.value === opname.pic.id)) {
            list.unshift({ value: opname.pic.id, label: opname.pic.name });
        }
        return list;
    }, [picOptionsQuery.data, opname]);

    const selectedWarehouse = standardWarehouses.find((w) => w.slug === selectedWarehouseSlug);
    const tolerancePct = isEdit ? opname.tolerance_pct : selectedWarehouse?.opname_tolerance_pct;

    // An uncertain attempt freezes the form: only "Kirim Ulang" may send it again (FS12).
    const uncertain = action.status === "uncertain" || action.resending;
    const locked = uncertain || action.isSaving;

    const close = (next: boolean) => {
        // A send that is running cannot be dropped: its answer must show here (FS12).
        if (!next && action.isSaving) return;
        if (!next && uncertain) setAskClose(true);
        else onOpenChange(next);
    };

    const saved = (response: ResponseStockOpnameDTO) => {
        notify({ title: "Plan Stock Opname", message: isEdit ? "Plan stock opname diperbarui" : "Plan stock opname dibuat" });
        onOpenChange(false);
        if (!isEdit) void navigate({ to: "/warehouse/stock-opname/$slug", params: { slug: response.slug } });
    };

    const showFailure = (err: unknown) => {
        // An uncertain answer shows the outcome notice; an error message would only repeat it.
        if (classifyMutationOutcome(err) === "uncertain") return;
        const handled = handleApiFormError(err, form.setError, {
            onUnmappedIssue: (message) => setError({ message }),
        });
        if (handled) return;

        if (err instanceof ApiClientError) {
            if (err.status === 422 && apiErrorCode(err) === "STOCK_OPNAME_PIC_INVALID") {
                form.setError("pic_account_id", { type: "server", message: err.message });
                return;
            }
            if (err.status === 409) {
                setError({ message: err.message });
                return;
            }
            setServerError(err.message);
            return;
        }
        setError({ message: "Gagal menyimpan plan stock opname" });
    };

    const onSubmit = async (values: StockOpnamePlanFormValues) => {
        setServerError(null);
        try {
            const result = isEdit
                ? await updateAction.submit(toUpdateStockOpnameRequest(values))
                : await createAction.submit(values);
            if (result.sent) saved(result.response);
        } catch (err: unknown) {
            showFailure(err);
        }
    };

    const resend = async () => {
        setServerError(null);
        try {
            const result = await action.resend();
            if (result.sent) saved(result.response);
        } catch (err: unknown) {
            showFailure(err);
        }
    };

    return (
        <>
            <Dialog open={open} onOpenChange={close}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader className="flex flex-row items-center gap-3">
                        <div className="rounded-md bg-primary/10 p-2.5">
                            <ClipboardList className="size-5 text-primary" aria-hidden="true" />
                        </div>
                        <div>
                            <DialogTitle className="text-base font-bold text-foreground">
                                {isEdit ? "Edit plan stock opname" : "Buat plan stock opname"}
                            </DialogTitle>
                            <DialogDescription className="text-xs text-muted-foreground">
                                Tentukan gudang, tanggal jadwal dan PJ SO.
                            </DialogDescription>
                        </div>
                    </DialogHeader>

                    <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                        {uncertain && (
                            <MutationOutcomeNotice
                                title="Status penyimpanan belum pasti"
                                description="Kirim ulang untuk memastikan status."
                                actionLabel="Periksa Data"
                                disabled={action.isSaving}
                                onAction={() => void action.checkData()}
                            />
                        )}

                        {warehousesError && (
                            <Alert variant="destructive">
                                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                                <AlertDescription className="flex items-center justify-between gap-2">
                                    <span>Daftar gudang gagal dimuat. Gudang QC mungkin tidak tampil. Coba lagi.</span>
                                    <Button type="button" variant="outline" size="xs" onClick={() => void refetchWarehouses()}>
                                        Coba lagi
                                    </Button>
                                </AlertDescription>
                            </Alert>
                        )}

                        <SelectForm
                            name="warehouse_slug"
                            control={form.control}
                            label="Gudang"
                            placeholder="Pilih gudang"
                            options={warehouseOptions}
                            isLoading={warehousesLoading}
                            canSearching
                            disabled={isEdit || fixedWarehouse !== null || locked}
                            required
                            error={form.formState.errors.warehouse_slug}
                            onValueChange={() => {
                                form.setValue("pic_account_id", "");
                                setPicSearch("");
                            }}
                        />

                        <DatePickerForm
                            name="scheduled_on"
                            control={form.control}
                            label="Tanggal jadwal"
                            placeholder="Pilih tanggal jadwal"
                            disabled={locked}
                            required
                            error={form.formState.errors.scheduled_on}
                        />

                        <SelectForm
                            name="pic_account_id"
                            control={form.control}
                            label="PJ SO"
                            placeholder={selectedWarehouseSlug ? "Pilih PJ SO" : "Pilih gudang terlebih dahulu"}
                            options={picOptions}
                            isLoading={picOptionsQuery.isLoading}
                            canSearching
                            onSearchChange={setPicSearch}
                            disabled={!selectedWarehouseSlug || locked}
                            required
                            error={form.formState.errors.pic_account_id}
                        />

                        <p className="text-xs text-muted-foreground tabular-nums">
                            {tolerancePct !== undefined
                                ? isEdit
                                    ? `Toleransi: ${formatQuantity(tolerancePct, 2)} %`
                                    : `Toleransi: ${formatQuantity(tolerancePct, 2)} % (dari pengaturan gudang)`
                                : "Toleransi: — (pilih gudang untuk melihat pengaturan gudang)"}
                        </p>

                        {serverError && (
                            <p role="alert" className="text-xs font-medium text-destructive">
                                {serverError}
                            </p>
                        )}

                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => close(false)} disabled={action.isSaving}>
                                Batal
                            </Button>
                            {uncertain ? (
                                <Button type="button" variant="success" disabled={!action.canResend || action.isSaving} onClick={() => void resend()}>
                                    Kirim Ulang
                                </Button>
                            ) : (
                                <Button type="submit" variant="success" disabled={action.isSaving || warehousesError}>
                                    {action.isSaving ? (
                                        <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                                            Menyimpan...
                                        </>
                                    ) : (
                                        "Simpan"
                                    )}
                                </Button>
                            )}
                        </DialogFooter>
                    </Form>
                </DialogContent>
            </Dialog>
            <ConfirmDialog
                open={askClose}
                onOpenChange={setAskClose}
                title="Tutup tanpa memastikan status?"
                description="Periksa status plan sebelum mencoba lagi."
                confirmLabel="Tutup"
                onConfirm={() => onOpenChange(false)}
            />
        </>
    );
}
