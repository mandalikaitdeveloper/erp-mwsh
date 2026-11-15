import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { GENDER } from "@erp/shared";
import { RequestAddFGRoleSchema, type RequestAddFGRoleDTO } from "@erp/shared/inventory/item/item.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { handleApiFormError } from "@/lib/utils/error";
import { useActionRMRole } from "../use.rm";

export interface AddFgRoleItem {
    slug: string;
    sku: string;
    name: string;
}

interface Props {
    item: AddFgRoleItem | null;
    onOpenChange: (open: boolean) => void;
    onCloseAutoFocus?: (event: Event) => void;
}

// "Tambah peran FG" (ui.md): the FG role fields only, Ukuran and Gender. The hook shows the success toast and
// the error toast, and refreshes both menus (IM20). A validation detail of the server lands at the field.
function AddFgRoleBody({ item, onOpenChange }: { item: AddFgRoleItem; onOpenChange: (open: boolean) => void }) {
    const { addFgRole } = useActionRMRole();
    const form = useForm<RequestAddFGRoleDTO>({
        resolver: zodResolver(RequestAddFGRoleSchema),
        defaultValues: { gender: "UNISEX" },
    });

    const onSubmit: SubmitHandler<RequestAddFGRoleDTO> = async (body) => {
        try {
            await addFgRole.mutateAsync({ slug: item.slug, body });
            onOpenChange(false);
        } catch (error) {
            handleApiFormError(error, form.setError);
        }
    };

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
            <InputForm
                type="number"
                step="1"
                control={form.control}
                name="size"
                label="Ukuran"
                blankNumberValue={null}
                error={form.formState.errors.size}
            />
            <SelectForm
                control={form.control}
                name="gender"
                label="Gender"
                options={GENDER.map((gender) => ({ value: gender, label: gender }))}
                error={form.formState.errors.gender}
            />
            <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                <Button type="submit" disabled={addFgRole.isPending}>
                    {addFgRole.isPending && <Loader2 aria-hidden="true" className="animate-spin" />}
                    Tambah
                </Button>
            </DialogFooter>
        </Form>
    );
}

export function AddFgRoleDialog({ item, onOpenChange, onCloseAutoFocus }: Props) {
    return (
        <Dialog open={item !== null} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
                <DialogHeader>
                    <DialogTitle>{item ? `Tambah peran FG — ${item.name}` : "Tambah peran FG"}</DialogTitle>
                    <DialogDescription>Barang ini juga akan muncul di Daftar Produk.</DialogDescription>
                </DialogHeader>
                {item && <AddFgRoleBody key={item.slug} item={item} onOpenChange={onOpenChange} />}
            </DialogContent>
        </Dialog>
    );
}
