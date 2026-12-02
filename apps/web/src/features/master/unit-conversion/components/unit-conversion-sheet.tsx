import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { InputForm } from "@/components/ui/form/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { usePermissions } from "@/features/auth/use.permissions";
import { useInventoryUnit } from "@/features/master/unit/use.unit";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { useFormUnitConversion, useUnitConversionDetail } from "../use.unit-conversion";
import { createUnitConversionFormSchema, updateUnitConversionFormSchema, toCreateUnitConversion, toUpdateUnitConversion, conversionErrorIssues, type UnitConversionFormValues } from "../unit-conversion-form.schema";
import { clearInvalidParents, UnitConversionLevelRows, UnitSelect } from "./unit-conversion-level-rows";
import { UnitConversionCheck } from "./unit-conversion-check";

const empty: UnitConversionFormValues = { name: "", base_unit_id: 0, levels: [] };
type UnitConversionSheetProps = { open: boolean; id: number | null; onOpenChange: (open: boolean) => void };
export function UnitConversionSheet(props: UnitConversionSheetProps) {
    return props.open ? <UnitConversionSheetInner key={props.id ?? "create"} {...props} /> : null;
}
function UnitConversionSheetInner({ open, id, onOpenChange }: UnitConversionSheetProps) {
    const { has } = usePermissions();
    const readOnly = id !== null ? !has(PERMISSIONS.master.unitUpdate) : !has(PERMISSIONS.master.unitCreate);
    const detail = useUnitConversionDetail(open ? id : null);
    const lookup = useInventoryUnit(open ? { take: 500 } : undefined);
    const units = lookup.units?.items ?? [];
    const { create, update } = useFormUnitConversion();
    const setError = useSetAtom(errorAtom);
    const form = useForm<UnitConversionFormValues>({ resolver: zodResolver(id === null ? createUnitConversionFormSchema : updateUnitConversionFormSchema), defaultValues: empty });
    useEffect(() => {
        if (!open) return;
        if (id === null) form.reset(empty);
        else if (detail.data && !form.formState.isDirty) form.reset({ name: detail.data.name, base_unit_id: detail.data.base_unit.id, version: detail.data.version, levels: detail.data.levels.map((row) => ({ parent_unit_id: row.parent_unit.id, parent_quantity: row.parent_quantity, child_unit_id: row.child_unit.id, child_quantity: row.child_quantity })) });
    }, [open, id, detail.data, form]);
    const guard = usePanelGuard({ dirty: form.formState.isDirty, onClose: () => onOpenChange(false) });
    const submit = async (values: UnitConversionFormValues) => {
        try {
            if (id !== null) await update.mutateAsync({ id, body: toUpdateUnitConversion(values) });
            else await create.mutateAsync(toCreateUnitConversion(values));
            guard.allowLeave();
            form.reset(values);
            onOpenChange(false);
        } catch (error) {
            if (error instanceof ApiClientError && (error.status === 400 || error.status === 422)) {
                const unrendered = conversionErrorIssues(error.body).find(({ path }) => {
                    const key = Array.isArray(path) ? path.join(".") : path;
                    return !/^(name|base_unit_id|levels|levels\.\d+\.(parent_quantity|parent_unit_id|child_quantity|child_unit_id))$/.test(key);
                });
                if (unrendered) setError({ message: unrendered.message });
            }
            if (handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => setError({ message }) })) return;
            if (error instanceof ApiClientError && error.status === 409) {
                const issue = conversionErrorIssues(error.body).find((item) => ["name", "base_unit_id"].includes(Array.isArray(item.path) ? item.path.join(".") : item.path));
                if (issue) { form.setError((Array.isArray(issue.path) ? issue.path.join(".") : issue.path) as "name" | "base_unit_id", { message: issue.message }); return; }
            }
            setError({ message: error instanceof ApiClientError ? error.message : "Terjadi kesalahan. Coba lagi." });
        }
    };
    return <><Sheet open={open} onOpenChange={(next) => { if (!next) guard.requestClose(); }}><SheetContent className="sm:max-w-xl">
        <SheetHeader><SheetTitle>{id === null ? "Tambah Konversi Satuan" : `${readOnly ? "Lihat" : "Ubah"} Konversi ${detail.data?.name ?? ""}`}</SheetTitle><SheetDescription>Atur satuan dan tingkat konversi.</SheetDescription></SheetHeader>
        {id !== null && detail.isLoading ? <div role="status" aria-label="Memuat konversi" className="space-y-3 px-4"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div> : id !== null && detail.isError ? <div className="px-4"><Alert variant="destructive"><AlertDescription>Konversi tidak dapat dimuat. <Button type="button" variant="outline" onClick={() => void detail.refetch()}>Coba lagi</Button></AlertDescription></Alert></div> : <Form {...form}><form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4 px-4">
            {id !== null && detail.data && <p>Dipakai {detail.data.item_count} item</p>}
            <InputForm control={form.control} name="name" label="Nama" disabled={readOnly} />
            <FormField
                control={form.control}
                name="base_unit_id"
                render={({ field }) => <FormItem>
                    <FormLabel>Satuan dasar</FormLabel>
                    <FormControl>
                        <UnitSelect
                            label="Satuan dasar"
                            value={field.value}
                            onChange={(value) => { field.onChange(value); clearInvalidParents(form, value); }}
                            units={units}
                            disabled={readOnly || lookup.isLoading || lookup.isError}
                        />
                    </FormControl>
                    <FormMessage />
                </FormItem>}
            />
            {lookup.isLoading && <p role="status">Memuat satuan...</p>}
            {lookup.isError && <Alert variant="destructive"><AlertDescription>Satuan tidak dapat dimuat. <Button type="button" variant="outline" onClick={() => void lookup.refetch()}>Coba lagi</Button></AlertDescription></Alert>}
            <UnitConversionLevelRows form={form} units={units} readOnly={readOnly} />
            {id !== null && detail.data && <UnitConversionCheck key={id} detail={detail.data} dirty={form.formState.isDirty} />}
            <SheetFooter><Button type="button" variant="outline" onClick={guard.requestClose}>{readOnly ? "Tutup" : "Batal"}</Button>{!readOnly && <Button type="submit" variant="success" disabled={create.isPending || update.isPending || lookup.isLoading || lookup.isError}>{id === null ? "Tambah" : "Simpan"}</Button>}</SheetFooter>
        </form></Form>}
    </SheetContent></Sheet><ConfirmDialog {...guard.discard} title="Buang perubahan?" description="Perubahan yang belum disimpan akan hilang." confirmLabel="Buang" variant="destructive" /><ConfirmDialog {...guard.leave} title="Buang perubahan?" description="Perubahan yang belum disimpan akan hilang." confirmLabel="Buang" variant="destructive" /></>;
}
