import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { format } from "date-fns";
import { ClipboardList, Loader2 } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { SelectForm, type Option } from "@/components/ui/form/select";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { cn, formatQuantity } from "@/lib/utils";
import { errorAtom } from "@/shared/store";
import { useWarehouse } from "@/features/warehouse/use.warehouse";
import {
    RequestCreateStockOpnameSchema,
    type RequestCreateStockOpnameDTO,
    type ResponseStockOpnameDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { useFormStockOpname, useStockOpnamePjOptions } from "../../use.stock-opname";
import { buildStockPeriodChoices, toUpdateStockOpnameRequest } from "../../stock-opname.schema";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    opname?: ResponseStockOpnameDTO | null;
    /** Warehouse of the Detail Gudang page: sets the Gudang and disables its select (N9). */
    fixedWarehouse?: { slug: string; name: string } | null;
}

function todayYmd(): string {
    return format(new Date(), "yyyy-MM-dd");
}

export function StockOpnamePlanDialog({ open, onOpenChange, opname = null, fixedWarehouse = null }: Props) {
    const isEdit = opname !== null;
    const navigate = useNavigate();
    const setError = useSetAtom(errorAtom);
    const [pjSearch, setPjSearch] = useState("");
    const [serverError, setServerError] = useState<string | null>(null);

    const { create, update, idempotencyKey } = useFormStockOpname(open);
    const { warehouses, isLoading: warehousesLoading } = useWarehouse(
        open
            ? {
                  stock_role: "STANDARD",
                  take: 100,
                  sortBy: "name",
                  sortOrder: "asc",
              }
            : undefined,
    );

    const initialDate = opname?.scheduled_on ?? todayYmd();
    const initialPeriod = opname?.stock_period ?? initialDate.slice(0, 7);

    const presetWarehouseSlug = opname?.warehouse.slug ?? fixedWarehouse?.slug ?? "";

    const form = useForm<RequestCreateStockOpnameDTO>({
        resolver: zodResolver(RequestCreateStockOpnameSchema),
        defaultValues: {
            warehouse_slug: presetWarehouseSlug,
            scheduled_on: initialDate,
            stock_period: initialPeriod,
            pj_account_id: opname?.pj.id ?? "",
            idempotency_key: idempotencyKey,
        },
    });

    useEffect(() => {
        if (!open) return;
        const date = opname?.scheduled_on ?? todayYmd();
        setServerError(null);
        setPjSearch("");
        form.reset({
            warehouse_slug: presetWarehouseSlug,
            scheduled_on: date,
            stock_period: opname?.stock_period ?? date.slice(0, 7),
            pj_account_id: opname?.pj.id ?? "",
            idempotency_key: form.getValues("idempotency_key"),
        });
    }, [open, opname, form, presetWarehouseSlug]);

    useEffect(() => {
        if (!open) return;
        form.setValue("idempotency_key", idempotencyKey);
    }, [open, idempotencyKey, form]);

    const selectedWarehouseSlug = useWatch({ control: form.control, name: "warehouse_slug" });
    const selectedScheduledOn = useWatch({ control: form.control, name: "scheduled_on" });
    const selectedStockPeriod = useWatch({ control: form.control, name: "stock_period" });

    const pjOptionsQuery = useStockOpnamePjOptions(
        open ? selectedWarehouseSlug : "",
        pjSearch.trim() || undefined,
    );

    const standardWarehouses = warehouses?.items ?? [];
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

    const pjOptions = useMemo<Option[]>(() => {
        const list: Option[] = (pjOptionsQuery.data ?? []).map((p) => ({
            value: p.id,
            label: p.name,
            description: p.email,
        }));
        if (opname && !list.some((opt) => opt.value === opname.pj.id)) {
            list.unshift({ value: opname.pj.id, label: opname.pj.name });
        }
        return list;
    }, [pjOptionsQuery.data, opname]);

    const periodChoices = useMemo(
        () => buildStockPeriodChoices(selectedScheduledOn || todayYmd()),
        [selectedScheduledOn],
    );

    const selectedWarehouse = standardWarehouses.find((w) => w.slug === selectedWarehouseSlug);
    const tolerancePct = isEdit ? opname.tolerance_pct : selectedWarehouse?.opname_tolerance_pct;

    const isPending = create.isPending || update.isPending;

    const onSubmit = async (values: RequestCreateStockOpnameDTO) => {
        setServerError(null);
        try {
            if (isEdit) {
                await update.mutateAsync({
                    slug: opname.slug,
                    body: toUpdateStockOpnameRequest(values),
                });
                onOpenChange(false);
            } else {
                const created = await create.mutateAsync({
                    warehouse_slug: values.warehouse_slug,
                    scheduled_on: values.scheduled_on,
                    stock_period: values.stock_period,
                    pj_account_id: values.pj_account_id,
                    idempotency_key: idempotencyKey,
                });
                onOpenChange(false);
                void navigate({ to: "/warehouse/stock-opname/$slug", params: { slug: created.slug } });
            }
        } catch (err: unknown) {
            const handled = handleApiFormError(err, form.setError, {
                onUnmappedIssue: (message) => setError({ message }),
            });
            if (handled) return;

            if (err instanceof ApiClientError) {
                if (err.status === 422 && apiErrorCode(err) === "STOCK_OPNAME_PJ_INVALID") {
                    form.setError("pj_account_id", { type: "server", message: err.message });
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
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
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
                            Tentukan gudang, tanggal jadwal, periode stok, dan PJ SO.
                        </DialogDescription>
                    </div>
                </DialogHeader>

                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    <SelectForm
                        name="warehouse_slug"
                        control={form.control}
                        label="Gudang"
                        placeholder="Pilih gudang"
                        options={warehouseOptions}
                        isLoading={warehousesLoading}
                        canSearching
                        disabled={isEdit || fixedWarehouse !== null || isPending}
                        required
                        error={form.formState.errors.warehouse_slug}
                        onValueChange={() => {
                            form.setValue("pj_account_id", "");
                            setPjSearch("");
                        }}
                    />

                    <DatePickerForm
                        name="scheduled_on"
                        control={form.control}
                        label="Tanggal jadwal"
                        placeholder="Pilih tanggal jadwal"
                        disabled={isPending}
                        required
                        error={form.formState.errors.scheduled_on}
                        onChange={(nextDate) => {
                            const choices = buildStockPeriodChoices(nextDate);
                            const current = form.getValues("stock_period");
                            if (!choices.some((c) => c.value === current)) {
                                form.setValue("stock_period", choices[0].value, { shouldValidate: true });
                            }
                        }}
                    />

                    <div className="flex flex-col gap-1.5">
                        <span className="block uppercase text-[10px] font-extrabold text-muted-foreground">
                            Periode stok <span className="text-destructive ml-1">*</span>
                        </span>
                        <div
                            role="radiogroup"
                            aria-label="Periode stok"
                            className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                        >
                            {periodChoices.map((choice) => {
                                const checked = selectedStockPeriod === choice.value;
                                return (
                                    <Button
                                        key={choice.value}
                                        type="button"
                                        role="radio"
                                        aria-checked={checked}
                                        variant={checked ? "default" : "outline"}
                                        disabled={isPending}
                                        className={cn(
                                            "h-auto flex-col items-start py-2 px-3 text-left shadow-none",
                                            !checked && "border-border bg-card text-foreground",
                                        )}
                                        onClick={() =>
                                            form.setValue("stock_period", choice.value, {
                                                shouldValidate: true,
                                                shouldDirty: true,
                                            })
                                        }
                                    >
                                        <span className="text-xs font-bold">{choice.kind}</span>
                                        <span
                                            className={cn(
                                                "text-[11px] capitalize",
                                                checked ? "text-primary-foreground/85" : "text-muted-foreground",
                                            )}
                                        >
                                            {choice.monthLabel}
                                        </span>
                                    </Button>
                                );
                            })}
                        </div>
                        {form.formState.errors.stock_period?.message && (
                            <p role="alert" className="text-xs text-destructive">
                                {form.formState.errors.stock_period.message}
                            </p>
                        )}
                    </div>

                    <SelectForm
                        name="pj_account_id"
                        control={form.control}
                        label="PJ SO"
                        placeholder={selectedWarehouseSlug ? "Pilih PJ SO" : "Pilih gudang terlebih dahulu"}
                        options={pjOptions}
                        isLoading={pjOptionsQuery.isLoading}
                        canSearching
                        onSearchChange={setPjSearch}
                        disabled={!selectedWarehouseSlug || isPending}
                        required
                        error={form.formState.errors.pj_account_id}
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
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={isPending}
                        >
                            Batal
                        </Button>
                        <Button type="submit" variant="success" disabled={isPending}>
                            {isPending ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                                    Menyimpan...
                                </>
                            ) : (
                                "Simpan"
                            )}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
