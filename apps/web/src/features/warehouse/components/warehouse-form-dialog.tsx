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
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Form as BaseForm } from "@/components/ui/form/main";

// reason: Form spreads ...rest to native <form> but FormProps omits standard form attributes
const Form = BaseForm as React.ComponentType<
    React.ComponentProps<typeof BaseForm> & { noValidate?: boolean }
>;
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { cn } from "@/lib/utils";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
import { WAREHOUSE_TYPE, type WarehouseTypeDTO } from "@erp/shared";
import { useWarehouseForm } from "../use.warehouse";
import {
    RequestWarehouseSchema,
    WAREHOUSE_ERROR_CODE,
    type RequestWarehouseDTO,
    type ResponseWarehouseDTO,
} from "@erp/shared/warehouse/warehouse.schema";
import { WAREHOUSE_TYPE_LABELS, WAREHOUSE_STOCK_ROLE_OPTIONS, WAREHOUSE_MAIN_LOCKED_MESSAGE } from "../warehouse.constants";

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

/** One line on the effect of each stock role (ui.md → Dialog "Ubah Data Gudang", BR6). */
const STOCK_ROLE_EFFECT =
    "Standard: stok untuk transfer, opname, dan pasokan. QC Incoming: stok barang masuk yang menunggu QC.";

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
            // po-qc-items BR35: one QC Warehouse. The message goes under "Peran Stok" and the dialog stays open.
            if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === WAREHOUSE_ERROR_CODE.WAREHOUSE_QC_INCOMING_EXISTS) {
                form.setError("stock_role", { type: "server", message: "Gudang QC sudah ada" });
                return;
            }
            // supply BR13: a main Warehouse keeps its type and role. The toast names the fix; the dialog stays open.
            if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === WAREHOUSE_ERROR_CODE.WAREHOUSE_MAIN_LOCKED) {
                setError({ message: WAREHOUSE_MAIN_LOCKED_MESSAGE });
                return;
            }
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

    const stockRole = form.watch("stock_role") ?? "STANDARD";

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
                            {isEdit ? "Ubah Data Gudang" : "Tambah Gudang"}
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
                            label="Nama Gudang"
                            placeholder="Nama gudang"
                            error={form.formState.errors.name}
                        />

                        {/* Several values: checkboxes (ui.md, BR6). */}
                        <div className="flex flex-col gap-1.5">
                            <span id="warehouse-type-label" className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                Tipe Gudang
                                <span className="text-destructive ml-1">*</span>
                            </span>
                            <div role="group" aria-labelledby="warehouse-type-label" className="flex flex-col gap-2">
                                {WAREHOUSE_TYPE.map((t) => (
                                    <label key={t} className="flex items-center gap-2 text-sm text-foreground">
                                        <Checkbox
                                            checked={selectedTypes.includes(t)}
                                            onCheckedChange={() => toggleType(t)}
                                        />
                                        {WAREHOUSE_TYPE_LABELS[t]}
                                    </label>
                                ))}
                            </div>
                            {form.formState.errors.type && (
                                <p className="text-[11px] font-medium text-destructive mt-1">
                                    {form.formState.errors.type.message as string}
                                </p>
                            )}
                        </div>

                        {/* One value with its effect line: a single-choice control (ui.md, BR6). */}
                        <div className="flex flex-col gap-1.5">
                            <span id="warehouse-stock-role-label" className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                Peran Stok
                                <span className="text-destructive ml-1">*</span>
                            </span>
                            <ToggleGroup
                                type="single"
                                variant="outline"
                                aria-labelledby="warehouse-stock-role-label"
                                value={stockRole}
                                onValueChange={(value) => {
                                    // An empty value means the user pressed the chosen role again: keep it.
                                    const option = WAREHOUSE_STOCK_ROLE_OPTIONS.find((opt) => opt.value === value);
                                    if (option) form.setValue("stock_role", option.value, { shouldDirty: true, shouldValidate: true });
                                }}
                                className="w-full"
                            >
                                {WAREHOUSE_STOCK_ROLE_OPTIONS.map((opt) => (
                                    <ToggleGroupItem key={opt.value} value={opt.value} className="text-sm">
                                        {opt.label}
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                            <p className="text-[11px] text-muted-foreground">{STOCK_ROLE_EFFECT}</p>
                            {form.formState.errors.stock_role && (
                                <p className="text-[11px] font-medium text-destructive mt-1">
                                    {form.formState.errors.stock_role.message as string}
                                </p>
                            )}
                        </div>

                        <TextareaForm
                            control={form.control}
                            name="address"
                            label="Alamat"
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
                                label="Latitude"
                                error={form.formState.errors.latitude}
                            />
                            <InputForm
                                type="number"
                                step="any"
                                blankNumberValue={null}
                                control={form.control}
                                name="longitude"
                                label="Longitude"
                                error={form.formState.errors.longitude}
                            />
                        </div>
                        <p className="-mt-2 text-[11px] text-muted-foreground">Opsional, derajat desimal</p>
                    </div>

                    <DialogFooter className="mt-4">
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
                            // DS-W01/DS-B03: "Simpan" saves an edit (ERP success variant), "Tambah" creates master data.
                            variant={isEdit ? "success" : "default"}
                            className="min-w-[130px] shadow-none"
                        >
                            {isPending ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Menyimpan...
                                </>
                            ) : (
                                <>
                                    <Save className="mr-2 h-4 w-4" />
                                    {isEdit ? "Simpan" : "Tambah"}
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
