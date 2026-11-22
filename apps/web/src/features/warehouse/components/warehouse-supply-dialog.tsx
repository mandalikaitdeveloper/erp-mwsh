import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Check, ChevronsUpDown, Loader2 } from "lucide-react";
import type { ResponseWarehouseDTO, UpdateWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Form } from "@/components/ui/form/main";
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
    const [pickerOpen, setPickerOpen] = useState(false);
    const selected = form.watch("warehouse_slugs");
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
                        <span className="text-xs font-bold text-foreground">{isFrom ? "Gudang Pemasok" : "Gudang yang Dipasok"}</span>
                        <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
                            <PopoverTrigger asChild>
                                <Button type="button" variant="outline" role="combobox" aria-label={isFrom ? "Gudang Pemasok" : "Gudang yang Dipasok"} aria-expanded={pickerOpen} className="w-full justify-between font-normal">
                                    {selected.length ? `${selected.length} gudang dipilih` : "Pilih gudang"}<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                                <div className="max-h-60 overflow-y-auto p-1" role="listbox" aria-label={isFrom ? "Gudang Pemasok" : "Gudang yang Dipasok"}>
                                    {filteredOptions.length === 0 ? <p className="p-3 text-center text-sm text-muted-foreground">Tidak ada gudang yang sesuai.</p> : filteredOptions.map((option) => {
                                        const isSelected = selected.includes(option.slug);
                                        return <div key={option.slug} role="option" aria-selected={isSelected} tabIndex={0} className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm hover:bg-accent" onClick={() => form.setValue("warehouse_slugs", isSelected ? selected.filter((slug) => slug !== option.slug) : [...selected, option.slug], { shouldDirty: true })} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); form.setValue("warehouse_slugs", isSelected ? selected.filter((slug) => slug !== option.slug) : [...selected, option.slug], { shouldDirty: true }); } }}>
                                            <Check className={isSelected ? "opacity-100" : "opacity-0"} />
                                            {option.name} <span className="text-xs text-muted-foreground">{option.type.map((type) => WAREHOUSE_TYPE_LABELS[type]).join(", ")}</span>
                                        </div>;
                                    })}
                                </div>
                            </PopoverContent>
                        </Popover>
                        {form.formState.errors.warehouse_slugs && <p className="text-xs text-destructive">{form.formState.errors.warehouse_slugs.message}</p>}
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
