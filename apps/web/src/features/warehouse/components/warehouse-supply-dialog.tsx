import { useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { MultiSelectForm } from "@/components/ui/form/multi.select";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { useSetAtom } from "jotai";
import { handleApiFormError } from "@/lib/utils/error";
import { WAREHOUSE_TYPE_LABELS } from "../warehouse.constants";
import { useWarehouseForm, useWarehouseSupplyOptions } from "../use.warehouse";
import { WarehouseSupplyFormSchema } from "../warehouse.schema";
import type { z } from "zod";

type FormValues = z.infer<typeof WarehouseSupplyFormSchema>;

interface Props {
    open: boolean;
    warehouse: ResponseWarehouseDTO;
    onOpenChange: (open: boolean) => void;
}

/** Dialog "Ubah Gudang yang Dipasok": the only place that changes the supply relation (BR7). */
export function WarehouseSupplyDialog({ open, warehouse, onOpenChange }: Props) {
    const current = warehouse.supplies_to ?? [];
    const { update } = useWarehouseForm();
    const setError = useSetAtom(errorAtom);
    const optionsQuery = useWarehouseSupplyOptions(open);
    const form = useForm<FormValues>({
        resolver: zodResolver(WarehouseSupplyFormSchema),
        defaultValues: { supplies_to_warehouse_slugs: [] },
    });

    useEffect(() => {
        if (!open) return;
        form.reset({ supplies_to_warehouse_slugs: current.map((item) => item.slug) });
    }, [open, warehouse.slug]);

    const filteredOptions = useMemo(() => (optionsQuery.data?.items ?? []).filter((option) =>
        // BR12: a main Warehouse never receives supply, so it is not offered.
        option.slug !== warehouse.slug && option.deleted_at == null && option.stock_role === "STANDARD" && option.main_kind == null,
    ).sort((left, right) => left.name.localeCompare(right.name)), [optionsQuery.data, warehouse]);

    const fieldName = "supplies_to_warehouse_slugs";
    const submit = async (values: FormValues) => {
        const body = { supplies_to_warehouse_slugs: values.supplies_to_warehouse_slugs };
        try {
            await update.mutateAsync({ slug: warehouse.slug, body, successMessage: "Gudang yang dipasok disimpan." });
            onOpenChange(false);
        } catch (error) {
            if (error instanceof ApiClientError && apiErrorCode(error) === "WAREHOUSE_SUPPLY_INVALID") {
                form.setError(fieldName, { type: "server", message: error.message });
                return;
            }
            if (error instanceof ApiClientError && error.status === 404) {
                setError({ message: error.message });
                return;
            }
            if (!handleApiFormError(error, form.setError, { mapPath: () => fieldName })) {
                setError({ message: error instanceof ApiClientError ? error.message : "Gagal memperbarui pasokan gudang" });
            }
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader><DialogTitle>Ubah Gudang yang Dipasok</DialogTitle></DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(submit)}>
                    <div className="flex flex-col gap-2 py-3">
                        <MultiSelectForm
                            name={fieldName}
                            label="Gudang yang Dipasok"
                            control={form.control}
                            options={filteredOptions.map((option) => ({
                                value: option.slug,
                                label: option.name,
                                description: option.type.map((type) => WAREHOUSE_TYPE_LABELS[type]).join(", "),
                            }))}
                            placeholder={optionsQuery.isLoading ? "Memuat..." : "Pilih gudang"}
                            error={form.formState.errors[fieldName]}
                            isLoading={optionsQuery.isLoading}
                            canSearching
                        />
                        <p className="text-xs text-muted-foreground">Hanya gudang STANDARD yang dapat dipilih.</p>
                        {optionsQuery.isError ? (
                            <Alert variant="destructive" className="flex flex-col items-start gap-3">
                                <AlertDescription>Gudang gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription>
                                <Button type="button" variant="outline" onClick={() => void optionsQuery.refetch()}>Coba Lagi</Button>
                            </Alert>
                        ) : !optionsQuery.isLoading && filteredOptions.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada gudang lain yang dapat dipilih.</p>}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" disabled={update.isPending}>{update.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Menyimpan...</> : "Simpan"}</Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
