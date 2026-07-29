import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { handleApiFormError } from "@/lib/utils/error";
import { divisionQueries } from "@/features/rbac/division/division.queries";
import { useFormPosition } from "../use.position";
import { RequestPositionSchema, type ResponsePositionDTO } from "../position.schema";

const FormSchema = RequestPositionSchema.omit({ permissions: true });
type FormValues = z.infer<typeof FormSchema>;

function positionSlugify(value: string): string {
    return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function PositionFormDialog({ open, onOpenChange, title, defaultValues }: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    title: string;
    defaultValues?: ResponsePositionDTO;
}) {
    const { create, update } = useFormPosition();
    const isEdit = defaultValues !== undefined;

    const { data: divisionData } = useQuery(divisionQueries.list({ take: 100 }));
    const divisionOptions = (divisionData?.items ?? []).map((d) => ({ value: d.id, label: d.name }));

    const form = useForm<z.input<typeof FormSchema>, unknown, FormValues>({
        resolver: zodResolver(FormSchema),
        defaultValues: { division_id: "", name: "", slug: "", is_system: false },
    });

    useEffect(() => {
        if (open) {
            form.reset({
                division_id: defaultValues?.division_id ?? "",
                name: defaultValues?.name ?? "",
                slug: defaultValues?.slug ?? "",
                is_system: defaultValues?.is_system ?? false,
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, defaultValues]);

    const handleName = (value: string) => {
        if (isEdit) return;
        const cur = form.getValues("slug");
        if (cur === "" || cur === positionSlugify(form.getValues("name"))) {
            form.setValue("slug", positionSlugify(value));
        }
    };

    const onSubmit = async (d: FormValues) => {
        try {
            if (isEdit) await update.mutateAsync({ id: defaultValues!.id, body: d });
            else await create.mutateAsync({ ...d, permissions: [] });
            form.reset();
            onOpenChange(false);
        } catch (e) {
            handleApiFormError(e, form.setError);
        }
    };

    const isPending = create.isPending || update.isPending;

    return (
        <Dialog open={open} onOpenChange={(v) => { if (!v) form.reset(); onOpenChange(v); }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
                    <div className="flex flex-col gap-3 py-2">
                        <SelectForm
                            required
                            control={form.control}
                            name="division_id"
                            label="DIVISI"
                            placeholder="Pilih divisi..."
                            canSearching
                            options={divisionOptions}
                            error={form.formState.errors.division_id}
                        />
                        <InputForm
                            required
                            control={form.control}
                            name="name"
                            label="NAMA POSISI"
                            placeholder="Contoh: Staff Gudang"
                            error={form.formState.errors.name}
                            onChange={(e) => handleName(e.target.value)}
                        />
                        <InputForm
                            required
                            control={form.control}
                            name="slug"
                            label="SLUG"
                            placeholder="huruf-kecil-tanda-hubung"
                            error={form.formState.errors.slug}
                        />
                        <label className="flex items-center gap-2 text-xs font-medium">
                            <Checkbox
                                checked={form.watch("is_system")}
                                onCheckedChange={(v) => form.setValue("is_system", v === true)}
                            />
                            Posisi sistem (is_system) — terlindungi dari penghapusan
                        </label>
                    </div>
                    <DialogFooter className="mt-4 gap-2 sm:gap-0">
                        <Button variant="outline" size="sm" type="button" onClick={() => { form.reset(); onOpenChange(false); }}>Batal</Button>
                        <Button size="sm" type="submit" disabled={isPending} className="font-bold bg-success hover:bg-success text-success-foreground">
                            {isPending ? "Menyimpan..." : "Simpan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
