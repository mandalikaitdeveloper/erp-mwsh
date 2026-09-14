import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { handleApiFormError } from "@/lib/utils/error";
import {
    RequestUnitSchema,
    type RequestUnitDTO,
} from "@erp/shared/master/unit/unit.schema";
import { useFormInventoryUnit, useInventoryUnit } from "../use.unit";

interface Props {
    id: number | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function UnitFormDialog({ id, open, onOpenChange }: Props) {
    const isEdit = id !== null;
    const { unit } = useInventoryUnit(undefined, id ?? undefined);
    const { create, update } = useFormInventoryUnit();

    const form = useForm<RequestUnitDTO>({
        resolver: zodResolver(RequestUnitSchema),
        defaultValues: { name: "" },
    });

    useEffect(() => {
        if (isEdit && unit) form.reset({ name: unit.name });
        if (!isEdit) form.reset({ name: "" });
    }, [isEdit, unit, form]);

    const onSubmit = async (body: RequestUnitDTO) => {
        try {
            if (isEdit && id) {
                await update.mutateAsync({ id, body });
            } else {
                await create.mutateAsync(body);
            }
            onOpenChange(false);
        } catch (e) {
            handleApiFormError(e, form.setError);
        }
    };

    const pending = create.isPending || update.isPending;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{isEdit ? "Ubah Unit" : "Tambah Unit"}</DialogTitle>
                    <DialogDescription>
                        Master satuan UOM (shared FG + RM).
                    </DialogDescription>
                </DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                        <FormField
                            control={form.control}
                            name="name"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="text-[10px] font-extrabold uppercase text-muted-foreground">Nama Unit</FormLabel>
                                    <FormControl>
                                        <Input {...field} placeholder="Kilogram" />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                                Batal
                            </Button>
                            <Button type="submit" disabled={pending}>
                                {pending ? "Menyimpan..." : isEdit ? "Simpan" : "Tambah"}
                            </Button>
                        </DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
