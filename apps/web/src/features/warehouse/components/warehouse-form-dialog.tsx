import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Warehouse, Pencil, Save, Loader2 } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Form as BaseForm } from "@/components/ui/form/main";

// reason: Form spreads ...rest to native <form> but FormProps omits standard form attributes
const Form = BaseForm as React.ComponentType<
    React.ComponentProps<typeof BaseForm> & { noValidate?: boolean }
>;
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { cn } from "@/lib/utils";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
import { WAREHOUSE_TYPE, type WarehouseTypeDTO } from "@erp/shared";
import { useWarehouseForm } from "../use.warehouse";
import {
    RequestWarehouseSchema,
    type RequestWarehouseDTO,
    type ResponseWarehouseDTO,
} from "@erp/shared/warehouse/warehouse.schema";
import { WAREHOUSE_TYPE_LABELS, WAREHOUSE_STOCK_ROLE_OPTIONS } from "../warehouse.constants";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Null/undefined → create mode; a warehouse → edit mode. */
    warehouse?: ResponseWarehouseDTO | null;
    onSuccess?: (data: ResponseWarehouseDTO) => void;
}

const DEFAULTS: RequestWarehouseDTO = {
    name: "",
    type: [],
    stock_role: "STANDARD",
    address: null,
    latitude: null,
    longitude: null,
};

