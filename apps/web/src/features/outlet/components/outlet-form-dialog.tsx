import { useEffect } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Store, Pencil, Save, Loader2 } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { cn } from "@/lib/utils";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
import { OUTLET_TYPE } from "@erp/shared";
import { useFgWarehouseOptions, useOutletForm } from "../use.outlet";
import { OutletSupplyReadonly } from "./outlet-supply-readonly";
import {
    OUTLET_TYPE_LABELS,
    OutletCreateFormSchema,
    OutletUpdateFormSchema,
} from "../outlet.schema";
import type {
    RequestOutletCreateDTO,
    ResponseOutletDTO,
} from "@erp/shared/outlet/outlet.schema";

type OutletFormValues = RequestOutletCreateDTO;

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Null/undefined → create mode; an outlet → edit mode. */
    outlet?: ResponseOutletDTO | null;
    onSuccess?: (data: ResponseOutletDTO) => void;
}

const DEFAULTS: OutletFormValues = {
    code: "",
    name: "",
    type: "RETAIL",
    phone: "",
    address: "",
    latitude: null,
    longitude: null,
    primary_warehouse_slug: "",
};

export function OutletFormDialog({ open, onOpenChange, outlet, onSuccess }: Props) {
    const { create, update } = useOutletForm();
    const setError = useSetAtom(errorAtom);
    const isEdit = !!outlet;
    const isPending = create.isPending || update.isPending;
    const { options: fgWarehouses, isLoading: fgLoading, isError: fgError } = useFgWarehouseOptions(open && !isEdit);
    const fgOptions = fgWarehouses.map((w) => ({ value: w.slug, label: w.name }));

    // Tambah and Ubah are separate mounts, so the schema is fixed per dialog.
    // reason: the union of the two schemas hides the field names; the values type is the create form.
    // Edit mode never fills primary_warehouse_slug, and OutletUpdateFormSchema strips it on save.
    const resolver = zodResolver(
        isEdit ? OutletUpdateFormSchema : OutletCreateFormSchema,
    ) as unknown as Resolver<OutletFormValues>;
    const form = useForm<OutletFormValues>({
        resolver,
        defaultValues: DEFAULTS,
    });

    // Re-seed on open so the dialog reflects the current row (or a clean slate).
    // The supplier list is not a form value; Detail Gudang owns it (BR8).
    useEffect(() => {
        if (!open) return;
        form.reset(
            outlet
                ? {
                      code: outlet.code,
                      name: outlet.name,
                      type: outlet.type,
                      phone: outlet.phone ?? "",
                      address: outlet.address ?? "",
                      latitude: outlet.latitude ?? null,
                      longitude: outlet.longitude ?? null,
                  }
                : DEFAULTS,
        );
    }, [open, outlet, form]);

    const onSubmit = async (data: RequestOutletCreateDTO) => {
        try {
            const res = isEdit
                ? await update.mutateAsync({ slug: outlet.slug, body: data })
                : await create.mutateAsync(data);
            form.reset(DEFAULTS);
            onSuccess?.(res);
            onOpenChange(false);
        } catch (error) {
            // handleApiFormError only wires 400-with-details onto fields; the
            // BE's supply-route rejections (non-FG / missing warehouse slug),
            // duplicate code, 500s and network errors return false and would
            // otherwise vanish — surface them as a toast.
            const handled = handleApiFormError(error, form.setError);
            if (!handled) {
                setError({
                    message:
                        error instanceof ApiClientError ? error.message : "Gagal menyimpan outlet",
                });
            }
        }
    };

    const type = form.watch("type");

    return (
        <Dialog
            open={open}
            onOpenChange={(v) => {
                if (!v) form.reset(DEFAULTS);
                onOpenChange(v);
            }}
        >
            <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className={cn("p-2.5 rounded-md", isEdit ? "bg-info/10" : "bg-primary/10")}>
                        {isEdit ? (
                            <Pencil className="w-5 h-5 text-info" />
                        ) : (
                            <Store className="w-5 h-5 text-primary" />
                        )}
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {isEdit ? "Edit Outlet" : "Tambah Outlet Baru"}
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground font-medium">
                            {isEdit
                                ? "Perbarui data master outlet."
                                : "Daftarkan toko / outlet baru ke dalam sistem."}
                        </p>
                    </div>
                </DialogHeader>

                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
                    <div className="py-2 flex flex-col gap-3">
                        <InputForm
                            required
                            control={form.control}
                            name="name"
                            label="NAMA OUTLET"
                            placeholder="Toko Pusat Kuta"
                            error={form.formState.errors.name}
                        />
                        <InputForm
                            control={form.control}
                            name="code"
                            label="KODE (opsional — auto jika kosong)"
                            placeholder="Auto-generate"
                            error={form.formState.errors.code}
                        />

                        <div>
                            <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                                TIPE OUTLET
                            </label>
                            <div className="grid grid-cols-3 gap-2">
                                {OUTLET_TYPE.map((t) => (
                                    <button
                                        key={t}
                                        type="button"
                                        aria-pressed={type === t}
                                        className={cn(
                                            "py-2 text-[10px] font-black uppercase tracking-widest rounded-md border transition-all",
                                            type === t
                                                ? "bg-primary text-primary-foreground border-primary"
                                                : "bg-card text-muted-foreground border-border hover:border-primary/40",
                                        )}
                                        onClick={() => form.setValue("type", t, { shouldDirty: true })}
                                    >
                                        {OUTLET_TYPE_LABELS[t]}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {!isEdit && (
                            <div className="flex flex-col gap-1.5">
                                <SelectForm
                                    control={form.control}
                                    name="primary_warehouse_slug"
                                    label="Gudang Pemasok Utama"
                                    required
                                    placeholder={fgLoading ? "Memuat..." : "Pilih gudang FG"}
                                    options={fgOptions}
                                    isLoading={fgLoading}
                                    disabled={isPending}
                                    error={form.formState.errors.primary_warehouse_slug}
                                />
                                {fgError && (
                                    <p className="text-[11px] font-medium text-destructive">
                                        Gagal memuat daftar warehouse FG.
                                    </p>
                                )}
                                {!fgLoading && !fgError && fgOptions.length === 0 && (
                                    <p className="text-[11px] font-medium text-warning">
                                        Belum ada gudang bertipe <b>Finished Goods</b>. Buat gudang FG dulu di menu
                                        Gudang sebelum menambah outlet.
                                    </p>
                                )}
                                <p className="text-[11px] font-medium text-muted-foreground">
                                    Gudang lain dan urutan prioritas diatur di Detail Gudang, bagian Outlet yang
                                    Disuplai.
                                </p>
                            </div>
                        )}

                        {isEdit && outlet && (
                            <div>
                                <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                                    Warehouse Pemasok (FG)
                                </label>
                                <OutletSupplyReadonly supplies={outlet.supplies} />
                            </div>
                        )}

                        <InputForm
                            control={form.control}
                            name="phone"
                            label="TELEPON"
                            placeholder="+62 21 1234567"
                            error={form.formState.errors.phone}
                        />

                        <TextareaForm
                            control={form.control}
                            name="address"
                            label="ALAMAT"
                            placeholder="Jl. Pantai Kuta No. 1, Lombok"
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
                                placeholder="-8.7231"
                                error={form.formState.errors.latitude}
                            />
                            <InputForm
                                type="number"
                                step="any"
                                blankNumberValue={null}
                                control={form.control}
                                name="longitude"
                                label="LONGITUDE (opsional)"
                                placeholder="115.1751"
                                error={form.formState.errors.longitude}
                            />
                        </div>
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
