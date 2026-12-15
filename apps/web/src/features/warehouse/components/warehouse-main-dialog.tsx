import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Loader2 } from "lucide-react";
import type { WarehouseTypeDTO } from "@erp/shared";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { useActionSetWarehouseMain, useWarehouseSupplyOptions } from "../use.warehouse";
import { WarehouseMainFormSchema, toWarehouseMainRequest, type WarehouseMainFormValues } from "../warehouse.schema";

/** Short names of the two marks, as the badge "Gudang Utama RM" and "Gudang Utama FG" write them. */
const MAIN_KIND_LABELS: Record<WarehouseTypeDTO, string> = {
    RAW_MATERIAL: "RM",
    FINISH_GOODS: "FG",
};

interface Props {
    open: boolean;
    warehouse: ResponseWarehouseDTO;
    onOpenChange: (open: boolean) => void;
}

/** Dialog "Jadikan Gudang Utama": one choice, limited to the types of the Warehouse (supply BR9, BR10, AC16, AC17). */
export function WarehouseMainDialog({ open, warehouse, onOpenChange }: Props) {
    const setError = useSetAtom(errorAtom);
    const setMain = useActionSetWarehouseMain();
    const optionsQuery = useWarehouseSupplyOptions(open);
    // The 409 WAREHOUSE_HAS_SUPPLY text names the suppliers (BR12, AC21). It stays in the dialog until the next try.
    const [supplyMessage, setSupplyMessage] = useState<string | null>(null);

    const defaultKind = warehouse.type.length === 1 ? warehouse.type[0] : "";
    const form = useForm<WarehouseMainFormValues>({
        resolver: zodResolver(WarehouseMainFormSchema),
        defaultValues: { main_kind: defaultKind },
    });

    useEffect(() => {
        if (!open) return;
        setSupplyMessage(null);
        form.reset({ main_kind: defaultKind });
    }, [open, warehouse.slug]);

    const chosen = form.watch("main_kind");
    const holder = chosen
        ? (optionsQuery.data?.items ?? []).find((item) => item.main_kind === chosen && item.slug !== warehouse.slug)
        : undefined;

    const submit = async (values: WarehouseMainFormValues) => {
        setSupplyMessage(null);
        try {
            await setMain.mutateAsync({ slug: warehouse.slug, body: toWarehouseMainRequest(values) });
            onOpenChange(false);
        } catch (error) {
            if (!(error instanceof ApiClientError)) {
                setError({ message: "Gagal menjadikan gudang utama" });
                return;
            }
            const code = apiErrorCode(error);
            if (code === "WAREHOUSE_MAIN_INVALID") {
                form.setError("main_kind", { type: "server", message: error.message });
            } else if (code === "WAREHOUSE_HAS_SUPPLY") {
                setSupplyMessage(error.message);
            } else if (error.status === 409 && code === "CONFLICT") {
                setError({ message: "Gudang utama sedang berubah, coba lagi" });
            } else if (!handleApiFormError(error, form.setError)) {
                setError({ message: error.message });
            }
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Jadikan Gudang Utama</DialogTitle>
                    <DialogDescription>{warehouse.name}</DialogDescription>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(submit)}>
                    <div className="flex flex-col gap-3 py-3">
                        <div className="flex flex-col gap-1.5">
                            <span id="warehouse-main-kind-label" className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                Tipe gudang utama
                                <span className="ml-1 text-destructive">*</span>
                            </span>
                            <ToggleGroup
                                type="single"
                                variant="outline"
                                aria-labelledby="warehouse-main-kind-label"
                                value={chosen}
                                onValueChange={(value) => {
                                    // An empty value means the user pressed the chosen type again: keep it.
                                    const kind = warehouse.type.find((type) => type === value);
                                    if (kind) form.setValue("main_kind", kind, { shouldDirty: true, shouldValidate: true });
                                }}
                                className="w-full"
                            >
                                {warehouse.type.map((type) => (
                                    <ToggleGroupItem key={type} value={type} className="text-sm">
                                        {MAIN_KIND_LABELS[type]}
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                            {chosen && (
                                <p className="text-[11px] text-muted-foreground">
                                    {holder
                                        ? `Gudang Utama ${MAIN_KIND_LABELS[chosen]} sekarang: ${holder.name}. Tanda pindah ke gudang ini.`
                                        : `Belum ada Gudang Utama ${MAIN_KIND_LABELS[chosen]}. Gudang ini menjadi gudang utama pertama.`}
                                </p>
                            )}
                            {form.formState.errors.main_kind && (
                                <p className="mt-1 text-[11px] font-medium text-destructive">{form.formState.errors.main_kind.message}</p>
                            )}
                        </div>
                        {supplyMessage && (
                            <Alert variant="destructive">
                                <AlertDescription>{supplyMessage}</AlertDescription>
                            </Alert>
                        )}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" disabled={setMain.isPending}>
                            {setMain.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Menyimpan...</> : "Simpan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