export function WarehouseFormDialog({ open, onOpenChange, warehouse, onSuccess }: Props) {
    const { create, update } = useWarehouseForm();
    const setError = useSetAtom(errorAtom);
    const isEdit = !!warehouse;
    const isPending = create.isPending || update.isPending;

    const form = useForm({
        resolver: zodResolver(RequestWarehouseSchema),
        defaultValues: DEFAULTS,
    });

    // Re-seed on open so the dialog reflects the current row (or a clean slate).
    useEffect(() => {
        if (!open) return;
        form.reset(
            warehouse
                ? {
                      name: warehouse.name,
                      type: warehouse.type,
                      stock_role: warehouse.stock_role,
                      address: warehouse.address,
                      latitude: warehouse.latitude,
                      longitude: warehouse.longitude,
                  }
                : DEFAULTS,
        );
    }, [open, warehouse, form]);

    const onSubmit = async (data: RequestWarehouseDTO) => {
        try {
            const res = isEdit
                ? await update.mutateAsync({ slug: warehouse.slug, body: data })
                : await create.mutateAsync(data);
            form.reset(DEFAULTS);
            onSuccess?.(res);
            onOpenChange(false);
        } catch (error) {
            // handleApiFormError only wires 400-with-details onto fields; any
            // other failure (400 duplicate name, 500, network) returns false and
            // would otherwise vanish — surface it as a toast so the form never
            // fails silently with the dialog stuck open.
            const handled = handleApiFormError(error, form.setError);
            if (!handled) {
                setError({
                    message:
                        error instanceof ApiClientError
                            ? error.message
                            : "Gagal menyimpan gudang",
                });
            }
        }
    };

    // `type` is a non-empty array; toggle values in/out of the selection.
    const selectedTypes = (form.watch("type") ?? []) as WarehouseTypeDTO[];
    const toggleType = (t: WarehouseTypeDTO) => {
        const next = selectedTypes.includes(t)
            ? selectedTypes.filter((x) => x !== t)
            : [...selectedTypes, t];
        form.setValue("type", next, { shouldDirty: true, shouldValidate: true });
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(v) => {
                if (!v) form.reset(DEFAULTS);
                onOpenChange(v);
            }}
        >
            <DialogContent className="sm:max-w-lg">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div
                        className={cn(
                            "p-2.5 rounded-md",
                            isEdit ? "bg-info/10" : "bg-primary/10",
                        )}
                    >
                        {isEdit ? (
                            <Pencil className="w-5 h-5 text-info" />
                        ) : (
                            <Warehouse className="w-5 h-5 text-primary" />
                        )}
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {isEdit ? "Edit Gudang" : "Tambah Gudang Baru"}
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground font-medium">
                            {isEdit
                                ? "Perbarui data master gudang."
                                : "Daftarkan gudang baru ke dalam sistem."}
                        </p>
                    </div>
                </DialogHeader>

                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} noValidate>
                    <div className="py-2 flex flex-col gap-3">
                        <InputForm
                            required
                            control={form.control}
                            name="name"
                            label="NAMA GUDANG"
                            placeholder="Gudang Pusat Jakarta"
                            error={form.formState.errors.name}
                        />

                        <div>
                            <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                                TIPE GUDANG <span className="text-destructive">*</span>
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                                {WAREHOUSE_TYPE.map((t) => {
                                    const active = selectedTypes.includes(t);
                                    return (
                                        <Button
                                            key={t}
                                            type="button"
                                            variant={active ? "default" : "outline"}
                                            size="sm"
                                            aria-pressed={active}
                                            className={cn(
                                                "py-2 text-[10px] font-black uppercase tracking-widest",
                                                active
                                                    ? "bg-primary text-primary-foreground border-primary"
                                                    : "bg-card text-muted-foreground border-border hover:border-primary/40",
                                            )}
                                            onClick={() => toggleType(t)}
                                        >
                                            {WAREHOUSE_TYPE_LABELS[t]}
                                        </Button>
                                    );
                                })}
                            </div>
                            {form.formState.errors.type && (
                                <p className="text-[11px] font-medium text-destructive mt-1">
                                    {form.formState.errors.type.message as string}
                                </p>
                            )}
                        </div>

                        <div>
                            <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                                PERAN STOK
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                                {WAREHOUSE_STOCK_ROLE_OPTIONS.map((opt) => {
                                    const active = (form.watch("stock_role") ?? "STANDARD") === opt.value;
                                    return (
                                        <Button
                                            key={opt.value}
                                            type="button"
                                            variant={active ? "default" : "outline"}
                                            size="sm"
                                            aria-pressed={active}
                                            className={cn(
                                                "py-2 text-[10px] font-black uppercase tracking-widest",
                                                active
                                                    ? "bg-primary text-primary-foreground border-primary"
                                                    : "bg-card text-muted-foreground border-border hover:border-primary/40",
                                            )}
                                            onClick={() =>
                                                form.setValue("stock_role", opt.value, {
                                                    shouldDirty: true,
                                                    shouldValidate: true,
                                                })
                                            }
                                        >
                                            {opt.label}
                                        </Button>
                                    );
                                })}
                            </div>
                            {form.formState.errors.stock_role && (
                                <p className="text-[11px] font-medium text-destructive mt-1">
                                    {form.formState.errors.stock_role.message as string}
                                </p>
                            )}
                        </div>

                        <TextareaForm
                            control={form.control}
                            name="address"
                            label="ALAMAT"
                            placeholder="Jl. Industri No. 1, Jakarta"
                            error={form.formState.errors.address}
                            className="h-[72px]"
                        />

                        <div className="grid grid-cols-2 gap-3">
                            <InputForm
                                type="number"
                                step="any"
                                blankNumberValue={null}
                                control={form.control}
                                name="latitude"
                                label="LATITUDE (opsional)"
                                placeholder="-6.2088"
                                error={form.formState.errors.latitude}
                            />
                            <InputForm
                                type="number"
                                step="any"
                                blankNumberValue={null}
                                control={form.control}
                                name="longitude"
                                label="LONGITUDE (opsional)"
                                placeholder="106.8456"
                                error={form.formState.errors.longitude}
                            />
                        </div>
                    </div>

                    <DialogFooter className="mt-4 gap-2 sm:gap-0">
                        <Button
                            variant="outline"
                            size="sm"
                            type="button"
                            className="font-bold"
                            onClick={() => {
                                form.reset(DEFAULTS);
                                onOpenChange(false);
                            }}
                        >
                            Batal
                        </Button>
                        <Button
                            size="sm"
                            type="submit"
                            disabled={isPending}
                            className={cn(
                                "min-w-[130px] font-black uppercase tracking-widest text-primary-foreground transition-all shadow-none",
                                isEdit
                                    ? "bg-info hover:bg-info"
                                    : "bg-success hover:bg-success",
                            )}
                        >
                            {isPending ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Proses...
                                </>
                            ) : (
                                <>
                                    <Save className="mr-2 h-4 w-4" />
                                    {isEdit ? "Update" : "Simpan"}
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
