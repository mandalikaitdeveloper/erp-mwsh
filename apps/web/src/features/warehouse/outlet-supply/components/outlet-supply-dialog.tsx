import { useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Loader2 } from "lucide-react";
import type { z } from "zod";
import { RequestWarehouseOutletSupplySchema, type ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { MultiSelectForm } from "@/components/ui/form/multi.select";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { useFormWarehouseOutletSupply, useOutletSupplyOptions } from "../use.outlet-supply";

type FormValues = z.infer<typeof RequestWarehouseOutletSupplySchema>;

interface Props {
    open: boolean;
    warehouse: ResponseWarehouseDTO;
    onOpenChange: (open: boolean) => void;
}

/** Dialog "Ubah Outlet yang Disuplai" (BR8–BR10). One multi-select field; the body is the full Outlet set. */
export function OutletSupplyDialog({ open, warehouse, onOpenChange }: Props) {
    const save = useFormWarehouseOutletSupply(warehouse.slug);
    const setError = useSetAtom(errorAtom);
    const optionsQuery = useOutletSupplyOptions(open);
    const form = useForm<FormValues>({
        resolver: zodResolver(RequestWarehouseOutletSupplySchema),
        defaultValues: { outlet_slugs: [] },
    });

    useEffect(() => {
        if (!open) return;
        form.reset({ outlet_slugs: (warehouse.outlets ?? []).map((outlet) => outlet.slug) });
    }, [open, warehouse.slug]);

    const options = useMemo(() => (optionsQuery.data?.items ?? []).map((outlet) => ({
        value: outlet.slug,
        label: outlet.name,
        description: outlet.code,
    })), [optionsQuery.data]);

    const submit = async (values: FormValues) => {
        try {
            await save.mutateAsync({ outlet_slugs: values.outlet_slugs });
            onOpenChange(false);
        } catch (error) {
            // BR10: the message names each Outlet; it shows at the field and the dialog stays open.
            if (error instanceof ApiClientError && apiErrorCode(error) === "WAREHOUSE_OUTLET_SUPPLY_INVALID") {
                form.setError("outlet_slugs", { type: "server", message: error.message });
                return;
            }
            if (error instanceof ApiClientError && error.status === 404) {
                setError({ message: error.message });
                return;
            }
            if (!handleApiFormError(error, form.setError, { mapPath: () => "outlet_slugs" })) {
                setError({ message: error instanceof ApiClientError ? error.message : "Gagal menyimpan outlet yang disuplai" });
            }
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader><DialogTitle>Ubah Outlet yang Disuplai</DialogTitle></DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(submit)}>
                    <div className="flex flex-col gap-2 py-3">
                        <MultiSelectForm
                            name="outlet_slugs"
                            label="Outlet"
                            control={form.control}
                            options={options}
                            placeholder={optionsQuery.isLoading ? "Memuat..." : "Pilih outlet"}
                            error={form.formState.errors.outlet_slugs}
                            isLoading={optionsQuery.isLoading}
                            canSearching
                        />
                        <p className="text-xs text-muted-foreground">Outlet baru memakai gudang ini sebagai prioritas terakhir. Urutan prioritas diatur di form Outlet.</p>
                        {optionsQuery.isError ? (
                            <Alert variant="destructive" className="flex flex-col items-start gap-3">
                                <AlertDescription>Outlet gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription>
                                <Button type="button" variant="outline" onClick={() => void optionsQuery.refetch()}>Coba Lagi</Button>
                            </Alert>
                        ) : null}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" disabled={save.isPending}>{save.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Menyimpan...</> : "Simpan"}</Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
