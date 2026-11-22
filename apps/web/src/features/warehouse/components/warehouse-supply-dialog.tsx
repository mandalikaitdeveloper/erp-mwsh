import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Loader2 } from "lucide-react";
import type { ResponseWarehouseDTO, UpdateWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { MultiSelectForm } from "@/components/ui/form/multi.select";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { useSetAtom } from "jotai";
import { handleApiFormError } from "@/lib/utils/error";
import { WAREHOUSE_TYPE_LABELS } from "../warehouse.constants";
import { useWarehouseForm } from "../use.warehouse";
import * as warehouseService from "../warehouse.service";

type Direction = "supplied-from" | "supplies-to";
type FormValues = { warehouse_slugs: string[] };

interface Props {
    open: boolean;
    warehouse: ResponseWarehouseDTO;
    direction: Direction;
    onOpenChange: (open: boolean) => void;
}

export function WarehouseSupplyDialog({ open, warehouse, direction, onOpenChange }: Props) {
    const isFrom = direction === "supplied-from";
    const title = isFrom ? "Ubah Gudang Pemasok" : "Ubah Gudang yang Dipasok";
    const current = isFrom ? warehouse.supplied_from ?? [] : warehouse.supplies_to ?? [];
    const { update } = useWarehouseForm();
    const setError = useSetAtom(errorAtom);
    const form = useForm<FormValues>({ defaultValues: { warehouse_slugs: [] } });
    const [options, setOptions] = useState<ResponseWarehouseDTO[]>([]);

    useEffect(() => {
        if (!open) return;
        form.reset({ warehouse_slugs: current.map((item) => item.slug) });
        void warehouseService.list({ stock_role: "STANDARD", take: 500 })
            .then((result) => setOptions(result.items))
            .catch((error: unknown) => setError({ message: error instanceof ApiClientError ? error.message : "Gagal memuat pilihan gudang" }));
    }, [open, warehouse.slug, direction]);

    const filteredOptions = useMemo(() => options.filter((option) =>
        option.slug !== warehouse.slug && option.deleted_at == null && option.stock_role === "STANDARD" &&
        option.type.some((type) => warehouse.type.includes(type)),
    ).sort((left, right) => left.name.localeCompare(right.name)), [options, warehouse]);

    const submit = async ({ warehouse_slugs }: FormValues) => {
        const body: UpdateWarehouseDTO = isFrom
            ? { supplied_from_warehouse_slugs: warehouse_slugs }
            : { supplies_to_warehouse_slugs: warehouse_slugs };
        try {
            await update.mutateAsync({ slug: warehouse.slug, body });
            onOpenChange(false);
        } catch (error) {
            const handled = handleApiFormError(error, form.setError, {
                mapPath: () => "warehouse_slugs",
            });
            if (!handled) setError({ message: error instanceof ApiClientError ? error.message : "Gagal memperbarui pasokan gudang" });
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(submit)}>
                    <div className="flex flex-col gap-2 py-3">
                        <label className="text-xs font-bold text-foreground">
                            {isFrom ? "Gudang Pemasok" : "Gudang yang Dipasok"}
                            <MultiSelectForm
                                name="warehouse_slugs"
                                control={form.control}
                                options={filteredOptions.map((option) => ({
                                    value: option.slug,
                                    label: option.name,
                                    description: option.type.map((type) => WAREHOUSE_TYPE_LABELS[type]).join(", "),
                                }))}
                                placeholder="Pilih gudang"
                                error={form.formState.errors.warehouse_slugs}
                                canSearching={false}
                            />
                        </label>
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
